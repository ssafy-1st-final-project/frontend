<script setup>
// 보드 상세를 불러오고 보드에서 새 카드를 저장합니다.
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import { createBoardCard, requestBoard } from '../api/boards'
import BoardCardForm from '../components/BoardCardForm.vue'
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
const isCardFormOpen = ref(false)
const isSavingCard = ref(false)
const cardFieldErrors = ref({})
const cardSaveError = ref('')
const cardNotice = ref('')
const addCardButton = useTemplateRef('addCardButton')

const travelPeriod = computed(() => {
  if (!board.value) return ''
  const { startDate, endDate } = board.value
  return startDate === endDate ? startDate : `${startDate} ~ ${endDate}`
})
const memberNames = computed(() => new Map(board.value?.members.map(member => [member.memberId, member.nickname])))

// 카드 입력을 열고 이전 입력에서 표시한 안내를 비웁니다.
function openCardForm() {
  cardFieldErrors.value = {}
  cardSaveError.value = ''
  cardNotice.value = ''
  isCardFormOpen.value = true
}

async function closeCardForm() {
  isCardFormOpen.value = false
  await nextTick()
  addCardButton.value?.focus()
}

function clearCardError(field) {
  delete cardFieldErrors.value[field]
  cardSaveError.value = ''
}

// 조회나 저장 중 접근 권한이 사라지면 해당 안내 화면으로 이동합니다.
async function redirectForBoardAccess(error) {
  if (!(error instanceof ApiError)) return false
  if (error.status === 401) {
    session.account = null
    await router.replace({ name: 'login', query: { error: 'session' } })
  } else if (error.body.code === 'ERR_BOARD_FORBIDDEN') {
    await router.replace({ name: 'boards', query: { error: 'board-forbidden' } })
  } else if (error.body.code === 'ERR_ONBOARDING_REQUIRED') {
    await router.replace({ name: 'onboarding' })
  } else {
    return false
  }
  return true
}

// 저장에 성공한 카드만 보드에 추가하고, 이미 다른 보드를 열었다면 응답을 적용하지 않습니다.
async function saveCard(draft) {
  const currentBoard = board.value
  if (isSavingCard.value || !currentBoard) return

  isSavingCard.value = true
  cardFieldErrors.value = {}
  cardSaveError.value = ''
  try {
    const card = await createBoardCard(currentBoard.boardId, draft)
    if (board.value !== currentBoard) return
    currentBoard.cards.push(card)
    cardNotice.value = '카드를 저장했어요.'
    await closeCardForm()
  } catch (error) {
    if (board.value !== currentBoard || await redirectForBoardAccess(error)) return
    if (error instanceof ApiError && error.status === 404) {
      isCardFormOpen.value = false
      isSavingCard.value = false
      board.value = null
      status.value = 'missing'
      return
    }
    const field = error instanceof ApiError ? error.body.field : null
    if (field === 'category' || field === 'nameDesc') {
      cardFieldErrors.value = { [field]: requestMessage(error) }
    } else {
      cardSaveError.value = requestMessage(error)
    }
  } finally {
    if (board.value === currentBoard) isSavingCard.value = false
  }
}

// 보드를 다시 열거나 다른 ID로 이동하면 이전 응답이 새 화면에 섞이지 않도록 요청을 취소합니다.
watch([() => props.boardId, retries], async ([boardId], _previous, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  isCardFormOpen.value = false
  isSavingCard.value = false
  cardNotice.value = ''
  board.value = null
  status.value = 'loading'

  try {
    const detail = await requestBoard(boardId, controller.signal)
    if (controller.signal.aborted) return
    board.value = detail
    status.value = 'ready'
  } catch (error) {
    if (controller.signal.aborted || await redirectForBoardAccess(error)) return
    status.value = error instanceof ApiError && error.status === 404 ? 'missing' : 'error'
  }
}, { immediate: true })

