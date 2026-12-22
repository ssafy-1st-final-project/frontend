// 보드 화면의 STOMP 연결과 재연결 및 조회 수명주기를 관리합니다.
import { Client } from '@stomp/stompjs'
import { ref, watch } from 'vue'
import { requestCsrf } from '../api'

const RECONNECT_DELAY = 1500
const CONNECTION_TIMEOUT = 5000

export function useBoardSocket(destination, { onMessage, synchronize }) {
  const connectionStatus = ref('connecting')

  let activeClient
  function publish(path, body) {
    if (activeClient?.connected) {
      activeClient.publish({ destination: path, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
    }
  }

  watch(destination, (topic, _previous, onCleanup) => {
    connectionStatus.value = 'connecting'
    if (!topic) return

    const lifetime = new AbortController()
    const url = new URL('/ws', window.location.origin)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const client = new Client({
      brokerURL: url.href,
      connectionTimeout: CONNECTION_TIMEOUT,
      reconnectDelay: RECONNECT_DELAY,
    })
    activeClient = client
    let csrfRetry
    let pendingSync
    let checkedAccess = false

    onCleanup(() => {
      activeClient = null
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
      // 재연결 중 구독이 거절되면 닫힐 때 화면 접근 상태를 다시 확인합니다.
      checkedAccess = false
      const sync = new AbortController()
      pendingSync = sync
      client.subscribe(topic, message => {
        if (!lifetime.signal.aborted && !sync.signal.aborted) onMessage(message.body)
      })

      // 구독 뒤 HTTP로 다시 읽어 연결이 끊긴 동안의 변경을 복구합니다.
      try {
        await synchronize(sync.signal)
        if (sync.signal.aborted) return
        connectionStatus.value = 'connected'
      } catch {
        if (!sync.signal.aborted) client.forceDisconnect()
      }
    }

    client.onWebSocketClose = () => {
      if (lifetime.signal.aborted) return
      pendingSync?.abort()
      connectionStatus.value = 'reconnecting'
      // 소켓 오류에 HTTP 상태가 없으므로 끊겼을 때 화면 접근 권한을 한 번 확인합니다.
      if (!checkedAccess) {
        checkedAccess = true
        void synchronize(lifetime.signal).catch(() => {})
      }
    }

    client.activate()
  }, { immediate: true, flush: 'sync' })

  return { connectionStatus, publish }
}
