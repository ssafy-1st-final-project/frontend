import { defineStore } from 'pinia'
import { ref } from 'vue'
import { ApiError, patch, post, postJson, remove, request } from '../api'

export const useSession = defineStore('session', () => {
  const account = ref(null)
  const registrationComplete = ref(false)

  async function refreshAccount() {
    try {
      account.value = await request('/me', { cache: 'no-store' })
    } catch (error) {
      account.value = null
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
  }

  async function register(loginId, password, nickname) {
    await post('/auth/register', { loginId, password, nickname })
    registrationComplete.value = true
  }

  async function login(loginId, password) {
    await post('/auth/login', new URLSearchParams({ loginId, password }))
  }

  async function completeOnboarding(nickname) {
    account.value = await postJson('/me/onboarding', { nickname })
  }

  async function updateNickname(nickname) {
    account.value = await patch('/me', { nickname })
  }

  async function withdraw(currentPassword) {
    const body = account.value.provider === 'LOCAL' ? { currentPassword } : undefined
    await remove('/me', body)
    account.value = null
  }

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
