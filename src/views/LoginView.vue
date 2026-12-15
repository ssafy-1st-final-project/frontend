<script setup>
// 일반 계정 로그인 폼과 카카오 인증 진입점을 표시합니다.
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import AuthLayout from '../components/AuthLayout.vue'
import { useSession } from '../stores/session'

const route = useRoute()
const router = useRouter()
const session = useSession()
const loginId = ref('')
const password = ref('')
// 요청 중 중복 제출을 막는 상태입니다.
const busy = ref(false)
const error = ref('')

// 일반 로그인 성공 시 내 보드로 이동하고 실패 사유를 폼에 표시합니다.
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  session.registrationComplete = false
  try {
    await session.login(loginId.value, password.value)
    await router.replace({ name: 'boards' })
  } catch (failure) {
    error.value = failure instanceof ApiError && failure.status === 401
      ? '아이디 또는 비밀번호를 확인하세요.'
      : requestMessage(failure)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AuthLayout>
    <h1>로그인</h1>
    <p v-if="session.registrationComplete" class="account-note" role="status">
      가입이 완료됐어요. 가입한 아이디로 로그인해 주세요.
    </p>
    <p v-if="route.query.status === 'withdrawn'" class="account-note" role="status">
      회원 탈퇴가 완료됐어요.
    </p>
    <p v-if="route.query.error === 'session' && !error" class="form-error" role="alert">
      로그인 상태를 확인하지 못했습니다. 잠시 후 다시 로그인해 주세요.
    </p>
    <p v-if="route.query.error === 'oauth' && !error" class="form-error" role="alert">
      카카오 로그인이 완료되지 않았어요. 다시 시도해 주세요.
    </p>
    <form class="account-form" :aria-busy="busy" @submit.prevent="submit">
      <div class="field">
        <label for="login-id">아이디</label>
        <input id="login-id" v-model.trim="loginId" name="loginId" autocomplete="username" required />
      </div>
      <div class="field">
        <label for="login-password">비밀번호</label>
        <input id="login-password" v-model="password" name="password" type="password" autocomplete="current-password" required />
      </div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <button class="button primary" type="submit" :disabled="busy">{{ busy ? '로그인 중…' : '로그인' }}</button>
    </form>
    <RouterLink class="account-link" :to="{ name: 'signup' }">회원가입</RouterLink>
    <a class="kakao-button" href="/oauth2/authorization/kakao">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3C6.48 3 2 6.58 2 11c0 2.85 1.87 5.35 4.68 6.77l-.95 3.48c-.08.3.26.55.53.38l4.15-2.74c.52.07 1.05.11 1.59.11 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
      </svg>
      카카오 로그인
    </a>
  </AuthLayout>
</template>
