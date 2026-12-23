<script setup>
// 개발자 회원이 저장된 두 실행을 골라 차이를 바로 확인하고, 필요할 때만 실행 패널을 열어 프롬프트 한 버전의 평가를 접수합니다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import { requestCatalog, requestRun, requestRuns, startRun } from '../api/benchmarks'
import BrandMark from '../components/BrandMark.vue'
import BenchmarkSetup from '../components/benchmark/BenchmarkSetup.vue'
import BenchmarkResults from '../components/benchmark/BenchmarkResults.vue'
import {
  activeRuns, availableModels, initialRun, isRunning, MODES, progress, runName, runScope, runStatus, shortRunName,
  version, versionAndModel,
} from '../utils/benchmark'
import { comparablePartners, comparisonOptions, resolveAutoPair } from '../utils/benchmarkComparison'
import { loadAutoPair, saveAutoPair } from '../utils/benchmarkAutoPair'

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
// 실행 패널은 기본으로 닫아 저장된 결과부터 보여 줍니다. 실행 기록이 없을 때만 자동으로 엽니다.
const setupOpen = ref(false)
const setupToggle = useTemplateRef('setupToggle')
const setupHeading = useTemplateRef('setupHeading')
const controller = new AbortController()
const { signal } = controller
const PENDING_KEY = 'benchmark.pending'
// 접수 응답이 끊긴 실행을 다시 찾았을 때 짝지을 기준 실행 ID입니다.
const PENDING_BASE_KEY = 'benchmark.pendingBase'
const pending = shallowRef(null)
// 이 탭에서 접수한 실행을 접수 당시의 기준과 짝지을 예정입니다. { runId, baseId }
// 접수 여부 불명(PENDING_KEY)과 분리해, 접수가 확인된 실행만 새로고침 뒤에도 기억합니다.
let autoPair = null

function setAutoPair(value) {
  autoPair = value
  saveAutoPair(sessionStorage, value)
}

// 사용자가 직접 선택을 바꾸면 자동 후보 선택을 그만둡니다.
function userPicked() {
  setAutoPair(null)
}
const pollTimers = new Map()
let revision = 0
let catalogRevision = 0

const selected = computed(() => runs.value.find(run => run.runId === selectedId.value))
const comparison = computed(() => runs.value.find(run => run.runId === comparisonId.value))
const choices = computed(() => comparisonOptions(runs.value, selectedId.value, comparisonId.value))
const titles = computed(() => Object.fromEntries((catalog.value?.scenarios ?? []).map(item => [item.id, item.title])))
const active = computed(() => activeRuns(runs.value))
const runningRows = computed(() => active.value.map(run => ({ run, counts: progress(run.items) })))
const available = computed(() => catalog.value ? availableModels(catalog.value, active.value) : [])
const busy = computed(() => submitting.value || loading.value
  || catalogLoading.value || Boolean(pending.value))
// 후보를 고르지 않았을 때 바로 비교할 수 있는 실행을 제안합니다.
const partners = computed(() => selected.value && !comparisonId.value
  ? comparablePartners(selected.value, runs.value).slice(0, 4) : [])

function identity(run) {
  return [MODES[run.mode] ?? run.mode, runStatus(run), runScope(run)].filter(Boolean).join(', ')
}

// 실제 모델 표시는 아래 설명에 남기고 선택란에는 예시 수와 반복 횟수까지 보이게 합니다.
function optionLabel(run) {
  if (setupOpen.value) return shortRunName(run)
  if (run.mode === 'LIVE') return [shortRunName(run), runStatus(run), runScope(run)].filter(Boolean).join(' · ')
  return runName(run)
}

// 권한이 회수된 경우 이전 조회 정보도 화면에 두지 않습니다.
function handleAccess(error) {
  if (signal.aborted) return true
  if (!(error instanceof ApiError)) return false
  if (error.status === 401 || (error.status === 403 && error.body.code !== 'ERR_CSRF_INVALID')) {
    runs.value = []
    catalog.value = null
    setAutoPair(null)
    void router.replace({ name: error.status === 401 ? 'login' : 'boards' })
    return true
  }
  return false
}

