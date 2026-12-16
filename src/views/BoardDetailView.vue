<script setup>
// 보드 상세를 불러오고 선택한 이미지와 새 카드를 저장합니다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import { createBoardCard, requestBoard, uploadBoardImage } from '../api/boards'
import BoardCardForm from '../components/BoardCardForm.vue'
import BrandMark from '../components/BrandMark.vue'
import { useSession } from '../stores/session'

const props = defineProps({
  boardId: { type: String, required: true },
})

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const IMAGE_EXTENSION = /\.(png|jpe?g|webp)$/i
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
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
// 편집 중에만 미리보기를 유지하고, 업로드 성공 뒤에는 재시도에 쓸 이미지 ID를 보관합니다.
const cardImage = shallowRef(null)
const imageError = ref('')
const imageInput = useTemplateRef('imageInput')
const imageButton = useTemplateRef('imageButton')
const addCardButton = useTemplateRef('addCardButton')
let cardFormOrigin = 'card'

const travelPeriod = computed(() => {
  if (!board.value) return ''
  const { startDate, endDate } = board.value
  return startDate === endDate ? startDate : `${startDate} ~ ${endDate}`
})
const memberNames = computed(() => new Map(board.value?.members.map(member => [member.memberId, member.nickname])))

// 카드 입력을 열고 이전 입력에서 표시한 안내를 비웁니다.
function openCardForm(origin = 'card') {
  cardFieldErrors.value = {}
  cardSaveError.value = ''
  cardNotice.value = ''
  imageError.value = ''
  cardFormOrigin = origin
  isCardFormOpen.value = true
}

async function closeCardForm() {
  const focusButton = cardFormOrigin === 'image' ? imageButton : addCardButton
  isCardFormOpen.value = false
  clearCardImage()
  await nextTick()
  focusButton.value?.focus()
}

function clearCardError(field) {
  delete cardFieldErrors.value[field]
  cardSaveError.value = ''
}

// 파일이나 클립보드 이미지 한 장을 확인한 뒤 카드 입력에 미리보기를 띄웁니다.
function previewCardImage(file) {
  if (!board.value || isSavingCard.value) return
  if (file.size === 0) {
    imageError.value = '빈 파일은 올릴 수 없어요. 다른 이미지를 선택해 주세요.'
    return
  }
  if (file.size > MAX_IMAGE_BYTES) {
    imageError.value = '이미지는 5MB 이하로 선택해 주세요.'
    return
  }
  if (!IMAGE_TYPES.includes(file.type) && !IMAGE_EXTENSION.test(file.name)) {
    imageError.value = 'PNG, JPEG, WebP 이미지를 선택해 주세요.'
    return
  }

  if (!isCardFormOpen.value) openCardForm('image')
  clearCardImage()
  cardImage.value = { file, preview: URL.createObjectURL(file), imageId: null }
}

function chooseCardImage() {
  imageInput.value?.click()
}

function selectCardImage(event) {
  const file = event.target.files[0]
  event.target.value = ''
  if (file) previewCardImage(file)
}

// 메모 등 텍스트 입력에서의 붙여넣기는 브라우저 기본 동작을 따릅니다.
function pasteCardImage(event) {
  if (!board.value || isSavingCard.value || event.defaultPrevented) return
  const target = event.target
  if (target instanceof HTMLElement
    && (target.isContentEditable || target.matches('textarea, input:not([type="radio"])'))) return

  const clipboard = event.clipboardData
  const file = Array.from(clipboard?.files ?? [])
    .find(item => item.type.startsWith('image/') || IMAGE_EXTENSION.test(item.name))
    ?? Array.from(clipboard?.items ?? [])
      .find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
  if (!file) return
  event.preventDefault()
  previewCardImage(file)
}

// 보드 위에 파일을 놓을 수 있게 하고 브라우저가 파일을 직접 여는 동작을 막습니다.
function allowCardImageDrop(event) {
  const transfer = event.dataTransfer
  if (!transfer?.types.includes('Files')) return
  event.preventDefault()
  transfer.dropEffect = board.value && !isSavingCard.value ? 'copy' : 'none'
}

function dropCardImage(event) {
  const transfer = event.dataTransfer
  if (!transfer?.types.includes('Files')) return
  event.preventDefault()
  if (!board.value || isSavingCard.value) return

  const { files } = transfer
  if (files.length > 1) {
    imageError.value = '이미지를 한 번에 한 장씩 놓아 주세요.'
    return
  }
  if (files.length === 1) previewCardImage(files[0])
}

