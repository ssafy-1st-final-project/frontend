// OAuth 콜백을 포함한 같은 탭의 인증 흐름에 초대 코드만 보관합니다.
const PENDING_INVITE_KEY = 'travel-canvas:pending-invite'
const INVITE_TOKEN = /^[a-f0-9]{32}$/

export function isInviteToken(token) {
  return typeof token === 'string' && INVITE_TOKEN.test(token)
}

export function inviteRoute(inviteToken) {
  return { name: 'board-invite', params: { inviteToken } }
}

export function rememberInvite(inviteToken) {
  if (isInviteToken(inviteToken)) sessionStorage.setItem(PENDING_INVITE_KEY, inviteToken)
}

export function pendingInviteToken() {
  const token = sessionStorage.getItem(PENDING_INVITE_KEY)
  return isInviteToken(token) ? token : null
}

export function clearPendingInvite() {
  sessionStorage.removeItem(PENDING_INVITE_KEY)
}

// 저장된 값을 임의의 이동 주소로 쓰지 않고 초대 라우트로만 복귀합니다.
export function afterLoginRoute() {
  const token = pendingInviteToken()
  return token ? inviteRoute(token) : { name: 'boards' }
}