// 서버 응답이 끊겨도 같은 탭에서 접수 ID를 잃지 않습니다.
function remember(id, baseId = null) {
  pending.value = id
  if (id) {
    sessionStorage.setItem(PENDING_KEY, id)
    if (baseId) sessionStorage.setItem(PENDING_BASE_KEY, baseId)
    else sessionStorage.removeItem(PENDING_BASE_KEY)
  } else {
    sessionStorage.removeItem(PENDING_KEY)
    sessionStorage.removeItem(PENDING_BASE_KEY)
  }
}

// 새 실행이 끝나 기준과 비교할 수 있으면 기준을 유지하고 새 실행을 후보로 고릅니다.
function settleAutoPair() {
  if (!autoPair) return
  const result = resolveAutoPair(autoPair, runs.value, {
    selectedId: selectedId.value, comparisonId: comparisonId.value,
  })
  if (result.status === 'wait') return
  setAutoPair(null)
  if (result.status === 'pair') {
    selectedId.value = result.baseId
    comparisonId.value = result.runId
  }
}

function clearPending() {
  remember(null)
  submitError.value = ''
}

function showActive(run) {
  userPicked()
  selectedId.value = run.runId
  comparisonId.value = ''
}

// 기준과 후보를 맞바꿉니다. 차이는 항상 후보에서 기준을 뺀 값입니다.
function swapRuns() {
  if (!comparisonId.value) return
  userPicked()
  const base = selectedId.value
  selectedId.value = comparisonId.value
  comparisonId.value = base
}

function pickPartner(run) {
  userPicked()
  comparisonId.value = run.runId
}

function refresh() {
  void loadHistory()
  void loadCatalog()
}

// 실행 패널을 열고 제목으로 포커스를 옮깁니다.
async function openSetup() {
  setupOpen.value = true
  // 다른 모델이 같은 GMS 예산을 쓰고 있으므로 패널을 열 때 잔액을 다시 읽습니다.
  if (active.value.length) void loadCatalog()
  await nextTick()
  setupHeading.value?.focus()
}

function closeSetup() {
  setupOpen.value = false
  setupToggle.value?.focus()
}