onBeforeUnmount(() => { board.value = null })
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
      <div v-if="board" class="workspace-actions">
        <div v-if="board.members.length" class="workspace-bar workspace-members">
          <p class="help">멤버</p>
          <ul aria-label="보드 멤버">
            <li v-for="member in board.members" :key="member.memberId">
              <span class="member-initial" aria-hidden="true">{{ [...member.nickname][0] }}</span>
              <span>{{ member.nickname }}</span>
            </li>
          </ul>
        </div>
        <button
          v-if="board.cards.length"
          ref="addCardButton"
          class="button primary"
          type="button"
          :aria-expanded="isCardFormOpen"
          :aria-controls="isCardFormOpen ? 'board-card-entry' : undefined"
          :disabled="isCardFormOpen"
          @click="openCardForm"
        >카드 추가</button>
      </div>
    </header>

    <p class="visually-hidden" role="status">{{ cardNotice }}</p>
    <div v-if="status === 'ready'" class="workspace-content" :class="{ 'with-card-form': isCardFormOpen }">
      <section v-if="board.cards.length" class="workspace-cards" aria-label="보드 카드">
        <article v-for="card in board.cards" :key="card.cardId" class="board-tile">
          <img v-if="card.imageUrl" class="workspace-photo" :src="card.imageUrl" alt="" loading="lazy">
          <div class="board-info">
            <h2>{{ card.nameDesc || card.category }}</h2>
            <small>
              <template v-if="card.nameDesc">{{ card.category }} · </template>
              {{ memberNames.get(card.authorMemberId) ?? '알 수 없는 작성자' }}
            </small>
          </div>
        </article>
      </section>
      <section v-else class="workspace-state" :class="{ 'workspace-empty': !isCardFormOpen }">
        <div v-if="!isCardFormOpen" class="empty-card" aria-hidden="true">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="9" cy="9" r="1.4" />
            <path d="m4 17 4-4 3 3 4-5 5 6" />
          </svg>
        </div>
        <h2>{{ isCardFormOpen ? '아직 카드가 없어요.' : '찾아 둔 장소를 카드에 담으세요' }}</h2>
        <p v-if="!isCardFormOpen" class="help">카테고리만 골라도 저장됩니다.</p>
        <button
          v-if="!isCardFormOpen"
          ref="addCardButton"
          class="button primary"
          type="button"
          aria-expanded="false"
          @click="openCardForm"
        >카드 추가</button>
      </section>

      <BoardCardForm
        v-if="isCardFormOpen"
        :is-saving="isSavingCard"
        :field-errors="cardFieldErrors"
        :save-error="cardSaveError"
        @submit="saveCard"
        @cancel="closeCardForm"
        @clear-error="clearCardError"
      />
    </div>
    <section v-else class="workspace-state">
      <p v-if="status === 'loading'" role="status">보드를 불러오는 중…</p>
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
  height: 100dvh;
  padding: 12px;
}
.workspace-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; }
.workspace-actions { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; }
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
.workspace-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  flex: 1;
  min-height: 0;
  gap: 12px;
  margin-top: 12px;
}
.workspace-content.with-card-form { grid-template-columns: minmax(0, 1fr) 340px; }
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
.workspace-empty { padding-block-end: clamp(32px, 12vh, 120px); }
.workspace-empty h2 { font-size: 24px; }
.workspace-empty .help { margin-bottom: 6px; }
.empty-card {
  display: grid;
  flex: none;
  width: 170px;
  height: 214px;
  margin-bottom: 12px;
  place-items: center;
  border: 2px dashed #cdb3a4;
  border-radius: 8px;
  background: rgb(255 255 255 / 50%);
  color: #b8998a;
  rotate: -3deg;
}
.workspace-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 180px), 220px));
  align-content: start;
  gap: 20px;
  margin: 0 auto;
  padding: 28px 12px;
  width: min(1144px, 100%);
  overflow-y: auto;
}
.workspace-photo { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; background: var(--sky); }
.workspace-cards h2 { white-space: pre-wrap; }

@media (max-width: 680px) {
  .workspace { height: auto; min-height: 100dvh; }
  .workspace-content.with-card-form { grid-template-columns: minmax(0, 1fr); }
}
</style>
