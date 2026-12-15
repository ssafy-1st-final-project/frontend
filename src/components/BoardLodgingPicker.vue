<script setup>
// 보드 생성 폼에서 등록된 숙소를 검색하고 선택·해제합니다.
import { nextTick, ref, useTemplateRef, watch } from 'vue'
import { requestLodgings } from '../api/places'

defineProps({ selectionError: { type: String, default: '' } })
const emit = defineEmits(['search-error'])

// 보드 생성 폼과 공유하는 숙소 선택값이며, 비워 두면 null입니다.
const selected = defineModel({ type: Object, default: null })

const isSearching = ref(false)
const keyword = ref('')
const matches = ref([])
const searchStatus = ref('loading')
const retryCount = ref(0)
const searchInput = useTemplateRef('searchInput')
const searchButton = useTemplateRef('searchButton')

// 검색어가 바뀌거나 검색을 닫으면 이전 요청과 입력 대기 시간을 취소합니다.
watch([isSearching, keyword, retryCount], ([open, query], _previous, onCleanup) => {
  if (!open) return

  const controller = new AbortController()
  searchStatus.value = 'loading'
  const timer = setTimeout(() => loadLodgings(query, controller.signal), query.trim() ? 250 : 0)
  onCleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
})

// 현재 검색어의 결과를 읽고 취소된 응답은 화면에 반영하지 않습니다.
async function loadLodgings(query, signal) {
  try {
    const items = await requestLodgings(query, signal)
    if (signal.aborted) return
    matches.value = items
    searchStatus.value = 'ready'
  } catch (error) {
    if (signal.aborted) return
    searchStatus.value = 'error'
    emit('search-error', error)
  }
}

// 검색 영역을 열고 검색 입력 칸으로 포커스를 옮깁니다.
async function toggleSearch() {
  isSearching.value = !isSearching.value
  keyword.value = ''
  if (!isSearching.value) return

  await nextTick()
  searchInput.value?.focus()
}

// 선택값을 폼에 반영하고, null을 받으면 선택을 해제합니다.
async function selectLodging(lodging) {
  selected.value = lodging
  isSearching.value = false
  await nextTick()
  searchButton.value?.focus()
}
</script>

<template>
  <section aria-labelledby="board-lodging-label">
    <h2 id="board-lodging-label">숙소 <span class="help">매일 출발하고 돌아오는 곳</span></h2>
    <div class="lodging-card">
      <span class="lodging-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 18V7m18 11v-6a2 2 0 0 0-2-2h-7v5m-9 0h18M8 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z" />
        </svg>
      </span>
      <div class="lodging-details" aria-live="polite">
        <b>{{ selected?.name ?? '선택한 숙소 없음' }}</b>
        <span v-if="selected" class="help">{{ selected.address }}</span>
      </div>
      <button
        id="board-lodging-search-button"
        ref="searchButton"
        type="button"
        class="text-button"
        :aria-expanded="isSearching"
        aria-controls="board-lodging-search"
        :aria-describedby="selectionError ? 'board-lodging-error' : undefined"
        @click="toggleSearch"
      >{{ isSearching ? '닫기' : selected ? '바꾸기' : '숙소 찾기' }}</button>
      <button
        v-if="selected"
        type="button"
        class="text-button"
        @click="selectLodging(null)"
      >선택 해제</button>
    </div>
    <div id="board-lodging-search" v-show="isSearching" class="lodging-search field">
      <label for="board-lodging-keyword">숙소 검색</label>
      <input
        id="board-lodging-keyword"
        ref="searchInput"
        v-model="keyword"
        type="search"
        placeholder="숙소 이름이나 지역으로 검색"
        autocomplete="off"
        @keydown.enter.prevent
      >
      <p v-if="searchStatus === 'loading'" class="help lodging-help" role="status">숙소를 찾는 중이에요.</p>
      <div v-else-if="searchStatus === 'error'" class="search-error">
        <p class="form-error" role="alert">숙소를 불러오지 못했어요.</p>
        <button type="button" class="text-button" @click="retryCount++">다시 시도</button>
      </div>
      <template v-else-if="matches.length">
        <p class="visually-hidden" role="status">숙소 {{ matches.length }}곳을 찾았어요.</p>
        <ul class="lodging-results">
          <li v-for="lodging in matches" :key="lodging.placeId">
            <button type="button" @click="selectLodging(lodging)">
              <b>{{ lodging.name }}</b>
              <span v-if="lodging.address" class="help">{{ lodging.address }}</span>
            </button>
          </li>
        </ul>
      </template>
      <p v-else class="help lodging-help" role="status">표시할 숙소가 없어요. 다른 이름이나 지역을 입력해 보세요.</p>
    </div>
    <p class="help lodging-help">숙소를 비워 두면 매일 제주공항에서 출발한다고 보고 계산합니다.</p>
    <p v-if="selectionError" id="board-lodging-error" class="form-error lodging-help" role="alert">{{ selectionError }}</p>
  </section>
</template>

<style scoped>
h2 { margin-bottom: 8px; font-size: 13px; font-weight: 800; }
h2 span { font-weight: 400; }
.lodging-card { display: flex; align-items: center; gap: 10px; padding: 9px 11px; border: 1px solid var(--line); border-radius: 12px; }
.lodging-icon { display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 10px; background: var(--sky); }
.lodging-details { flex: 1; min-width: 0; font-size: 13px; overflow-wrap: anywhere; }
.lodging-details span { display: block; }
.text-button { flex: none; padding: 4px 0; border: 0; background: transparent; font-size: 12px; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.lodging-search { margin-top: 8px; padding: 10px 11px; border: 1px solid var(--line); border-radius: 12px; }
.lodging-results { max-height: 11rem; overflow-y: auto; margin: 4px 0 0; padding: 2px; list-style: none; }
.lodging-results button { display: block; width: 100%; padding: 7px 9px; border: 0; border-radius: 6px; background: transparent; text-align: left; }
.lodging-results button:hover { background: var(--sky); }
.lodging-results span { display: block; }
.lodging-help { margin-top: 6px; }
.search-error { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 10px; }
</style>