function toggleSetup() {
  if (setupOpen.value) closeSetup()
  else void openSetup()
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

function stopPolling() {
  for (const timer of pollTimers.values()) clearTimeout(timer)
  pollTimers.clear()
}

// 한 실행이 끝나거나 조회에 실패해도 다른 모델의 조회 주기는 유지합니다.
function schedulePoll(id) {
  if (signal.aborted || pollTimers.has(id)) return
  const current = revision
  const timer = setTimeout(async () => {
    try {
      const run = await requestRun(id, signal)
      if (signal.aborted || current !== revision) return
      pollTimers.delete(id)
      runs.value = runs.value.map(value => value.runId === id ? run : value)
      if (isRunning(run)) schedulePoll(id)
      else {
        settleAutoPair()
        await loadCatalog()
      }
    } catch (error) {
      if (current !== revision || handleAccess(error)) return
      pollTimers.delete(id)
      historyError.value = requestMessage(error)
    }
  }, 1500)
  pollTimers.set(id, timer)
}

// 이력 재조회는 GET만 사용합니다. 접수 여부가 불명확한 실행은 자동으로 재요청하지 않습니다.
async function loadHistory() {
  const current = ++revision
  stopPolling()
  loading.value = true
  historyError.value = ''
  try {
    const history = await requestRuns(signal)
    if (signal.aborted || current !== revision) return
    runs.value = history.items
    if (!runs.value.length) setupOpen.value = true
    if (pending.value && runs.value.some(run => run.runId === pending.value)) {
      setAutoPair({ runId: pending.value, baseId: sessionStorage.getItem(PENDING_BASE_KEY) })
      selectedId.value = pending.value
      comparisonId.value = ''
      clearPending()
    } else if (autoPair && !runs.value.some(run => run.runId === autoPair.runId)) {
      // 이력에 없는 오래된 대상은 버립니다.
      setAutoPair(null)
    }
    if (!selected.value) {
      // 새로고침 뒤에는 기억한 새 실행을 다시 고릅니다.
      selectedId.value = autoPair?.runId ?? active.value[0]?.runId ?? initialRun(runs.value)?.runId ?? ''
      comparisonId.value = ''
    }
    settleAutoPair()
    for (const run of active.value) schedulePoll(run.runId)
  } catch (error) {
    if (!handleAccess(error)) historyError.value = requestMessage(error)
  } finally {
    if (current === revision) loading.value = false
  }
}

// 네트워크 오류 시에는 새 ID로 같은 유료 실행을 중복 접수하지 않습니다.
async function submit(options) {
  if (busy.value || historyError.value) return
  if (active.value.length && (options.mode !== 'LIVE' || !available.value.some(item => item.model === options.model))) return
  submitting.value = true
  submitError.value = ''
  try {
    const requestId = crypto.randomUUID()
    // 기존 후보가 있어도 기준만 유지합니다. 첫 실행이면 짝지을 기준이 없습니다.
    const baseId = selectedId.value || null
    remember(requestId, baseId)
    const run = await startRun({ ...options, requestId })
    if (signal.aborted) return
    remember(null)
    setAutoPair({ runId: run.runId, baseId })
    selectedId.value = run.runId
    comparisonId.value = ''
    runs.value = [run, ...runs.value.filter(item => item.runId !== run.runId)]
    // 접수가 끝나면 패널을 닫아 좁은 화면에서도 진행 상황이 바로 보이게 합니다.
    closeSetup()
    if (isRunning(run)) schedulePoll(run.runId)
    else {
      settleAutoPair()
      await loadCatalog()
    }
  } catch (error) {
    if (handleAccess(error)) return
    if (error instanceof ApiError && [400, 403, 409].includes(error.status)) {
      remember(null)
      submitError.value = requestMessage(error)
    } else {
      submitError.value = '접수 여부를 확인할 수 없습니다. 위 안내에 따라 실행 기록을 다시 불러오세요.'
    }
    await Promise.all([loadHistory(), loadCatalog()])
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  pending.value = sessionStorage.getItem(PENDING_KEY)
  autoPair = loadAutoPair(sessionStorage)
  void loadCatalog()
  void loadHistory()
})
onBeforeUnmount(() => {
  stopPolling()
  controller.abort()
})
</script>

<template>
  <header class="board-header">
    <span class="board-brand"><BrandMark /> AI 여행 캔버스</span>
    <RouterLink class="account-link" :to="{ name: 'boards' }">내 보드</RouterLink>
  </header>
  <main class="compare-page">
    <div class="title-row">
      <div class="title">
        <h1>프롬프트 평가 결과 비교</h1>
        <p class="lead">프롬프트나 모델에 따라 같은 메모의 해석과 일정이 어떻게 달라졌는지 확인하세요.</p>
      </div>
      <div class="title-actions">
        <p v-if="runs.length" class="reuse">저장된 실행은 다시 실행하지 않고 볼 수 있습니다.</p>
        <button ref="setupToggle" type="button" class="button setup-toggle" :aria-expanded="setupOpen"
                aria-controls="setup-panel" @click="toggleSetup">
          <svg v-if="!setupOpen" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M7 2v10M2 7h10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
          {{ setupOpen ? '실행 패널 닫기' : '새 평가 실행' }}
        </button>
      </div>
    </div>

    <div v-if="pending && !submitting" class="banner pending" role="alert">
      <div>
        <p class="banner-title">접수 여부를 확인하세요</p>
        <p>요청을 보낸 뒤 응답이 끊겨 서버가 접수했는지 알 수 없습니다. 같은 요청이 두 번 과금되지 않도록 새 실행을 막아 두었습니다.</p>
        <p>실행 기록을 다시 불러와 이 실행 ID가 있는지 확인하세요. <code>{{ pending }}</code></p>
      </div>
      <div class="actions">
        <button type="button" class="button" :disabled="loading" @click="loadHistory">실행 기록 다시 불러오기</button>
        <button type="button" class="button quiet" :disabled="loading || !!historyError"
                @click="clearPending">확인했으니 새 실행 준비</button>
      </div>
    </div>
    <div v-if="active.length" class="banner running" role="status">
      <div v-for="{ run, counts } in runningRows" :key="run.runId" class="running-row">
        <b>{{ run.mode === 'LIVE' ? versionAndModel(run) : version(run) }} {{ MODES[run.mode] }} 실행 중</b>
        <span>{{ counts.executed }}/{{ run.items.length }} 시작 · 완료 {{ counts.COMPLETED }} · 실패 {{ counts.FAILED }} · 미실행 {{ counts.skipped }}</span>
        <button v-if="selected !== run" type="button" class="link" @click="showActive(run)">진행 상황 보기</button>
        <span v-else class="hint">현재 기준</span>
      </div>
      <p v-if="available.length && !setupOpen" class="hint">
        ‘새 평가 실행’에서 {{ available[0].model }}도 함께 실행할 수 있습니다.
      </p>
    </div>

    <div class="workspace" :class="{ 'with-setup': setupOpen }">
      <section v-show="setupOpen" id="setup-panel" class="panel setup-panel" aria-labelledby="setup-title">
        <div class="panel-head">
          <h2 id="setup-title" ref="setupHeading" tabindex="-1">새 평가 실행</h2>
          <button type="button" class="button quiet" @click="closeSetup">닫기</button>
        </div>
        <p class="hint">모델과 버전은 이번 평가에만 적용됩니다.</p>
        <div v-if="catalogError" class="load-error">
          <p class="form-error" role="alert">실행 설정을 불러오지 못했습니다. {{ catalogError }}</p>
          <button type="button" class="button" @click="loadCatalog">설정 다시 불러오기</button>
        </div>
        <BenchmarkSetup v-else-if="catalog" :catalog="catalog" :busy="busy || !!historyError"
                        :active="active"
                        :submitting="submitting" :reference="selected ?? null" :open="setupOpen" @start="submit" />
        <p v-else class="hint" role="status">실행 설정을 불러오는 중…</p>
        <p v-if="submitError" class="form-error" role="alert">{{ submitError }}</p>
      </section>

      <div class="compare-column">
        <section v-if="runs.length || historyError" class="panel picker" aria-labelledby="picker-title">
          <div class="picker-head">
            <h2 id="picker-title">비교할 두 실행</h2>
            <button type="button" class="button refresh" :disabled="loading || catalogLoading || submitting"
                    @click="refresh">새로고침</button>
          </div>
          <p v-if="historyError" class="form-error" role="alert">
            실행 기록을 불러오지 못했습니다. {{ historyError }} 새로고침하세요.
          </p>
          <div v-if="runs.length" class="lanes">
            <div class="lane base">
              <label for="pick-base"><span class="swatch" aria-hidden="true"></span>기준 <small>비교의 출발점으로 고른 기록</small></label>
              <select id="pick-base" v-model="selectedId" :disabled="choices.base.length < 2"
                      :title="selected ? runName(selected) : ''"
                      @change="comparisonId = ''; userPicked()">
                <option v-for="{ run, hidden } in choices.base" :key="run.runId" :value="run.runId" :hidden="hidden">
                  {{ optionLabel(run) }}
                </option>
              </select>
              <p v-if="selected" class="identity">{{ identity(selected) }}</p>
            </div>
            <button type="button" class="button swap" :disabled="!comparisonId" aria-label="기준과 후보 바꾸기"
                    title="기준과 후보 바꾸기" @click="swapRuns">
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3 5h10M13 5l-2.5-2.5M13 5l-2.5 2.5M13 11H3M3 11l2.5-2.5M3 11l2.5 2.5" fill="none"
                      stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              <span>바꾸기</span>
            </button>
            <div class="lane candidate">
              <label for="pick-candidate"><span class="swatch" aria-hidden="true"></span>후보 <small>기준과 비교할 기록</small></label>
              <select id="pick-candidate" v-model="comparisonId" :disabled="!choices.candidate.length"
                      :title="comparison ? runName(comparison) : ''" @change="userPicked">
                <option value="" :hidden="choices.hideClear">고르지 않음</option>
                <option v-for="{ run, hidden } in choices.candidate" :key="run.runId" :value="run.runId" :hidden="hidden">
                  {{ optionLabel(run) }}
                </option>
              </select>
              <p v-if="comparison" class="identity">{{ identity(comparison) }}</p>
              <div v-else-if="partners.length" class="partners">
                <span>바로 비교할 수 있는 실행</span>
                <button v-for="run in partners" :key="run.runId" type="button" class="chip" @click="pickPartner(run)">
                  {{ shortRunName(run) }}
                </button>
              </div>
              <p v-else-if="active.length && selected?.mode === 'LIVE'" class="identity">
                평가가 끝나면 두 실행이 모두 완료한 예시와 회차를 비교할 수 있습니다.
              </p>
              <p v-else-if="selected" class="identity">
                {{ selected.mode === 'LIVE' ? '바로 비교할 기록이 없습니다. 비교할 예시를 포함해 새 평가를 실행할 수 있습니다.'
                  : `${MODES[selected.mode] ?? selected.mode} 결과는 성능 비교에 쓰지 않습니다.` }}
                <button type="button" class="link" @click="openSetup">새 평가 실행</button>
              </p>
            </div>
          </div>
        </section>

        <section v-if="runs.length || !historyError" class="panel results-panel" aria-label="비교 결과">
          <p v-if="loading && !runs.length" class="hint" role="status">실행 기록을 불러오는 중…</p>
          <BenchmarkResults v-else-if="selected" :key="selected.runId + comparisonId" :run="selected"
                            :comparison="comparison" :titles="titles" />
          <div v-else-if="!historyError" class="empty">
            <h2>아직 실행 기록이 없습니다</h2>
            <p>‘새 평가 실행’에서 무료 점검을 먼저 실행해 결과 화면을 확인하세요.</p>
            <p>실제 모델 실행 두 건을 고르면 양쪽 모두 완료한 같은 예시와 회차를 비교합니다. 프롬프트 버전이 같아도 비교할 수 있습니다.</p>
          </div>
        </section>
      </div>
    </div>
  </main>
</template>

<style scoped>
/* 기준 실행은 현무암 돌색, 후보 실행은 제주 바다색이며 글자 라벨과 함께 씁니다. */
.compare-page {
  --lane-base: #6b5a55;
  --lane-candidate: #1d5c86;
  --fixed: #2f7a4a;
  --memo: #fff8e8;
  width: min(1480px, 100%);
  margin-inline: auto;
  padding: 0 28px 40px;
}
.title-row { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 8px 24px; margin-bottom: 12px; }
.title { display: grid; gap: 2px; min-width: 0; max-width: 78ch; }
h1 { font-size: 26px; font-weight: 800; letter-spacing: -0.03em; }
.lead { color: var(--muted); }
.title-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.reuse { color: var(--muted); font-size: 13px; }
.setup-toggle { display: inline-flex; align-items: center; gap: 6px; min-height: 38px; }
.setup-toggle[aria-expanded='true'] { background: var(--basalt); border-color: var(--basalt); color: white; }

.banner {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px;
  margin-bottom: 12px; padding: 10px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper);
  font-size: 13px;
}
.banner.pending { border-color: rgb(180 35 24 / 35%); background: #fdf3f1; }
.banner-title { color: var(--error); font-size: 14px; font-weight: 800; }
.banner code { font-family: ui-monospace, Consolas, monospace; font-size: 12px; overflow-wrap: anywhere; }
.banner.running { display: grid; justify-content: stretch; border-left: 4px solid var(--lane-candidate); }
.running-row {
  display: grid; grid-template-columns: minmax(235px, 1fr) 2fr 96px; gap: 4px 16px;
  align-items: center; font-variant-numeric: tabular-nums;
}
.running-row > :last-child { justify-self: end; }
.running-row + .running-row { border-top: 1px solid var(--line); padding-top: 8px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; }

.workspace { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 16px; }
.workspace.with-setup { grid-template-columns: minmax(0, 1fr) 340px; }
.with-setup .setup-panel {
  grid-column: 2; grid-row: 1; position: sticky; top: 12px; max-height: calc(100dvh - 24px); overflow: auto;
}
.with-setup .compare-column { grid-column: 1; grid-row: 1; }
.compare-column { display: grid; gap: 12px; min-width: 0; }
.panel { min-width: 0; padding: 18px 20px; border-radius: 16px; background: var(--paper); overflow-wrap: anywhere; }
.setup-panel { display: grid; gap: 12px; align-content: start; word-break: keep-all; }
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
h2 { font-size: 17px; font-weight: 800; }
.hint { color: var(--muted); font-size: 13px; }
.load-error { display: grid; gap: 10px; justify-items: start; }

.picker { display: grid; gap: 10px; padding-block: 14px; }
.picker-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.picker-head h2 { font-size: 15px; }
.refresh { min-height: 32px; }
.lanes { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: start; gap: 8px 12px; }
.lane { display: grid; gap: 4px; min-width: 0; }
.lane label { font-size: 13px; font-weight: 800; }
.lane label small { margin-left: 4px; color: var(--muted); font-size: 12px; font-weight: 500; }
.lane.base label { color: var(--lane-base); }
.lane.candidate label { color: var(--lane-candidate); }
.swatch {
  display: inline-block; width: 10px; height: 10px; margin-right: 6px;
  border: 2px solid currentColor; border-radius: 50%;
}
.lane.candidate .swatch { background: currentColor; }
select {
  width: 100%; min-width: 0; min-height: 38px; padding: 4px 8px; border: 1px solid var(--line); border-radius: 8px;
  color: inherit; background: var(--paper); font: inherit; font-weight: 600; font-variant-numeric: tabular-nums;
}
.lane.base select { border-left: 4px solid var(--lane-base); }
.lane.candidate select { border-left: 4px solid var(--lane-candidate); }
.identity { color: var(--muted); font-size: 12px; }
.swap { display: inline-flex; align-items: center; gap: 4px; min-height: 38px; margin-top: 22px; padding: 0 10px; }
.partners { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; font-size: 12px; color: var(--muted); }
.chip {
  padding: 2px 10px; border: 1px solid var(--lane-candidate); border-radius: 999px; background: var(--paper);
  color: var(--lane-candidate); font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums;
}
.chip:hover { background: #eef4f9; }
.link {
  padding: 0; border: 0; background: none; color: var(--basalt); font-weight: 700;
  text-decoration: underline; text-underline-offset: 3px;
}

.empty { display: grid; gap: 8px; max-width: 68ch; padding: 20px 4px 8px; word-break: keep-all; }

@media (max-width: 1100px) {
  .workspace.with-setup { grid-template-columns: minmax(0, 1fr); }
  .with-setup .setup-panel, .with-setup .compare-column { grid-column: auto; grid-row: auto; }
  .with-setup .setup-panel { position: static; max-height: none; overflow: visible; }
}
@media (max-width: 760px) {
  .running-row { grid-template-columns: 1fr; justify-items: start; }
  .running-row > :last-child { justify-self: start; }
  .compare-page { padding: 0 12px 28px; }
  .panel { padding: 14px; }
  .lanes { grid-template-columns: minmax(0, 1fr); }
  .swap { justify-self: start; margin-top: 0; }
  .title-row { align-items: stretch; }
  h1 { font-size: 22px; }
}
</style>
