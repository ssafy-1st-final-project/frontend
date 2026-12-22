<script setup>
// 가입 정보를 표시하고 닉네임 수정과 회원 탈퇴를 처리합니다.
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import NicknamePreview from '../components/NicknamePreview.vue'
import AuthLayout from '../components/AuthLayout.vue'
import { useSession } from '../stores/session'

const MAX_NICKNAME_LENGTH = 20
const MAX_PASSWORD_BYTES = 72
const JOIN_DATE_FORMAT = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeZone: 'UTC' })

const router = useRouter()
const session = useSession()
// 닉네임 편집값과 일반 계정의 탈퇴 확인용 비밀번호입니다.
const nickname = ref(session.account?.nickname ?? '')
const currentPassword = ref('')
// 입력 칸 오류와 요청 전체에 대한 안내 상태를 구분합니다.
const nicknameError = ref('')
const saveError = ref('')
const saveMessage = ref('')
const passwordError = ref('')
const withdrawalError = ref('')
// 각 요청이 처리되는 동안 해당 폼의 중복 제출을 막습니다.
const isSaving = ref(false)
const isWithdrawing = ref(false)
const nicknameInput = useTemplateRef('nicknameInput')
const passwordInput = useTemplateRef('passwordInput')
const withdrawDialog = useTemplateRef('withdrawDialog')

// 일반 계정에만 아이디와 탈퇴 비밀번호 입력을 표시합니다.
const isLocal = computed(() => session.account?.provider === 'LOCAL')
const joinDate = computed(() => session.account?.createdAt?.slice(0, 10))
const formattedJoinDate = computed(() => joinDate.value
  ? JOIN_DATE_FORMAT.format(new Date(`${joinDate.value}T00:00:00Z`))
  : '—')

function updateNicknameInput(event) {
  nickname.value = event.target.value
  clearSaveFeedback()
}

function clearSaveFeedback() {
  nicknameError.value = ''
  saveError.value = ''
  saveMessage.value = ''
}

// 세션이 끝났거나 재인증이 필요하면 계정 정보를 비우고 로그인으로 이동합니다.
async function redirectIfSessionEnded(error) {
  if (!(error instanceof ApiError) || (error.status !== 401 && error.body.code !== 'ERR_ONBOARDING_REQUIRED')) {
    return false
  }
  session.account = null
  withdrawDialog.value?.close()
  await router.replace({ name: 'login', query: { error: 'session' } })
  return true
}

async function showNicknameError(message) {
  nicknameError.value = message
  await nextTick()
  nicknameInput.value?.focus()
}

// 닉네임 검증 후 서버에 저장하고 응답의 계정 정보를 화면에 반영합니다.
async function saveNickname() {
  if (isSaving.value) return
  clearSaveFeedback()
  const trimmed = nickname.value.trim()
  if (!trimmed || [...trimmed].length > MAX_NICKNAME_LENGTH) {
    await showNicknameError('닉네임은 1~20자로 입력해 주세요.')
    return
  }

  isSaving.value = true
  try {
    await session.updateNickname(trimmed)
    nickname.value = session.account.nickname
    saveMessage.value = '닉네임을 저장했어요.'
  } catch (error) {
    if (await redirectIfSessionEnded(error)) return
    if (error instanceof ApiError && error.body.code === 'ERR_INVALID_NICKNAME') {
      await showNicknameError(requestMessage(error))
    } else {
      saveError.value = requestMessage(error)
    }
  } finally {
    isSaving.value = false
  }
}

// 확인 창을 다시 열 때 비밀번호나 이전 오류가 남지 않게 합니다.
function clearWithdrawalForm() {
  currentPassword.value = ''
  passwordError.value = ''
  withdrawalError.value = ''
}

function openWithdrawal() {
  clearWithdrawalForm()
  withdrawDialog.value.showModal()
}

function cancelWithdrawal() {
  if (!isWithdrawing.value) withdrawDialog.value.close()
}

function clearPasswordFeedback() {
  passwordError.value = ''
  withdrawalError.value = ''
}

async function showPasswordError(message) {
  passwordError.value = message
  await nextTick()
  passwordInput.value?.focus()
}

// 탈퇴 요청을 마친 뒤 확인 창을 닫고 로그인 화면에서 완료를 알립니다.
async function submitWithdrawal() {
  if (isWithdrawing.value) return
  passwordError.value = ''
  withdrawalError.value = ''
  if (isLocal.value && !currentPassword.value) {
    await showPasswordError('현재 비밀번호를 입력해 주세요.')
    return
  }
  if (isLocal.value && new TextEncoder().encode(currentPassword.value).length > MAX_PASSWORD_BYTES) {
    await showPasswordError('현재 비밀번호를 확인해 주세요.')
    return
  }

  isWithdrawing.value = true
  try {
    await session.withdraw(currentPassword.value)
    withdrawDialog.value?.close()
    await router.replace({ name: 'login', query: { status: 'withdrawn' } })
  } catch (error) {
    if (await redirectIfSessionEnded(error)) return
    if (error instanceof ApiError && error.body.code === 'ERR_INVALID_CURRENT_PASSWORD') {
      currentPassword.value = ''
      await showPasswordError(requestMessage(error))
    } else {
      withdrawalError.value = requestMessage(error)
    }
  } finally {
    isWithdrawing.value = false
  }
}
</script>

