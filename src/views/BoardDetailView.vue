<script setup>
// 주소의 보드 ID로 상세를 불러와 여행 정보와 기존 카드를 표시합니다.
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError } from '../api'
import { requestBoard } from '../api/boards'
import BrandMark from '../components/BrandMark.vue'
import { useSession } from '../stores/session'

const props = defineProps({
  boardId: { type: String, required: true },
})

const router = useRouter()
const session = useSession()
const board = ref(null)
const status = ref('loading')
const retries = ref(0)

const travelPeriod = computed(() => {
  if (!board.value) return ''
  const { startDate, endDate } = board.value
  return startDate === endDate ? startDate : `${startDate} ~ ${endDate}`
})
const memberNames = computed(() => new Map(board.value?.members.map(member => [member.memberId, member.nickname])))

// 보드를 다시 열거나 다른 ID로 이동하면 이전 응답이 새 화면에 섞이지 않도록 요청을 취소합니다.
watch([() => props.boardId, retries], async ([boardId], _previous, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  board.value = null
  status.value = 'loading'

  try {
    const detail = await requestBoard(boardId, controller.signal)
    if (controller.signal.aborted) return
    board.value = detail
    status.value = 'ready'
  } catch (error) {
    if (controller.signal.aborted) return
    if (error instanceof ApiError && error.status === 401) {
      session.account = null
      await router.replace({ name: 'login', query: { error: 'session' } })
    } else if (error instanceof ApiError && error.body.code === 'ERR_BOARD_FORBIDDEN') {
      await router.replace({ name: 'boards', query: { error: 'board-forbidden' } })
    } else if (error instanceof ApiError && error.body.code === 'ERR_ONBOARDING_REQUIRED') {
      await router.replace({ name: 'onboarding' })
    } else {
      status.value = error instanceof ApiError && error.status === 404 ? 'missing' : 'error'
    }
  }
}, { immediate: true })
</script>

<template>
  <main class="workspace dotted-canvas">
    <header class="workspace-header">
      <div class="workspace-bar">
        <RouterLink class="board-brand workspace-back" :to="{ name: 'boards' }" aria-label="AI 여행 캔버스 · 내 보드">
          <BrandMark /> AI 여행 캔버스
        </RouterLink>
        <div v-if="board" class="workspace-title">
          <h1>{{ board.title }}</h1>
          <p class="help">{{ travelPeriod }} · {{ board.dayStart.slice(0, 5) }}–{{ board.dayEnd.slice(0, 5) }}</p>
          <p v-if="board.lodgingName" class="help workspace-lodging">숙소 · {{ board.lodgingName }}</p>
        </div>
      </div>
      <div v-if="board?.members.length" class="workspace-bar workspace-members">
        <p class="help">멤버</p>
        <ul aria-label="보드 멤버">
          <li v-for="member in board.members" :key="member.memberId">
            <span class="member-initial" aria-hidden="true">{{ [...member.nickname][0] }}</span>
            <span>{{ member.nickname }}</span>
          </li>
        </ul>
      </div>
    </header>

    <section v-if="status === 'ready' && board.cards.length" class="workspace-cards" aria-label="보드 카드">
      <article v-for="card in board.cards" :key="card.cardId" class="board-tile">
        <img v-if="card.imageUrl" class="workspace-photo" :src="card.imageUrl" alt="" loading="lazy">
        <div class="board-info">
          <h2>{{ card.nameDesc || card.category }}</h2>
          <small>{{ card.category }} · {{ memberNames.get(card.authorMemberId) ?? '알 수 없는 작성자' }}</small>
        </div>
      </article>
    </section>
    <section v-else class="workspace-state">
      <template v-if="status === 'ready'">
        <div class="empty-card" aria-hidden="true">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="9" cy="9" r="1.4" />
            <path d="m4 17 4-4 3 3 4-5 5 6" />
          </svg>
        </div>
        <h2>아직 카드가 없어요.</h2>
        <p class="help">스크린샷 카드 추가 기능은 준비 중이에요.</p>
      </template>
      <p v-else-if="status === 'loading'" role="status">보드를 불러오는 중…</p>
      <template v-else-if="status === 'missing'">
        <h1>보드를 찾을 수 없어요.</h1>
        <RouterLink class="account-link" :to="{ name: 'boards' }">내 보드로 돌아가기</RouterLink>
      </template>
      <template v-else>
        <h1 role="alert">보드를 불러오지 못했어요.</h1>
        <button class="button" type="button" @click="retries += 1">다시 시도</button>
      </template>
    </section>
  </main>
</template>

<style scoped>
.workspace {
  display: flex;
  flex-direction: column;
  min-height: 100dvh;
  padding: 12px;
}
.workspace-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
.workspace-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  max-width: 100%;
  padding: 8px 12px;
  border-radius: 14px;
  background: var(--paper);
  box-shadow: var(--shadow);
}
.workspace-back { color: inherit; text-decoration: none; }
.workspace-back:hover { text-decoration: underline; text-underline-offset: 3px; }
.workspace-title { min-width: 0; padding-left: 12px; border-left: 1px solid var(--line); }
.workspace-title h1 { overflow-wrap: anywhere; font-size: 16px; font-weight: 800; }
.workspace-lodging { overflow-wrap: anywhere; }
.workspace-members ul { display: flex; flex-wrap: wrap; gap: 6px 10px; margin: 0; padding: 0; list-style: none; }
.workspace-members li { display: flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; }
.member-initial {
  display: grid;
  flex: none;
  width: 23px;
  height: 23px;
  place-items: center;
  border-radius: 50%;
  background: var(--sky);
}
.workspace-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 32px 16px;
  text-align: center;
}
.workspace-state h1, .workspace-state h2 { font-size: 22px; font-weight: 800; }
.empty-card {
  display: grid;
  width: 160px;
  height: 198px;
  margin-bottom: 12px;
  place-items: center;
  border: 2px dashed #cdb3a4;
  border-radius: 12px;
  background: rgb(255 255 255 / 55%);
  color: var(--muted);
  rotate: -3deg;
}
.workspace-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 180px), 220px));
  align-items: start;
  gap: 20px;
  margin: 28px auto;
  width: min(1120px, calc(100% - 24px));
}
.workspace-photo { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; background: var(--sky); }
</style>
