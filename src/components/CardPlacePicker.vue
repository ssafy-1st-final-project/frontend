<script setup>
// 카드에 연결할 장소를 검색하고 선택하거나 해제합니다.
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { requestPlaces } from '../api/places'

const props = defineProps({
  disabled: { type: Boolean, default: false },
  selectionError: { type: String, default: '' },
  initialKeyword: { type: String, default: '' },
  focusOnMount: { type: Boolean, default: false },
})

const selected = defineModel({ type: Object, default: null })
const keyword = ref(props.initialKeyword)
const places = ref([])
const status = ref('idle')
const retries = ref(0)
const searchInput = useTemplateRef('searchInput')
const clearButton = useTemplateRef('clearButton')

// 일정 계산의 기본 시간을 서버 값으로 표시합니다.
const fallbackHours = computed(() => {
  const hours = selected.value?.openingHours
  if (!hours?.unverified) return ''
  const start = hours.defaultStart.slice(0, 5)
  const end = hours.defaultEnd.slice(0, 5)
  return `${start}–${end}`
})

// 검색어가 바뀌거나 패널을 닫으면 이전 검색과 입력 대기 시간을 취소합니다.
watch([() => keyword.value.trim(), retries], ([query], _previous, onCleanup) => {
  if (!query) {
    status.value = 'idle'
    return
  }

  const controller = new AbortController()
  status.value = 'loading'
  const timer = setTimeout(() => loadPlaces(query, controller.signal), 250)
  onCleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
}, { immediate: true })

// 현재 검색어의 결과만 표시하고 실패하면 같은 검색어로 다시 시도할 수 있게 합니다.
async function loadPlaces(query, signal) {
  try {
    const items = await requestPlaces(query, signal)
    if (signal.aborted) return
    places.value = items
    status.value = 'ready'
  } catch {
    if (!signal.aborted) status.value = 'error'
  }
}

// 선택 뒤에는 해제 버튼으로, 해제 뒤에는 검색 입력 칸으로 포커스를 옮깁니다.
async function selectPlace(place) {
  selected.value = place
  keyword.value = ''
  await nextTick()
  const nextControl = place ? clearButton : searchInput
  nextControl.value?.focus()
}

onMounted(() => {
  if (props.focusOnMount) searchInput.value?.focus()
})
</script>

<template>
  <fieldset class="place-picker" :disabled="disabled">
    <legend>정확한 위치 <span>선택</span></legend>
    <div v-if="selected" class="selected-place">
      <div class="place-details">
        <span class="visually-hidden">선택한 장소</span>
        <strong>{{ selected.name }}</strong>
        <span v-if="selected.address" class="help">{{ selected.address }}</span>
        <span v-if="fallbackHours" class="help" role="status">
          운영시간 미확인 · 일정 계산 시 <span class="hours-range">{{ fallbackHours }}</span> 적용
        </span>
      </div>
      <button
        ref="clearButton"
        class="button quiet clear-place"
        type="button"
        :aria-describedby="selectionError ? 'card-place-error' : undefined"
        @click="selectPlace(null)"
      >선택 해제</button>
    </div>
    <div v-else class="field">
      <input
        ref="searchInput"
        :value="keyword"
        @input="keyword = $event.target.value"
        type="search"
        aria-label="장소 검색"
        placeholder="장소 이름이나 주소로 검색"
        autocomplete="off"
        @keydown.enter.prevent
      >
      <p v-if="status === 'loading'" class="help" role="status">장소를 찾는 중이에요.</p>
      <div v-else-if="status === 'error'" class="search-error">
        <p class="form-error" role="alert">장소를 불러오지 못했어요.</p>
        <button class="button quiet" type="button" @click="retries++">다시 시도</button>
      </div>
      <template v-else-if="status === 'ready'">
        <ul v-if="places.length" class="place-results" aria-label="장소 검색 결과">
          <li v-for="place in places" :key="place.placeId">
            <!-- 한글 조합을 확정하는 blur가 클릭 전에 검색 목록을 교체하지 않게 합니다. -->
            <button class="place-details place-result" type="button" @mousedown.prevent @click="selectPlace(place)">
              <strong>{{ place.name }}</strong>
              <span v-if="place.address" class="help">{{ place.address }}</span>
            </button>
          </li>
        </ul>
        <p v-else class="help" role="status">검색 결과가 없어요. 다른 이름이나 주소로 찾아보세요.</p>
      </template>
    </div>
    <p v-if="selectionError" id="card-place-error" class="form-error" role="alert">{{ selectionError }}</p>
  </fieldset>
</template>

<style scoped>
.place-picker { min-width: 0; margin: 0; padding: 0; border: 0; }
.place-picker legend { margin-bottom: 8px; padding: 0; font-size: 13px; font-weight: 800; }
.place-picker legend span { color: var(--muted); font-weight: 400; }
.place-picker > .form-error { margin-top: 6px; }
.selected-place {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--sky);
}
.place-details { display: grid; min-width: 0; gap: 2px; overflow-wrap: anywhere; }
.place-details .help { margin: 0; }
.hours-range { white-space: nowrap; }
.clear-place { flex: none; }
.clear-place, .search-error .button { padding-inline: 4px; font-size: 12px; text-decoration: underline; }
.search-error { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; }
.place-results { display: grid; gap: 4px; margin: 8px 0 0; padding: 0; list-style: none; }
.place-result {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--paper);
  text-align: left;
}
.place-result:not(:disabled):hover { background: var(--sky); }
</style>
