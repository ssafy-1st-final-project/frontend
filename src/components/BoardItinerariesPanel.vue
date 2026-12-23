<script setup>
// S05에서 저장된 초안을 확정하거나 보드 멤버가 고른 확정본을 읽습니다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { ApiError, requestMessage } from '../api'
import { confirmItinerary, requestConfirmedItineraries, requestConfirmedItinerary } from '../api/itineraries'
import CandidateItineraryResult from './CandidateItineraryResult.vue'

const props = defineProps({
  boardId: { type: Number, required: true },
  draft: { type: Object, default: null },
})
const emit = defineEmits(['back', 'close', 'access-error', 'show-history'])
const heading = useTemplateRef('heading')
const itinerary = shallowRef(props.draft)
const items = shallowRef([])
const selected = shallowRef(null)
const pending = ref('')
const error = ref('')
const needsRecalculation = ref(false)
const controller = new AbortController()
const isDraft = computed(() => itinerary.value?.status === 'DRAFT')
const title = computed(() => {
  if (isDraft.value) return '일정 초안'
  if (itinerary.value || selected.value) return '확정 일정'
  return '확정 이력'
})

// 확정 시각이 없는 이전 기록은 초안 생성 시각으로 구분합니다.
function historyTime(item) {
  const dateTime = item.confirmedAt ?? item.createdAt
  const time = dateTime.slice(0, 19).replace('T', ' ').replaceAll('-', '.')
  return `${time} ${item.confirmedAt ? '확정' : '초안 생성'}`
}

async function focusHeading() {
  await nextTick()
  heading.value?.focus()
}

// 조회에 실패하면 방금 고른 확정본으로 재시도할 수 있게 선택을 유지합니다.
async function loadHistory(item = null) {
  if (pending.value) return
  pending.value = 'load'
  error.value = ''
  selected.value = item
  itinerary.value = null
  focusHeading()
  try {
    if (item) {
      itinerary.value = await requestConfirmedItinerary(props.boardId, item.itineraryId, controller.signal)
    } else {
      const history = await requestConfirmedItineraries(props.boardId, controller.signal)
      items.value = history.items
    }
  } catch (cause) {
    if (controller.signal.aborted) return
    emit('access-error', cause)
    error.value = requestMessage(cause)
  } finally {
    pending.value = ''
  }
}

// 확정 응답은 ID와 상태만 반환하므로 보여 주던 방문 순서와 카드 정보는 유지합니다.
function showHistory() {
  emit('show-history')
  loadHistory()
}

async function confirmDraft() {
  if (!isDraft.value || pending.value || needsRecalculation.value) return
  pending.value = 'confirm'
  error.value = ''
  try {
    const saved = await confirmItinerary(itinerary.value.itineraryId)
    if (controller.signal.aborted) return
    itinerary.value = { ...itinerary.value, ...saved }
    focusHeading()
  } catch (cause) {
    if (controller.signal.aborted) return
    if (cause instanceof ApiError && ['ERR_ITINERARY_STALE', 'ERR_NOT_FOUND'].includes(cause.body.code)) {
      needsRecalculation.value = true
      error.value = '이 초안은 확정할 수 없어요. 조건을 확인하고 일정을 다시 계산해 주세요.'
      return
    }
    emit('access-error', cause)
    error.value = requestMessage(cause)
  } finally {
    pending.value = ''
  }
}

onMounted(() => {
  if (props.draft) focusHeading()
  else loadHistory()
})
onBeforeUnmount(() => controller.abort())
</script>

<template>
  <aside class="itinerary-panel" aria-labelledby="itinerary-title">
    <div class="itinerary-body">
      <header>
        <h2 id="itinerary-title" ref="heading" tabindex="-1">{{ title }}</h2>
        <p v-if="selected" class="help">{{ historyTime(selected) }}</p>
        <p v-else-if="itinerary && !isDraft" class="confirmed" role="status">이 일정을 확정했어요.</p>
      </header>
      <CandidateItineraryResult v-if="itinerary" :itinerary="itinerary" />
      <p v-else-if="pending" class="help" role="status">{{ title }}을 불러오는 중…</p>
      <div v-else-if="error" class="history-error">
        <p class="form-error" role="alert">{{ error }}</p>
        <button class="button" type="button" @click="loadHistory(selected)">다시 시도</button>
      </div>
      <ol v-else-if="items.length" class="history-list">
        <li v-for="item in items" :key="item.itineraryId">
          <button type="button" class="history-item" @click="loadHistory(item)">
            <strong>{{ historyTime(item) }}</strong>
            <span class="help">방문 {{ item.visitCount }}곳 · 제외 {{ item.excludedCount }}곳</span>
          </button>
        </li>
      </ol>
      <div v-else role="status">
        <p>아직 확정한 일정이 없어요.</p>
        <p class="help">보드에서 후보를 고르고 계산한 일정을 확정하면 여기에 표시돼요.</p>
      </div>
    </div>

    <footer>
      <p v-if="isDraft && error" class="form-error" role="alert">{{ error }}</p>
      <div class="itinerary-actions">
        <button v-if="needsRecalculation" class="button primary" type="button" @click="emit('back')">
          조건으로 돌아가기
        </button>
        <template v-else-if="isDraft">
          <button class="button quiet" type="button" :disabled="Boolean(pending)" @click="emit('back')">조건으로</button>
          <button class="button primary" type="button" :disabled="Boolean(pending)" @click="confirmDraft">
            {{ pending ? '확정 중…' : '이 일정으로 확정' }}
          </button>
        </template>
        <template v-else>
          <button v-if="itinerary || selected" class="button quiet" type="button"
                  :disabled="Boolean(pending)" @click="showHistory">확정 이력</button>
          <button class="button primary" type="button" @click="emit('close')">보드로</button>
        </template>
      </div>
    </footer>
  </aside>
</template>

<style scoped>
.itinerary-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-radius: 16px;
  background: var(--paper);
  box-shadow: var(--shadow);
}
.itinerary-body { display: grid; align-content: start; overflow: auto; gap: 12px; padding: 20px; }
h2 { margin: 0; font-size: 18px; }
p { margin: 0; overflow-wrap: anywhere; }
header p, p + p { margin-top: 4px; }
.confirmed { color: #2f7a4a; font-size: 13px; font-weight: 700; }
.history-error { display: grid; gap: 8px; justify-items: start; }
.history-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.history-item {
  display: grid;
  gap: 4px;
  width: 100%;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--paper);
  text-align: left;
  font-size: 14px;
}
.history-item:hover, .history-item:focus-visible { background: var(--sky); }
footer { display: grid; gap: 8px; margin-top: auto; padding: 12px 16px; border-top: 1px solid var(--line); }
.itinerary-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
</style>
