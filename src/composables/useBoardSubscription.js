// 현재 보드에 도착한 변경을 읽고 해당 핸들러에 전달합니다.
import { computed, onBeforeUnmount, reactive, watch } from 'vue'
import { useBoardSocket } from './useBoardSocket'

const CARD_EVENTS = new Set(['CARD_CREATED', 'CARD_UPDATED', 'CARD_MOVED'])

export function useBoardSubscription(boardId, { onCard, onCardsMoved, onCardDeleted, onBoardDeleted, onMember, syncBoard }) {
  const destination = computed(() => boardId.value == null ? null : `/topic/boards/${boardId.value}`)
  const cursors = reactive(new Map())
  const expiry = new Map()
  function forget(memberId) {
    clearTimeout(expiry.get(memberId))
    expiry.delete(memberId)
    cursors.delete(memberId)
  }
  function clearCursors() {
    for (const memberId of expiry.keys()) forget(memberId)
  }
  const { connectionStatus, publish } = useBoardSocket(destination, {
    onMessage(body) {
      const event = readBoardEvent(body, boardId.value)
      if (event?.type === 'CURSOR_MOVED') {
        forget(event.memberId)
        if (event.x != null) {
          cursors.set(event.memberId, { x: event.x, y: event.y })
          expiry.set(event.memberId, setTimeout(() => forget(event.memberId), 8000))
        }
      } else if (event?.type === 'MEMBER_JOINED') onMember(event.member)
      else if (event?.type === 'CARDS_MOVED') onCardsMoved(event)
      else if (event?.type === 'CARD_DELETED') onCardDeleted(event.cardId)
      else if (event?.type === 'BOARD_DELETED') void onBoardDeleted()
      else if (event) onCard(event.card)
    },
    synchronize: syncBoard,
  })
  watch([boardId, connectionStatus], clearCursors, { flush: 'sync' })
  onBeforeUnmount(clearCursors)
  function sendCursor(position) {
    if (boardId.value && connectionStatus.value === 'connected') {
      publish(`/app/boards/${boardId.value}/cursor`, position ?? { x: null, y: null })
    }
  }
  return { connectionStatus, cursors, sendCursor }
}

// 현재 보드의 이벤트 중 화면에서 쓸 값이 있는 메시지만 받습니다.
function readBoardEvent(body, boardId) {
  try {
    const event = JSON.parse(body)
    if (event?.boardId !== boardId) return null
    if (event.type === 'CURSOR_MOVED' && Number.isInteger(event.memberId)
      && ((event.x == null && event.y == null) || [event.x, event.y].every(Number.isInteger))) return event
    if (event.type === 'BOARD_DELETED') return event
    if (event.type === 'MEMBER_JOINED' && Number.isInteger(event.member?.memberId)
      && typeof event.member.nickname === 'string') return event
    if (event.type === 'CARD_DELETED' && Number.isInteger(event.cardId)) return event
    if (event.type === 'CARDS_MOVED' && Number.isInteger(event.arrangementId)
      && Number.isInteger(event.byMemberId) && Array.isArray(event.cards) && event.cards.length
      && event.cards.every(move => move && [move.cardId, move.x, move.y, move.version].every(Number.isInteger))) {
      return event
    }
    if (CARD_EVENTS.has(event.type)
      && Number.isInteger(event.card?.cardId) && Number.isInteger(event.card.version)) return event
  } catch {
    // 앱에서 처리할 수 없는 본문은 건너뛰고 다음 메시지를 기다립니다.
  }
  return null
}
