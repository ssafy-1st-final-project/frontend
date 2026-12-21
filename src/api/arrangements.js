// 정리 미리보기와 확정 요청을 백엔드 API에 연결합니다.
import { postJson } from '../api'

export function previewArrangement(boardId, axis, sourceArrangementId) {
  return postJson(`/boards/${encodeURIComponent(boardId)}/arrangements`, { axis, sourceArrangementId })
}

export function applyArrangement(arrangementId) {
  return postJson(`/arrangements/${encodeURIComponent(arrangementId)}/apply`)
}
