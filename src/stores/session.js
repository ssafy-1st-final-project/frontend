// 계정 정보와 회원 관련 요청을 여러 화면에서 공유하는 Pinia 저장소입니다.
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { ApiError, patch, post, postJson, remove, request } from '../api'

export const useSession = defineStore('session', () => {
  // /me가 반환한 계정 정보이며, 미인증 상태에서는 null입니다.
  const account = ref(null)
  // 회원가입 직후 로그인 화면에 완료 안내를 표시할 때 사용합니다.
  const registrationComplete = ref(false)

  // 현재 세션의 계정 정보를 서버에서 다시 조회합니다.
  async function refreshAccount() {
    try {
      account.value = await request('/me', { cache: 'no-store' })
    } catch (error) {
      account.value = null
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
  }

  // 일반 계정을 등록하고 로그인 화면에 가입 완료 상태를 전달합니다.
  async function register(loginId, password, nickname) {
    await post('/auth/register', { loginId, password, nickname })
    registrationComplete.value = true
  }

  // 아이디와 비밀번호를 폼 형식으로 보내 서버 세션을 만듭니다.
  async function login(loginId, password) {
    await post('/auth/login', new URLSearchParams({ loginId, password }))
  }

  // 카카오 최초 닉네임을 확정하고 응답으로 계정 정보를 갱신합니다.
  async function completeOnboarding(nickname) {
    account.value = await postJson('/me/onboarding', { nickname })
  }

  // 닉네임을 수정하고 응답을 반영해 다른 화면에서도 새 이름을 읽게 합니다.
  async function updateNickname(nickname) {
    account.value = await patch('/me', { nickname })
  }

  // 일반 계정만 현재 비밀번호를 보내고, 탈퇴가 성공하면 계정 정보를 비웁니다.
  async function withdraw(currentPassword) {
    const body = account.value.provider === 'LOCAL' ? { currentPassword } : undefined
    await remove('/me', body)
    account.value = null
  }

  // 현재 서버 세션을 끝내고 프런트에 남은 계정 정보를 비웁니다.
  async function logout() {
    try {
      await post('/logout')
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
    account.value = null
  }

  return { account, registrationComplete, refreshAccount, register, login, completeOnboarding, updateNickname, withdraw, logout }
})
