import { defineStore } from 'pinia'
import { ref } from 'vue'
import { ApiError, post, request } from '../api'

interface Account {
  userId: number
  provider: 'LOCAL' | 'KAKAO'
  loginId: string | null
  nickname: string
  createdAt: string
  onboarded: boolean
}

export const useSession = defineStore('session', () => {
  const account = ref<Account | null>(null)
  const registrationComplete = ref(false)

  async function refreshAccount() {
    try {
      account.value = await request<Account>('/me', { cache: 'no-store' })
    } catch (error) {
      account.value = null
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
  }

  async function register(loginId: string, password: string, nickname: string) {
    await post('/auth/register', { loginId, password, nickname })
    registrationComplete.value = true
  }

  async function login(loginId: string, password: string) {
    await post('/auth/login', new URLSearchParams({ loginId, password }))
  }

  async function logout() {
    try {
      await post('/logout')
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
    account.value = null
  }

  return { account, registrationComplete, refreshAccount, register, login, logout }
})
