<script setup>
// 개발자 회원이 합성 자료로 평가를 접수하고 저장된 실행 결과를 다시 엽니다.
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import { requestCatalog, requestRun, requestRuns, startRun } from '../api/benchmarks'
import BrandMark from '../components/BrandMark.vue'
import BenchmarkSetup from '../components/benchmark/BenchmarkSetup.vue'
import BenchmarkResults from '../components/benchmark/BenchmarkResults.vue'
import { isRunning, runName } from '../utils/benchmark'

const router = useRouter()
const catalog = shallowRef(null)
const runs = shallowRef([])
const selectedId = ref('')
const comparisonId = ref('')
const loading = ref(true)
const catalogLoading = ref(false)
const submitting = ref(false)
const catalogError = ref('')
const historyError = ref('')
const submitError = ref('')
const controller = new AbortController()
const { signal } = controller
const PENDING_KEY = 'benchmark.pending'
const pending = shallowRef(null)
let pollTimer
let revision = 0
let catalogRevision = 0

const selected = computed(() => runs.value.find(run => run.runId === selectedId.value))
const comparison = computed(() => runs.value.find(run => run.runId === comparisonId.value))
// 이전 실행기의 미완료 보관본은 새 서버에서 갱신하거나 재개하지 않습니다.
const active = computed(() => runs.value.find(run => run.settingsHash && isRunning(run)))
const busy = computed(() => submitting.value || Boolean(active.value) || loading.value
  || catalogLoading.value || Boolean(pending.value))

// 권한이 회수된 경우 이전 조회 정보도 화면에 두지 않습니다.
function handleAccess(error) {
  if (signal.aborted) return true
  if (!(error instanceof ApiError)) return false
  if (error.status === 401 || (error.status === 403 && error.body.code !== 'ERR_CSRF_INVALID')) {
    runs.value = []
    catalog.value = null
    void router.replace({ name: error.status === 401 ? 'login' : 'boards' })
    return true
  }
  return false
}

// 서버 응답이 끊겨도 같은 탭에서 접수 ID를 잃지 않습니다.
function remember(id) {
  pending.value = id
  if (id) sessionStorage.setItem(PENDING_KEY, id)
  else sessionStorage.removeItem(PENDING_KEY)
}

function clearPending() {
  remember(null)
  submitError.value = ''
}

function showActive() {
  selectedId.value = active.value.runId
  comparisonId.value = ''
}

async function loadCatalog() {
  const current = ++catalogRevision
  catalogLoading.value = true
  catalogError.value = ''
  try {
    const response = await requestCatalog(signal)
    if (!signal.aborted && current === catalogRevision) catalog.value = response
  } catch (error) {
    if (current !== catalogRevision || handleAccess(error)) return
    catalog.value = null
    catalogError.value = requestMessage(error)
  } finally {
    if (current === catalogRevision) catalogLoading.value = false
  }
}

// 과거 실행을 보고 있는 동안에도 진행 중인 실행 한 건만 갱신합니다.
function schedulePoll() {
  if (!active.value || signal.aborted) return
  const id = active.value.runId
  const current = revision
  pollTimer = setTimeout(async () => {
    try {
      const run = await requestRun(id, signal)
      if (signal.aborted || current !== revision) return
      runs.value = runs.value.map(value => value.runId === id ? run : value)
      if (isRunning(run)) schedulePoll()
      else await loadCatalog()
    } catch (error) {
      if (current === revision && !handleAccess(error)) historyError.value = requestMessage(error)
    }
  }, 1500)
}

// 이력 재조회는 GET만 사용합니다. 접수 여부가 불명확한 실행은 자동으로 재요청하지 않습니다.
async function loadHistory() {
  const current = ++revision
  clearTimeout(pollTimer)
  loading.value = true
  historyError.value = ''
  try {
    const history = await requestRuns(signal)
    if (signal.aborted || current !== revision) return
    runs.value = history.items
    if (pending.value && runs.value.some(run => run.runId === pending.value)) {
      selectedId.value = pending.value
      comparisonId.value = ''
      clearPending()
    } else if (!selected.value) {
      selectedId.value = active.value?.runId ?? runs.value[0]?.runId ?? ''
      comparisonId.value = ''
    }
    schedulePoll()
  } catch (error) {
    if (!handleAccess(error)) historyError.value = requestMessage(error)
  } finally {
    if (current === revision) loading.value = false
  }
}

