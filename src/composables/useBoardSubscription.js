// 현재 보드의 STOMP 연결, 카드·멤버 수신, 재연결을 관리합니다.
import { Client } from '@stomp/stompjs'
import { ref, watch } from 'vue'
import { requestCsrf } from '../api'

const RECONNECT_DELAY = 1500
const CONNECTION_TIMEOUT = 5000
const CARD_EVENTS = new Set(['CARD_CREATED', 'CARD_UPDATED', 'CARD_MOVED'])

export function useBoardSubscription(boardId, { onCard, onCardDeleted, onMember, syncBoard }) {
  const connectionStatus = ref('connecting')

  watch(boardId, (id, _previous, onCleanup) => {
    connectionStatus.value = 'connecting'
    if (id == null) return

    const lifetime = new AbortController()
    const url = new URL('/ws', window.location.origin)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const client = new Client({
      brokerURL: url.href,
      connectionTimeout: CONNECTION_TIMEOUT,
      reconnectDelay: RECONNECT_DELAY,
    })
    let csrfRetry
    let pendingSync
    let checkedAccess = false

    onCleanup(() => {
      lifetime.abort()
      pendingSync?.abort()
      clearTimeout(csrfRetry)
      void client.deactivate({ force: true })
    })

    // 재연결할 때도 새 CSRF 값을 받습니다. 연결 전 조회가 실패하면 라이브러리의 소켓 재시도 대신 다시 시작합니다.
    client.beforeConnect = async () => {
      try {
        const { headerName, token } = await requestCsrf(lifetime.signal)
        if (!lifetime.signal.aborted) client.connectHeaders = { [headerName]: token }
      } catch {
        if (lifetime.signal.aborted) return
        connectionStatus.value = 'reconnecting'
        await client.deactivate()
        if (!lifetime.signal.aborted) csrfRetry = setTimeout(() => client.activate(), RECONNECT_DELAY)
      }
    }

    client.onConnect = async () => {
      if (lifetime.signal.aborted) return
      const sync = new AbortController()
      pendingSync = sync
      client.subscribe(`/topic/boards/${id}`, message => {
        if (lifetime.signal.aborted || sync.signal.aborted) return
        const event = readBoardEvent(message.body, id)
        if (event?.type === 'MEMBER_JOINED') onMember(event.member)
        else if (event?.type === 'CARD_DELETED') onCardDeleted(event.cardId)
        else if (event) onCard(event.card)
      })

      // 구독 직후 보드를 다시 읽어 연결 직전에 저장된 카드와 멤버까지 맞춥니다.
      try {
        await syncBoard(sync.signal)
        if (sync.signal.aborted) return
        checkedAccess = false
        connectionStatus.value = 'connected'
      } catch {
        if (!sync.signal.aborted) client.forceDisconnect()
      }
    }

    client.onWebSocketClose = () => {
      if (lifetime.signal.aborted) return
      pendingSync?.abort()
      connectionStatus.value = 'reconnecting'
      // 소켓 오류에 HTTP 상태가 없으므로 끊겼을 때 보드 접근 권한을 한 번 확인합니다.
      if (!checkedAccess) {
        checkedAccess = true
        void syncBoard(lifetime.signal).catch(() => {})
      }
    }

    client.activate()
  }, { immediate: true, flush: 'sync' })

  return connectionStatus
}

// 현재 보드의 카드·멤버 이벤트 중 화면에서 쓸 값이 있는 메시지만 받습니다.
function readBoardEvent(body, boardId) {
  try {
    const event = JSON.parse(body)
    if (event?.boardId !== boardId) return null
    if (event.type === 'MEMBER_JOINED' && Number.isInteger(event.member?.memberId)
      && typeof event.member.nickname === 'string') return event
    if (event.type === 'CARD_DELETED' && Number.isInteger(event.cardId)) return event
    if (CARD_EVENTS.has(event.type)
      && Number.isInteger(event.card?.cardId) && Number.isInteger(event.card.version)) return event
  } catch {
    // 앱에서 처리할 수 없는 본문은 건너뛰고 다음 메시지를 기다립니다.
  }
  return null
}
