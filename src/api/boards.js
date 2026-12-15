// 여행 보드와 보드 카드 요청을 공통 API 처리에 연결합니다.
import { postJson, request } from '../api'

// 보드를 저장하고 생성된 보드의 식별자를 받습니다.
export function createBoard(trip) {
  return postJson('/boards', trip)
}

// 로그인한 계정의 보드 목록을 서버에서 읽습니다.
export function requestMyBoards() {
  return request('/me/boards', { cache: 'no-store' })
}

// 보드 정보와 멤버, 활성 카드를 조회합니다.
export function requestBoard(boardId, signal) {
  return request(`/boards/${encodeURIComponent(boardId)}`, { cache: 'no-store', signal })
}

// 보드에 카드를 저장하고 화면에 표시할 카드 정보를 받습니다.
export function createBoardCard(boardId, card) {
  return postJson(`/boards/${encodeURIComponent(boardId)}/cards`, card)
}
