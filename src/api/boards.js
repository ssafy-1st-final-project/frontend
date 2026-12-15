// 여행 보드 생성, 내 목록, 상세 조회를 공통 API 요청으로 연결합니다.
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
