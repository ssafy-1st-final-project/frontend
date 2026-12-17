// 보드 초대 미리보기와 멤버 등록 API를 호출합니다.
import { postJson, request } from '../api'

// 공유 대화상자를 여는 멤버에게 보드의 현재 초대 코드를 요청합니다.
export function requestBoardInviteLink(boardId, signal) {
  return request(`/boards/${encodeURIComponent(boardId)}/invite`, { cache: 'no-store', signal })
}

export function requestBoardInvite(inviteToken, signal) {
  return request(`/invites/${encodeURIComponent(inviteToken)}`, { cache: 'no-store', signal })
}

export function joinBoardInvite(inviteToken) {
  return postJson(`/invites/${encodeURIComponent(inviteToken)}/members`)
}
