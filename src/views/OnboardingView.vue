<script setup>
// 카카오 첫 로그인 시 보드에 표시할 닉네임을 확인하는 화면입니다.
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import AuthLayout from '../components/AuthLayout.vue'
import { useSession } from '../stores/session'
import { afterLoginRoute } from '../utils/inviteNavigation'

const MAX_NICKNAME_LENGTH = 20
const router = useRouter()
const session = useSession()
// 카카오에서 제공한 닉네임이 있으면 편집할 초기값으로 사용합니다.
const nickname = ref(session.account?.nickname ?? '')
const isSubmitting = ref(false)
const fieldError = ref('')
const submitError = ref('')
const nicknameInput = useTemplateRef('nicknameInput')

// 저장 요청과 미리보기에는 공백을 정리한 이름을 사용합니다.
const displayName = computed(() => nickname.value.trim())

function clearErrors() {
  fieldError.value = ''
  submitError.value = ''
}

// 닉네임 오류를 표시하고 수정할 입력 칸으로 포커스를 옮깁니다.
async function showNicknameError(message) {
  fieldError.value = message
  await nextTick()
  nicknameInput.value?.focus()
}

// 닉네임을 저장한 뒤 초대 화면 또는 내 보드로 이동합니다.
async function submit() {
  if (isSubmitting.value) return
  clearErrors()
  if (!displayName.value || [...displayName.value].length > MAX_NICKNAME_LENGTH) {
    await showNicknameError('닉네임은 1~20자로 입력해 주세요.')
    return
  }

  isSubmitting.value = true
  try {
    await session.completeOnboarding(displayName.value)
    await router.replace(afterLoginRoute())
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      session.account = null
      await router.replace({ name: 'login', query: { error: 'session' } })
    } else if (error instanceof ApiError && error.body.code === 'ERR_INVALID_NICKNAME') {
      await showNicknameError(requestMessage(error))
    } else {
      submitError.value = requestMessage(error)
    }
  } finally {
    isSubmitting.value = false
  }
}
</script>

<template>
  <AuthLayout>
    <h1>일행에게<br>보일 이름</h1>
    <p class="onboarding-description">보드에서 커서와 카드 작성자 옆에 이 이름이 보입니다.</p>
    <form class="account-form" novalidate :aria-busy="isSubmitting" @submit.prevent="submit">
      <div class="field">
        <label for="onboarding-nickname">닉네임 <span class="required" aria-hidden="true">*</span></label>
        <input
          id="onboarding-nickname"
          ref="nicknameInput"
          v-model="nickname"
          autocomplete="nickname"
          required
          :readonly="isSubmitting"
          :aria-invalid="Boolean(fieldError)"
          :aria-describedby="fieldError ? 'onboarding-help onboarding-nickname-error' : 'onboarding-help'"
          @input="clearErrors"
        >
        <p id="onboarding-help" class="help">보드에 표시할 닉네임을 입력하세요. 1~20자</p>
        <p v-if="fieldError" id="onboarding-nickname-error" class="form-error" role="alert">{{ fieldError }}</p>
      </div>
      <div class="nickname-preview">
        <span class="preview-cursor" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor"><path d="M3 2 18 9l-7 2-3 7L3 2Z" /></svg>
        </span>
        <p class="preview-name">{{ displayName || '닉네임' }}</p>
        <p class="help">다른 사람 화면에서 이렇게 보입니다.</p>
      </div>
      <p v-if="submitError" class="form-error" role="alert">{{ submitError }}</p>
      <div class="onboarding-actions">
        <button class="button primary" type="submit" :disabled="isSubmitting">{{ isSubmitting ? '확인 중…' : '시작하기' }}</button>
      </div>
    </form>
  </AuthLayout>
</template>

<style scoped>
.onboarding-description { color: var(--muted); }
.required { color: var(--error); }
.nickname-preview { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; padding: 12px; border-radius: 10px; background: var(--sky); }
.preview-cursor { display: flex; flex: none; color: #b82e60; }
.preview-name { min-width: 0; max-width: 100%; padding: 2px 8px; border-radius: 6px; background: #b82e60; color: var(--paper); font-size: 12px; font-weight: 800; overflow-wrap: anywhere; }
.onboarding-actions { display: flex; justify-content: flex-end; }
</style>
