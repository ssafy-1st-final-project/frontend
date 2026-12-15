<script setup>
// 일반 계정 가입 정보를 입력하고 서버에 등록하는 화면입니다.
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import AuthLayout from '../components/AuthLayout.vue'
import { useSession } from '../stores/session'

// 입력 칸의 순서, 표시 이름, 자동완성 설정을 정의합니다.
const fields = [
  { name: 'loginId', label: '아이디', autocomplete: 'username', type: 'text', help: '영문·숫자·밑줄 4~20자' },
  { name: 'password', label: '비밀번호', autocomplete: 'new-password', type: 'password', help: '12자 이상, 72바이트 이하' },
  { name: 'confirmation', label: '비밀번호 확인', autocomplete: 'new-password', type: 'password' },
  { name: 'nickname', label: '닉네임', autocomplete: 'nickname', type: 'text' },
]

const router = useRouter()
const session = useSession()
const form = reactive({ loginId: '', password: '', confirmation: '', nickname: '' })
// 각 입력 칸의 이름을 키로 오류 문구를 저장합니다.
const fieldErrors = ref({})
const error = ref('')
const busy = ref(false)

// 가입 규칙을 검사하고 입력 칸별 오류를 반환합니다.
function validate() {
  const errors = {}
  if (!/^[A-Za-z0-9_]{4,20}$/.test(form.loginId.trim())) {
    errors.loginId = '아이디는 영문·숫자·밑줄 4~20자로 입력해 주세요.'
  }
  if ([...form.password].length < 12 || new TextEncoder().encode(form.password).length > 72) {
    errors.password = '비밀번호는 12자 이상, 72바이트 이하로 입력해 주세요.'
  }
  if (!form.confirmation || form.password !== form.confirmation) {
    errors.confirmation = '같은 비밀번호를 한 번 더 입력해 주세요.'
  }
  const nickname = form.nickname.trim()
  if (nickname === '' || [...nickname].length > 20) {
    errors.nickname = '닉네임은 1~20자로 입력해 주세요.'
  }
  return errors
}

// 검증을 통과하면 가입을 요청하고, 성공 시 로그인으로 이동합니다.
async function submit() {
  if (busy.value) return
  error.value = ''
  fieldErrors.value = validate()
  if (Object.keys(fieldErrors.value).length) return

  busy.value = true
  try {
    await session.register(form.loginId.trim(), form.password, form.nickname.trim())
    await router.replace({ name: 'login' })
  } catch (failure) {
    const field = failure instanceof ApiError
      ? fields.find(({ name }) => name === failure.body.field)
      : undefined
    if (field) fieldErrors.value[field.name] = requestMessage(failure)
    else error.value = requestMessage(failure)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AuthLayout>
    <h1>회원가입</h1>
    <form class="account-form" novalidate :aria-busy="busy" @submit.prevent="submit">
      <div v-for="field in fields" :key="field.name" class="field">
        <label :for="`signup-${field.name}`">{{ field.label }} *</label>
        <input
          :id="`signup-${field.name}`"
          v-model="form[field.name]"
          :name="field.name"
          :type="field.type"
          :autocomplete="field.autocomplete"
          :aria-invalid="Boolean(fieldErrors[field.name])"
          :aria-describedby="'help' in field || fieldErrors[field.name] ? `signup-${field.name}-hint` : undefined"
          required
          @input="delete fieldErrors[field.name]"
        />
        <p v-if="fieldErrors[field.name]" :id="`signup-${field.name}-hint`" class="form-error" role="alert">{{ fieldErrors[field.name] }}</p>
        <p v-else-if="'help' in field" :id="`signup-${field.name}-hint`" class="help">{{ field.help }}</p>
      </div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <button class="button primary" type="submit" :disabled="busy">{{ busy ? '가입 중…' : '가입하기' }}</button>
    </form>
    <RouterLink class="account-link" :to="{ name: 'login' }">로그인으로 돌아가기</RouterLink>
  </AuthLayout>
</template>