function clearCardImage() {
  if (cardImage.value) URL.revokeObjectURL(cardImage.value.preview)
  cardImage.value = null
  imageError.value = ''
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
  imageError.value = ''
  const image = cardImage.value
  try {
    if (image && !image.imageId) {
      const uploaded = await uploadBoardImage(currentBoard.boardId, image.file)
      if (board.value !== currentBoard) return
      image.imageId = uploaded.imageId
    }
    const payload = image ? { ...draft, imageId: image.imageId } : draft
    const card = await createBoardCard(currentBoard.boardId, payload)
    if (board.value !== currentBoard) return
    currentBoard.cards.push(card)
    cardNotice.value = '카드를 저장했어요.'
    await closeCardForm()
  } catch (error) {
    if (board.value !== currentBoard || await redirectForBoardAccess(error)) return
    if (error instanceof ApiError && error.status === 404) {
      isCardFormOpen.value = false
      isSavingCard.value = false
      clearCardImage()
      board.value = null
      status.value = 'missing'
      return
    }
    const field = error instanceof ApiError ? error.body.field : null
    if (field === 'category' || field === 'nameDesc' || field === 'placeId') {
      cardFieldErrors.value = { [field]: requestMessage(error) }
    } else if (field === 'file' || field === 'imageId') {
      // 서버가 이미지 참조를 거부하면 다음 저장 시 같은 로컬 파일을 다시 올릴 수 있습니다.
      if (field === 'imageId' && image) image.imageId = null
      imageError.value = requestMessage(error)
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
  clearCardImage()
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

onMounted(() => document.addEventListener('paste', pasteCardImage))
onBeforeUnmount(() => {
  document.removeEventListener('paste', pasteCardImage)
  clearCardImage()
  board.value = null
})
</script>

<template>
  <main class="workspace dotted-canvas" @dragover="allowCardImageDrop" @drop="dropCardImage">
    <input
      ref="imageInput"
      type="file"
      :accept="IMAGE_TYPES.join(',')"
      aria-label="보드 이미지"
      hidden
      @change="selectCardImage"
    >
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
          v-if="board.cards.length && !isCardFormOpen"
          ref="imageButton"
          class="button workspace-bar"
          type="button"
          :aria-describedby="imageError ? 'board-image-error' : undefined"
          @click="chooseCardImage"
        >이미지 파일 선택</button>
        <button
          v-if="board.cards.length"
          ref="addCardButton"
          class="button workspace-bar"
          type="button"
          :aria-expanded="isCardFormOpen"
          :aria-controls="isCardFormOpen ? 'board-card-entry' : undefined"
          :disabled="isCardFormOpen"
          @click="openCardForm()"
        >이미지 없이 추가</button>
      </div>
    </header>

    <p class="visually-hidden" role="status">{{ cardNotice }}</p>
    <p
      v-if="imageError && !isCardFormOpen && board?.cards.length"
      id="board-image-error"
      class="form-error workspace-image-error"
      role="alert"
    >{{ imageError }}</p>
    <div v-if="status === 'ready'" class="workspace-content" :class="{ 'with-card-form': isCardFormOpen }">
      <section v-if="board.cards.length" class="workspace-cards" aria-label="보드 카드">
        <article v-for="card in board.cards" :key="card.cardId" class="board-tile">
          <img v-if="card.imageUrl" class="workspace-photo" :src="card.imageUrl" alt="카드에 첨부한 이미지" loading="lazy">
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
        <h2>{{ isCardFormOpen ? '아직 카드가 없어요.' : '찾아 둔 장소를 붙여 넣으세요' }}</h2>
        <template v-if="!isCardFormOpen">
          <p class="help">
            이미지를 끌어다 놓거나 <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>V</kbd>로 붙여넣으세요.
            카테고리만 골라도 저장됩니다.
          </p>
          <div class="empty-actions">
            <button
              ref="imageButton"
              class="button primary"
              type="button"
              :aria-describedby="imageError ? 'board-image-error' : undefined"
              @click="chooseCardImage"
            >이미지 파일 선택</button>
            <button
              ref="addCardButton"
              class="button quiet empty-text-button"
              type="button"
              aria-expanded="false"
              @click="openCardForm()"
            >이미지 없이 추가</button>
          </div>
          <p v-if="imageError" id="board-image-error" class="form-error" role="alert">{{ imageError }}</p>
        </template>
      </section>

      <BoardCardForm
        v-if="isCardFormOpen"
        :is-saving="isSavingCard"
        :image-preview="cardImage?.preview"
        :image-error="imageError"
        :field-errors="cardFieldErrors"
        :save-error="cardSaveError"
        @submit="saveCard"
        @cancel="closeCardForm"
        @clear-error="clearCardError"
        @choose-image="chooseCardImage"
        @remove-image="clearCardImage"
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
.workspace-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.workspace-image-error { align-self: flex-end; margin-top: 8px; }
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
.workspace-actions > .workspace-bar { min-height: 39px; }
.workspace-bar.button { justify-content: center; border: 0; }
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
.workspace-empty .help { max-width: 420px; margin-bottom: 6px; }
.workspace-empty kbd { padding: 1px 4px; border: 1px solid var(--line); border-radius: 4px; background: var(--paper); font: inherit; }
.empty-actions { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.empty-text-button { text-decoration: underline; text-underline-offset: 3px; }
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
