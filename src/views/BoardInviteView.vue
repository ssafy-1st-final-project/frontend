<script setup>
// 초대 정보를 확인하고 인증과 멤버 입장을 같은 보드로 이어 줍니다.
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import { joinBoardInvite, requestBoardInvite } from '../api/invites'
import { profileColor } from '../utils/profileColor'
import BrandMark from '../components/BrandMark.vue'
import { useSession } from '../stores/session'
import { clearPendingInvite, isInviteToken, rememberInvite } from '../utils/inviteNavigation'

const props = defineProps({
  inviteToken: { type: String, required: true },
})
const router = useRouter()
const session = useSession()
const invitation = ref(null)
const status = ref('loading')
const retryCount = ref(0)
const isJoining = ref(false)
const joinError = ref('')
let invitationRequest

function openBoard(boardId) {
  return router.replace({ name: 'board-detail', params: { boardId } })
}

function requireAccount(account, inviteToken) {
  rememberInvite(inviteToken)
  return router.replace({ name: account ? 'onboarding' : 'login' })
}

// 유효한 초대만 인증 흐름에 남기고, 이미 등록된 멤버는 보드를 바로 엽니다.
watch([() => props.inviteToken, retryCount], async ([token], _previous, onCleanup) => {
  const controller = new AbortController()
  invitationRequest = controller
  onCleanup(() => controller.abort())
  clearPendingInvite()
  invitation.value = null
  joinError.value = ''
  isJoining.value = false
  status.value = 'loading'
  if (!isInviteToken(token)) {
    status.value = 'missing'
    return
  }

  try {
    const detail = await requestBoardInvite(token, controller.signal)
    if (controller.signal.aborted) return
    if (!session.account?.onboarded) {
      await requireAccount(session.account, token)
    } else if (detail.alreadyMember) {
      await openBoard(detail.boardId)
    } else {
      invitation.value = detail
      status.value = 'ready'
    }
  } catch (error) {
    if (controller.signal.aborted) return
    status.value = error instanceof ApiError && error.status === 404 ? 'missing' : 'error'
  }
}, { immediate: true })

// 입장 중 초대 주소를 바꾸면 이전 요청의 응답으로 화면을 이동하지 않습니다.
async function join() {
  if (status.value !== 'ready' || isJoining.value) return
  const { signal } = invitationRequest
  const token = props.inviteToken
  isJoining.value = true
  joinError.value = ''
  try {
    const membership = await joinBoardInvite(token)
    if (!signal.aborted) await openBoard(membership.boardId)
  } catch (error) {
    if (signal.aborted) return
    if (error instanceof ApiError && error.status === 404) {
      status.value = 'missing'
    } else if (error instanceof ApiError && error.status === 401) {
      session.account = null
      await requireAccount(null, token)
    } else if (error instanceof ApiError && error.body.code === 'ERR_ONBOARDING_REQUIRED') {
      await requireAccount(session.account, token)
    } else {
      joinError.value = requestMessage(error)
    }
  } finally {
    if (!signal.aborted) isJoining.value = false
  }
}
</script>

<template>
  <main class="invite-page dotted-canvas">
    <header class="invite-header">
      <RouterLink class="board-brand" :to="{ name: 'boards' }">
        <BrandMark /> AI 여행 캔버스
      </RouterLink>
    </header>
    <section class="invite-card" aria-label="보드 초대">
      <template v-if="status === 'ready'">
        <p class="help">{{ invitation.creatorNickname }} 님이 만든 보드에 초대받았어요.</p>
        <h1>{{ invitation.title }}</h1>
        <p class="help">{{ invitation.startDate }} ~ {{ invitation.endDate }}</p>
        <p v-if="session.account" class="invite-account">
          <span class="invite-initial" :style="{ backgroundColor: profileColor(session.account.profileColor) }" aria-hidden="true">{{ [...session.account.nickname][0] }}</span>
          {{ session.account.nickname }} 님으로 참여해요.
        </p>
        <p v-if="joinError" class="form-error" role="alert">{{ joinError }}</p>
        <div class="invite-actions">
          <RouterLink v-if="!isJoining" class="button quiet" :to="{ name: 'boards' }">나중에</RouterLink>
          <button class="button primary" type="button" :disabled="isJoining" @click="join">
            {{ isJoining ? '입장 중…' : '보드 입장' }}
          </button>
        </div>
      </template>
      <p v-else-if="status === 'loading'" role="status">초대 정보를 불러오는 중이에요.</p>
      <template v-else-if="status === 'missing'">
        <h1>이 초대 링크는 쓸 수 없어요.</h1>
        <p class="help">링크가 만료됐거나 주소가 잘못됐어요.</p>
        <div class="invite-actions">
          <RouterLink class="button primary" :to="{ name: 'boards' }">내 보드로 이동</RouterLink>
        </div>
      </template>
      <template v-else>
        <h1>초대 정보를 불러오지 못했어요.</h1>
        <div class="invite-actions">
          <button class="button primary" type="button" @click="retryCount += 1">다시 시도</button>
        </div>
      </template>
    </section>
  </main>
</template>

<style scoped>
.invite-page { position: relative; display: grid; place-items: center; min-height: 100dvh; padding: 76px 16px; }
.invite-header { position: absolute; top: 12px; left: 12px; }
.invite-header .board-brand {
  padding: 8px 12px;
  border-radius: 14px;
  background: var(--paper);
  color: inherit;
  box-shadow: var(--shadow);
  text-decoration: none;
}
.invite-card {
  display: grid;
  gap: 12px;
  width: min(440px, 100%);
  padding: clamp(22px, 5vw, 30px);
  border-radius: 18px;
  background: var(--paper);
  box-shadow: var(--shadow);
  overflow-wrap: anywhere;
}
.invite-card h1 { font-size: 24px; line-height: 1.3; }
.invite-account { display: flex; align-items: center; gap: 10px; margin-top: 4px; }
.invite-initial {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  color: white;
  font-weight: 800;
}
.invite-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.invite-actions .button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  white-space: nowrap;
}
.invite-actions .quiet { color: var(--basalt); text-decoration: none; }
.invite-actions .quiet:hover { text-decoration: underline; }
</style>