// 네트워크 오류 시에는 새 ID로 같은 유료 실행을 중복 접수하지 않습니다.
async function submit(options) {
  if (busy.value || historyError.value) return
  submitting.value = true
  submitError.value = ''
  try {
    const requestId = crypto.randomUUID()
    remember(requestId)
    const run = await startRun({ ...options, requestId })
    if (signal.aborted) return
    remember(null)
    selectedId.value = run.runId
    comparisonId.value = ''
    runs.value = [run, ...runs.value.filter(item => item.runId !== run.runId)]
    if (isRunning(run)) schedulePoll()
    else await loadCatalog()
  } catch (error) {
    if (handleAccess(error)) return
    if (error instanceof ApiError && [400, 403, 409].includes(error.status)) {
      remember(null)
      submitError.value = requestMessage(error)
    } else {
      submitError.value = '접수 여부를 확인할 수 없어요.'
    }
    await Promise.all([loadHistory(), loadCatalog()])
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  pending.value = sessionStorage.getItem(PENDING_KEY)
  void loadCatalog()
  void loadHistory()
})
onBeforeUnmount(() => {
  clearTimeout(pollTimer)
  controller.abort()
})
</script>

<template>
  <header class="board-header">
    <span class="board-brand"><BrandMark /> AI 여행 캔버스</span>
    <RouterLink class="account-link" :to="{ name: 'boards' }">내 보드</RouterLink>
  </header>
  <main>
    <h1>조건 해석 프롬프트 비교</h1>
    <p class="context">같은 제주 여행 예시로 두 버전을 따로 실행하고, 메모의 조건이 일정에 얼마나 반영됐는지 확인하세요.</p>
    <div class="workspace">
      <aside>
        <template v-if="pending && !submitting">
          <h2>접수 확인 중</h2>
          <p>이 실행 ID가 저장됐는지 실행 내역을 다시 조회하세요.</p>
          <p>{{ pending }}</p>
          <button type="button" class="button" :disabled="loading" @click="loadHistory">실행 내역 조회</button>
          <button type="button" class="button quiet" :disabled="loading || !!historyError"
                  @click="clearPending">확인을 마치고 새 실행 준비</button>
        </template>
        <template v-else-if="catalogError">
          <p class="form-error" role="alert">{{ catalogError }}</p>
          <button type="button" class="button" @click="loadCatalog">설정 다시 조회</button>
        </template>
        <BenchmarkSetup v-else-if="catalog" :catalog="catalog" :busy="busy || !!historyError"
                        :submitting="submitting" @start="submit" />
        <p v-else role="status">실행 설정을 불러오는 중…</p>
        <p v-if="submitError" class="form-error" role="alert">{{ submitError }}</p>
      </aside>
      <section class="history" aria-label="실행 내역">
        <div class="controls">
          <label>기준 실행
            <select v-model="selectedId" :disabled="!runs.length" @change="comparisonId = ''">
              <option v-if="!runs.length" value="">실행 내역 없음</option>
              <option v-for="run in runs" :key="run.runId" :value="run.runId">{{ runName(run) }}</option>
            </select>
          </label>
          <label>후보 실행
            <select v-model="comparisonId" :disabled="runs.length < 2">
              <option value="">선택 안 함</option>
              <option v-for="run in runs.filter(item => item !== selected)" :key="run.runId" :value="run.runId">
                {{ runName(run) }}
              </option>
            </select>
          </label>
          <button type="button" class="button" :disabled="loading || catalogLoading || submitting"
                  @click="loadHistory(); loadCatalog()">새로고침</button>
        </div>
        <p v-if="historyError" class="form-error" role="alert">{{ historyError }} 실행 내역을 새로고침하세요.</p>
        <p v-if="loading" role="status">실행 내역을 불러오는 중…</p>
        <button v-if="active && selected !== active" type="button" class="button"
                @click="showActive">
          진행 중인 실행으로 돌아가기
        </button>
        <BenchmarkResults v-if="selected" :key="selected.runId + comparisonId" :run="selected" :comparison="comparison" />
        <div v-else-if="!loading && !historyError" class="empty">
          <h2>아직 실행한 평가가 없어요</h2>
          <p>고정 응답으로 먼저 시도해 보세요. 실행 결과는 여기에 저장됩니다.</p>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
main { width: min(1450px, 100%); padding: 8px 28px 32px; margin-inline: auto; }
h1 { font-size: 27px; }
.context { margin: 3px 0 18px; color: var(--muted); }
.workspace { display: grid; grid-template-columns: 320px minmax(0, 1fr); align-items: start; gap: 16px; }
aside, .history { min-width: 0; padding: 20px; background: var(--paper); border-radius: 16px; overflow-wrap: anywhere; }
aside > p { margin: 8px 0; }
.controls { display: flex; align-items: end; gap: 12px; margin-bottom: 20px; }
.controls label { flex: 1; min-width: 0; display: grid; gap: 4px; font-size: 13px; font-weight: 700; }
select {
  width: 100%; min-width: 0; min-height: 36px; padding: 4px; border: 1px solid var(--line); border-radius: 8px;
  color: inherit; background: white; font: inherit; font-weight: 500;
}
.empty { padding: 80px 16px; text-align: center; border-top: 1px solid var(--line); }
.empty h2 { margin-bottom: 8px; font-size: 18px; }
@media (max-width: 960px) {
  .workspace { grid-template-columns: minmax(0, 1fr); }
  main { padding: 6px 12px 24px; }
}
@media (max-width: 620px) {
  .controls { display: grid; }
}
</style>
