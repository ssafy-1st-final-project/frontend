<script setup>
// 첫 로그인 시 보드에 표시할 닉네임을 확인하는 화면입니다.
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import NicknamePreview from '../components/NicknamePreview.vue'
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

// 조합 중인 마지막 글자까지 입력란과 미리보기에 같은 값을 사용합니다.
function updateNickname(event) {
  nickname.value = event.target.value
  clearErrors()
}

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
          :value="nickname"
          autocomplete="nickname"
          required
          :readonly="isSubmitting"
          :aria-invalid="Boolean(fieldError)"
          :aria-describedby="fieldError ? 'onboarding-help onboarding-nickname-error' : 'onboarding-help'"
          @input="updateNickname"
        >
        <p id="onboarding-help" class="help">보드에 표시할 닉네임을 입력하세요. 1~20자</p>
        <p v-if="fieldError" id="onboarding-nickname-error" class="form-error" role="alert">{{ fieldError }}</p>
      </div>
      <NicknamePreview :nickname="nickname" :color="session.account?.profileColor" />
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
.onboarding-actions { display: flex; justify-content: flex-end; }
</style>
