// 선택한 카드 ID를 보내고 저장된 후보 묶음을 받습니다.
import { postJson } from '../api'

export function createCandidateSet(boardId, cardIds) {
  return postJson(`/boards/${encodeURIComponent(boardId)}/candidate-sets`, { cardIds })
}
