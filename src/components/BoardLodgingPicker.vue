<script setup>
// 보드 생성 폼에서 예시 숙소를 검색하고 선택·해제합니다.
import { computed, nextTick, ref, useTemplateRef } from 'vue'

// 보드 생성 폼과 공유하는 숙소 선택값이며, 비워 두면 null입니다.
const selected = defineModel({ type: Object, default: null })

// 장소 검색 API가 연결되기 전 화면 검증에 사용하는 데이터입니다.
const SAMPLE_LODGINGS = [
  { id: 'hamdeok', name: '함덕 바다 호텔', address: '제주시 조천읍 함덕리' },
  { id: 'aewol', name: '애월 노을 펜션', address: '제주시 애월읍 애월리' },
  { id: 'seogwipo', name: '서귀포 정원 스테이', address: '서귀포시 서홍동' },
]

const isSearching = ref(false)
const keyword = ref('')
const searchInput = useTemplateRef('searchInput')
const searchButton = useTemplateRef('searchButton')
// 숙소 이름과 주소를 대상으로 띄어쓰기와 무관하게 검색합니다.
const matches = computed(() => {
  const query = keyword.value.replace(/\s+/g, '')
  return SAMPLE_LODGINGS.filter(({ name, address }) => `${name}${address}`.replace(/\s+/g, '').includes(query))
})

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
        ref="searchButton"
        type="button"
        class="text-button"
        :aria-expanded="isSearching"
        aria-controls="board-lodging-search"
        @click="toggleSearch"
      >{{ isSearching ? '닫기' : selected ? '바꾸기' : '숙소 찾기' }}</button>
      <button v-if="selected" type="button" class="text-button" @click="selectLodging(null)">선택 해제</button>
    </div>
    <div id="board-lodging-search" v-show="isSearching" class="lodging-search field">
      <label for="board-lodging-keyword">샘플 숙소 검색</label>
      <input
        id="board-lodging-keyword"
        ref="searchInput"
        v-model="keyword"
        type="search"
        placeholder="숙소 이름이나 지역으로 검색"
        autocomplete="off"
        @keydown.enter.prevent
      >
      <ul v-if="matches.length" class="lodging-results">
        <li v-for="lodging in matches" :key="lodging.id">
          <button type="button" @click="selectLodging(lodging)">
            <b>{{ lodging.name }}</b>
            <span class="help">{{ lodging.address }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="help no-results" role="status">일치하는 샘플 숙소가 없어요.</p>
    </div>
    <p class="help lodging-help">숙소를 비워 두면 매일 제주공항에서 출발한다고 보고 계산합니다.</p>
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
.lodging-results { margin: 4px 0 0; padding: 0; list-style: none; }
.lodging-results button { display: block; width: 100%; padding: 7px 9px; border: 0; border-radius: 6px; background: transparent; text-align: left; }
.lodging-results button:hover { background: var(--sky); }
.lodging-results span { display: block; }
.no-results, .lodging-help { margin-top: 6px; }
</style>
