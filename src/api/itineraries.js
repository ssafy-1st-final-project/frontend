// 저장된 일정 초안을 확정하고 보드별 확정 이력과 상세를 조회합니다.
import { postJson, request } from '../api'

export function confirmItinerary(itineraryId) {
  return postJson(`/itineraries/${encodeURIComponent(itineraryId)}/confirm`)
}

function historyPath(boardId) {
  return `/boards/${encodeURIComponent(boardId)}/confirmed-itineraries`
}

export function requestConfirmedItineraries(boardId, signal) {
  return request(historyPath(boardId), { cache: 'no-store', signal })
}

export function requestConfirmedItinerary(boardId, itineraryId, signal) {
  const path = `${historyPath(boardId)}/${encodeURIComponent(itineraryId)}`
  return request(path, { cache: 'no-store', signal })
}
