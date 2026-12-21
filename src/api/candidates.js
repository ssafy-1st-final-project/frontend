// 일정 후보 묶음, 조건 확인과 일정 계산 API를 호출합니다.
import { patch, postJson } from '../api'

export function createCandidateSet(boardId, cardIds) {
  return postJson(`/boards/${encodeURIComponent(boardId)}/candidate-sets`, { cardIds })
}

export function interpretConditions(candidateSetId) {
  return postJson(`/candidate-sets/${encodeURIComponent(candidateSetId)}/constraints`)
}

export function updateCondition(constraintId, changes) {
  return patch(`/constraints/${encodeURIComponent(constraintId)}`, changes)
}

export function updateRequiredVisit(candidateSetId, cardId, enabled) {
  const set = encodeURIComponent(candidateSetId)
  return patch(`/candidate-sets/${set}/candidates/${encodeURIComponent(cardId)}/required-visit`, { enabled })
}

export function setCandidateCondition(candidateSetId, cardId, type, changes) {
  const candidate = `/candidate-sets/${encodeURIComponent(candidateSetId)}/candidates/${encodeURIComponent(cardId)}`
  return patch(`${candidate}/conditions/${encodeURIComponent(type)}`, changes)
}

export function calculateItinerary(candidateSetId) {
  return postJson(`/candidate-sets/${encodeURIComponent(candidateSetId)}/itineraries`)
}