<template>
  <AuthLayout v-if="session.account">
    <RouterLink class="account-link" :to="{ name: 'boards' }">내 보드</RouterLink>
    <h1>내 정보</h1>
    <dl class="account-meta">
      <div><dt>로그인 방식</dt><dd>{{ isLocal ? '아이디·비밀번호' : '카카오' }}</dd></div>
      <div v-if="isLocal"><dt>아이디</dt><dd>{{ session.account.loginId }}</dd></div>
      <div><dt>가입일</dt><dd><time :datetime="joinDate">{{ formattedJoinDate }}</time></dd></div>
    </dl>
    <form class="account-form" novalidate :aria-busy="isSaving" @submit.prevent="saveNickname">
      <div class="field">
        <label for="profile-nickname">닉네임</label>
        <input
          id="profile-nickname"
          ref="nicknameInput"
          :value="nickname"
          autocomplete="nickname"
          required
          :readonly="isSaving"
          :aria-invalid="Boolean(nicknameError)"
          :aria-describedby="nicknameError ? 'profile-nickname-error' : undefined"
          @input="updateNicknameInput"
        >
        <p v-if="nicknameError" id="profile-nickname-error" class="form-error" role="alert">{{ nicknameError }}</p>
      </div>
      <NicknamePreview :nickname="nickname" :color="session.account.profileColor" />
      <button class="button primary" type="submit" :disabled="isSaving">{{ isSaving ? '저장 중…' : '닉네임 저장' }}</button>
      <p v-if="saveMessage" class="account-note" role="status">{{ saveMessage }}</p>
      <p v-if="saveError" class="form-error" role="alert">{{ saveError }}</p>
    </form>
    <button class="account-link withdraw-entry" type="button" :disabled="isSaving" @click="openWithdrawal">회원 탈퇴</button>
  </AuthLayout>

  <dialog
    ref="withdrawDialog"
    class="withdraw-dialog"
    aria-labelledby="withdraw-title"
    aria-describedby="withdraw-description"
    @cancel.prevent="cancelWithdrawal"
    @close="clearWithdrawalForm"
  >
    <form class="account-form" novalidate :aria-busy="isWithdrawing" @submit.prevent="submitWithdrawal">
      <h2 id="withdraw-title">회원 탈퇴</h2>
      <p id="withdraw-description">탈퇴하면 모든 기기에서 로그아웃됩니다. 작성한 카드는 보드에 남고 ‘탈퇴한 사용자’로 표시됩니다.</p>
      <div v-if="isLocal" class="field">
        <label for="withdraw-password">현재 비밀번호</label>
        <input
          id="withdraw-password"
          ref="passwordInput"
          v-model="currentPassword"
          type="password"
          autocomplete="current-password"
          required
          :readonly="isWithdrawing"
          :aria-invalid="Boolean(passwordError)"
          :aria-describedby="passwordError ? 'withdraw-password-error' : undefined"
          @input="clearPasswordFeedback"
        >
        <p v-if="passwordError" id="withdraw-password-error" class="form-error" role="alert">{{ passwordError }}</p>
      </div>
      <p v-if="withdrawalError" class="form-error" role="alert">{{ withdrawalError }}</p>
      <div class="withdraw-actions">
        <button class="button quiet" type="button" autofocus :disabled="isWithdrawing" @click="cancelWithdrawal">취소</button>
        <button class="button danger" type="submit" :disabled="isWithdrawing">{{ isWithdrawing ? '탈퇴 처리 중…' : '탈퇴하기' }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.account-meta { margin: 0; border-top: 1px solid var(--line); }
.account-meta div { display: flex; justify-content: space-between; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line); }
.account-meta dt { flex: none; color: var(--muted); }
.account-meta dd { margin: 0; overflow-wrap: anywhere; text-align: right; font-weight: 700; }
.withdraw-entry { padding: 0; border: 0; background: transparent; color: #9a3228; text-decoration: underline; }
.withdraw-entry:disabled { opacity: 0.55; }
.withdraw-dialog { width: min(420px, calc(100% - 32px)); padding: 24px; border: 1px solid var(--line); border-radius: 16px; background: var(--paper); color: var(--basalt); }
.withdraw-dialog::backdrop { background: rgb(46 30 23 / 46%); }
.withdraw-dialog h2 { font-size: 22px; }
#withdraw-description { margin-bottom: 4px; color: var(--muted); }
.withdraw-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.button.danger { border-color: #9a3228; background: #9a3228; color: var(--paper); }
</style>
