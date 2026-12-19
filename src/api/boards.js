// 여행 보드와 카드·이미지 요청을 공통 API 처리에 연결합니다.
import { patch, postJson, remove, request } from '../api'

// 보드를 저장하고 생성된 보드의 식별자를 받습니다.
export function createBoard(trip) {
  return postJson('/boards', trip)
}

// 로그인한 계정의 보드 목록을 서버에서 읽습니다.
export function requestMyBoards(signal) {
  return request('/me/boards', { cache: 'no-store', signal })
}

// 보드 정보와 멤버, 활성 카드를 조회합니다.
export function requestBoard(boardId, signal) {
  return request(`/boards/${encodeURIComponent(boardId)}`, { cache: 'no-store', signal })
}

// 생성자의 보드 삭제 요청을 보내고 본문 없는 성공 응답을 기다립니다.
export function deleteBoard(boardId) {
  return remove(`/boards/${encodeURIComponent(boardId)}`)
}

// 보드에 카드를 저장하고 화면에 표시할 카드 정보를 받습니다.
export function createBoardCard(boardId, card) {
  return postJson(`/boards/${encodeURIComponent(boardId)}/cards`, card)
}

// 현재 카드 버전과 수정한 필드로 정보나 좌표를 갱신합니다.
export function updateBoardCard(cardId, changes) {
  return patch(`/cards/${encodeURIComponent(cardId)}`, changes)
}

// 보드 카드를 삭제하고 본문 없는 성공 응답을 기다립니다.
export function deleteBoardCard(cardId) {
  return remove(`/cards/${encodeURIComponent(cardId)}`)
}

// 선택한 이미지 한 장을 보내 카드에 연결할 이미지 ID를 받습니다.
export function uploadBoardImage(boardId, file) {
  const body = new FormData()
  body.append('file', file)
  return postJson(`/boards/${encodeURIComponent(boardId)}/images`, body)
}
