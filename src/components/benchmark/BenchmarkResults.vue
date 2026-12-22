<script setup>
// 비교 가능 여부와 핵심 수치를 먼저 보여 주고 달라진 조건, 전체 지표, 실행 정보, 예시별 결과 순으로 이어 갑니다.
// 유효한 완료 쌍만 집계하고 실패·미실행과 과거 이력은 원본 상태로 표시합니다.
import { computed, nextTick, ref } from 'vue'
import {
  formatDifference, fraction, isSkipped, progress, ratio, reasonText, STATUS, version,
} from '../../utils/benchmark'
import { compareRuns, itemKey, summarize } from '../../utils/benchmarkComparison'
import { collectChanges, conditionRows, rowKind } from '../../utils/benchmarkConditions'
import RunSummary from './RunSummary.vue'
import ConditionChanges from './ConditionChanges.vue'
import MetricTable from './MetricTable.vue'
import CaseDetail from './CaseDetail.vue'

const props = defineProps({
  run: { type: Object, required: true },
  comparison: { type: Object, default: null },
  // 예시 ID별 제목입니다. 카탈로그를 불러오지 못하면 비어 있습니다.
  titles: { type: Object, default: () => ({}) },
})
const errorsOnly = ref(false)
const changedOnly = ref(false)
const scenario = ref('')
const openKey = ref('')
const runs = computed(() => [props.run, props.comparison].filter(Boolean))
const result = computed(() => props.comparison ? compareRuns(props.run, props.comparison) : null)
const comparable = computed(() => Boolean(result.value?.pairs.length))
const waiting = computed(() => Boolean(result.value?.reasons.includes('실행 중')))
const pairs = computed(() => {
  if (result.value) return result.value.pairs
  if (!props.run.promptSource) return []
  return props.run.items.filter(item => item.status === 'COMPLETED').map(item => [item])
})
const excluded = computed(() => comparable.value ? props.run.items.length - pairs.value.length : 0)
const detailPairs = computed(() => comparable.value
  ? pairs.value.filter(pair => pair.every(item => item.detail)) : [])
const changes = computed(() => comparable.value ? collectChanges(runs.value, detailPairs.value) : [])
const visits = computed(() => {
  const hashed = pairs.value.filter(pair => pair.length === 2 && pair.every(item => item.scheduleHash))
  return { compared: hashed.length, differ: hashed.filter(([a, b]) => a.scheduleHash !== b.scheduleHash).length }
})

// 첫 화면에서 두 버전의 차이를 바로 읽도록 핵심 수치 네 개만 고릅니다.
const figures = computed(() => {
  if (!comparable.value) return []
  const [a, b] = runs.value.map((_, index) => summarize(pairs.value.map(pair => pair[index])))
  const count = value => Number.isFinite(value) ? String(value) : '측정 불가'
  const percent = value => Number.isFinite(value) ? ratio(value) : '측정 불가'
  // 차이가 0이면 '변동 없음', 아니면 단위를 붙인 차이를 괄호로 구분합니다.
  const change = (kind, previous, current, unit = '') => {
    const diff = formatDifference(kind, previous, current)
    if (diff === '측정 불가') return '(차이 측정 불가)'
    if (diff === '0' || diff === '0%p') return '(변동 없음)'
    return `(차이 ${diff}${unit})`
  }
  return [
    { name: '누락한 정답 조건', unit: '건', values: [count(a.missing), count(b.missing)],
      change: change('count', a.missing, b.missing, '건') },
    { name: '잘못 추가한 조건', unit: '건', values: [count(a.extra), count(b.extra)],
      change: change('count', a.extra, b.extra, '건') },
    { name: '해석 F1', unit: '', values: [percent(a.f1), percent(b.f1)], change: change('points', a.f1, b.f1) },
    { name: '정답 기준 일정 반영률', unit: '',
      values: [fraction(a.reflected, a.expected), fraction(b.reflected, b.expected)],
      change: change('points', a.preference, b.preference) },
  ]
})

// 끝나지 않은 항목이 있는 실행만 상태를 요약합니다.
const statuses = computed(() => {
  if (!result.value) return []
  return runs.value.flatMap((run, i) => {
    const counts = progress(run.items)
    if (counts.COMPLETED === run.items.length) return []
    const parts = [`완료 ${counts.COMPLETED}`]
    if (counts.RUNNING || counts.PENDING) parts.push(`진행·대기 ${counts.RUNNING + counts.PENDING}`)
    if (counts.FAILED) parts.push(`실패 ${counts.FAILED}`)
    if (counts.UNCERTAIN) parts.push(`과금 미확인 ${counts.UNCERTAIN}`)
    if (counts.STOPPED) parts.push(`중단 ${counts.STOPPED}`)
    if (counts.skipped) parts.push(`미실행 ${counts.skipped}`)
    return [{ key: run.runId, lane: i ? 'candidate' : 'base', text: `${i ? '후보' : '기준'} ${version(run)}: ${parts.join(', ')} / ${run.items.length}` }]
  })
})
const scenarios = computed(() => [...new Set(runs.value.flatMap(run => run.items.map(item => item.scenarioId)))])

// 양쪽이 완료된 쌍에서 조건 결과와 방문 일정의 차이를 셉니다.
function pairDifference(items) {
  if (!items.every(item => item?.status === 'COMPLETED')) return null
  const known = items.every(item => item.detail)
  const kinds = known ? conditionRows(runs.value, items).map(rowKind) : []
  const [a, b] = items
  return {
    known,
    regressed: kinds.filter(kind => kind === '새 오류').length,
    fixed: kinds.filter(kind => kind === '개선').length,
    schedule: kinds.filter(kind => kind === 'schedule').length,
    visits: Boolean(a.scheduleHash && b.scheduleHash && a.scheduleHash !== b.scheduleHash),
  }
}

function differs(difference) {
  return Boolean(difference && (difference.regressed || difference.fixed || difference.schedule || difference.visits))
}

const rows = computed(() => {
  if (comparable.value) {
    const candidates = new Map(props.comparison.items.map(item => [itemKey(item), item]))
    return props.run.items.map(item => {
      const items = [item, candidates.get(itemKey(item))]
      return { key: itemKey(item), sources: runs.value, items, side: '', difference: pairDifference(items) }
    })
  }
  return runs.value.flatMap((run, i) => run.items.map((item, index) => ({
    key: `${run.runId}/${index}`, sources: [run], items: [item], side: i ? '후보' : '기준', difference: null,
  })))
})

function needsAttention(item) {
  return Boolean(item.reason || item.scoreStatus === 'FAILED' || item.metrics?.missing || item.metrics?.extra
    || item.metrics?.violation_count || isSkipped(item))
}

const filtered = computed(() => rows.value.filter(row => {
  if (scenario.value && row.items[0].scenarioId !== scenario.value) return false
  if (changedOnly.value && !differs(row.difference)) return false
  return !errorsOnly.value || row.items.some(item => item && needsAttention(item))
}))

function describe(item) {
  if (!item) return '결과 없음'
  if (isSkipped(item)) return '미실행 · 평가 중단으로 건너뜀'
  if (item.reason) return `${STATUS[item.status]} · ${reasonText(item.reason)}`
  if (item.status !== 'COMPLETED' || !item.detail) {
    return [STATUS[item.status], item.traceId?.slice(0, 8)].filter(Boolean).join(' · ')
  }
  return `누락 ${item.metrics.missing} · 잘못 추가 ${item.metrics.extra} · 위반 ${item.metrics.violation_count}`
}

function roleName(row, i) {
  return row.side || (i ? '후보' : '기준')
}

function toggle(key) {
  openKey.value = openKey.value === key ? '' : key
}

// 달라진 조건에서 고른 회차를 펼치고 그 위치로 이동합니다.
async function openCase(key) {
  errorsOnly.value = false
  changedOnly.value = false
  scenario.value = ''
  openKey.value = key
  await nextTick()
  const target = document.getElementById(`case-${key}`)
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  target?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  target?.querySelector('button')?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="results">
    <div v-if="result" class="verdict" :class="comparable ? 'ok' : 'blocked'" role="status">
      <template v-if="comparable">
        <p class="verdict-title">
          <span aria-hidden="true">✓ </span>비교 가능 {{ pairs.length }}/{{ run.items.length }}쌍
          <small>모델·설정·입력·정답·채점 기준이 같습니다.</small>
        </p>
        <p v-if="excluded" class="excluded">한쪽이 끝나지 않은 {{ excluded }}쌍은 집계에서 뺐습니다.</p>
        <ul v-if="statuses.length" class="statuses">
          <li v-for="status in statuses" :key="status.key" :class="status.lane">{{ status.text }}</li>
        </ul>
        <dl class="figures">
          <div v-for="figure in figures" :key="figure.name">
            <dt>{{ figure.name }}</dt>
            <dd>
              <span class="base">기준 {{ figure.values[0] }}{{ figure.unit }}</span>
              <span class="arrow" aria-hidden="true">→</span>
              <span class="candidate">후보 {{ figure.values[1] }}{{ figure.unit }}</span>
              <b class="delta">{{ figure.change }}</b>
            </dd>
          </div>
        </dl>
      </template>
      <template v-else>
        <p class="verdict-title">
          <span aria-hidden="true">✕ </span>{{ waiting ? '실행이 끝난 뒤 비교할 수 있습니다' : '비교 불가' }}
        </p>
        <ul class="reasons">
          <li v-for="reason in result.reasons" :key="reason">{{ reason }}</li>
        </ul>
        <ul v-if="statuses.length" class="statuses">
          <li v-for="status in statuses" :key="status.key" :class="status.lane">{{ status.text }}</li>
        </ul>
        <p v-if="!waiting" class="next">개선 여부는 계산하지 않습니다. 같은 예시·반복 횟수로 실제 모델을 실행한 서로 다른 두 버전을 고르세요.</p>
      </template>
    </div>

    <template v-if="comparable">
      <ConditionChanges :runs="runs" :changes="changes" :checked="detailPairs.length" :visits="visits"
                        :titles="titles" @open-case="openCase" />
      <MetricTable :runs="runs" :pairs="pairs" />
    </template>

    <section class="run-info" aria-label="실행 정보와 CSV">
      <div class="summaries">
        <RunSummary v-for="(source, i) in runs" :key="source.runId" :run="source" :role-name="i ? '후보' : '기준'" />
      </div>
    </section>

    <MetricTable v-if="!comparable && pairs.length" :runs="runs" :pairs="pairs" />

    <section class="cases-section" aria-labelledby="cases-title">
      <div class="cases-head">
        <h3 id="cases-title">예시별 결과</h3>
        <div class="filters">
          <label><input v-model="errorsOnly" type="checkbox">문제가 있는 결과만</label>
          <label v-if="comparable"><input v-model="changedOnly" type="checkbox">두 버전 결과가 다른 예시만</label>
          <select v-model="scenario" aria-label="예시 고르기">
            <option value="">모든 예시</option>
            <option v-for="id in scenarios" :key="id" :value="id">{{ id }}{{ titles[id] ? ` ${titles[id]}` : '' }}</option>
          </select>
        </div>
      </div>
      <p class="hint">문제가 있는 결과: 누락·잘못 추가·제약 위반·실패·미실행·점수 전송 실패. 행을 누르면 메모, 조건, 방문 일정을 펼칩니다.</p>
      <ul v-if="filtered.length" class="cases">
        <li v-for="row in filtered" :id="`case-${row.key}`" :key="row.key" :class="{ open: row.key === openKey }">
          <button type="button" class="case-toggle" :aria-expanded="row.key === openKey"
                  :aria-controls="`case-body-${row.key}`" @click="toggle(row.key)">
            <span class="case-name">
              <b>{{ row.items[0].scenarioId }}</b> {{ row.items[0].repeat }}회차
              <small v-if="titles[row.items[0].scenarioId]">{{ titles[row.items[0].scenarioId] }}</small>
            </span>
            <span class="case-sides">
              <span v-for="(item, i) in row.items" :key="i" class="side"
                    :class="[roleName(row, i) === '후보' ? 'candidate' : 'base', { bad: item?.reason }]">
                <span class="swatch" aria-hidden="true"></span><b>{{ roleName(row, i) }}</b> {{ describe(item) }}
                <strong v-if="item?.scoreStatus === 'FAILED'" class="bad">점수 전송 실패</strong>
              </span>
            </span>
            <span v-if="row.difference" class="case-diff">
              <span v-if="row.difference.regressed" class="regressed"><span aria-hidden="true">✕ </span>새 오류 {{ row.difference.regressed }}</span>
              <span v-if="row.difference.fixed" class="fixed"><span aria-hidden="true">✓ </span>개선 {{ row.difference.fixed }}</span>
              <span v-if="row.difference.schedule" class="schedule"><span aria-hidden="true">◐ </span>일정 반영만 다름 {{ row.difference.schedule }}</span>
              <span v-if="row.difference.visits" class="schedule">방문 일정 다름</span>
              <span v-if="row.difference.known && !differs(row.difference)" class="same">결과 같음</span>
            </span>
            <span class="case-open" aria-hidden="true">{{ row.key === openKey ? '접기' : '상세' }}</span>
          </button>
          <div v-if="openKey === row.key" :id="`case-body-${row.key}`" class="case-body">
            <CaseDetail :runs="row.sources" :items="row.items" :side="row.side" />
          </div>
        </li>
      </ul>
      <p v-else class="empty">조건에 맞는 예시가 없습니다. 필터를 풀어 보세요.</p>
    </section>
  </div>
</template>

<style scoped>
.results { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; font-size: 13px; }
.verdict { display: grid; gap: 6px; padding: 12px 16px; border-radius: 12px; border: 1px solid; }
.verdict.ok { border-color: rgb(47 122 74 / 35%); background: rgb(47 122 74 / 6%); }
.verdict.blocked { border-color: rgb(180 35 24 / 30%); background: rgb(180 35 24 / 5%); }
.verdict-title { font-size: 15px; font-weight: 800; }
.verdict-title small { margin-left: 8px; color: var(--muted); font-size: 12px; font-weight: 500; }
.verdict.ok .verdict-title { color: var(--fixed, #2f7a4a); }
.verdict.blocked .verdict-title { color: var(--error); }
.excluded { font-weight: 700; }
.statuses { display: flex; flex-wrap: wrap; gap: 2px 16px; margin: 0; padding: 0; list-style: none; font-weight: 700; }
.statuses .base { color: var(--lane-base, #6b5a55); }
.statuses .candidate { color: var(--lane-candidate, #1d5c86); }
.figures {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 6px 18px;
  margin: 2px 0 0; padding-top: 8px; border-top: 1px solid rgb(47 122 74 / 20%);
}
.figures div { display: grid; gap: 1px; min-width: 0; }
.figures dt { color: var(--muted); font-size: 12px; }
.figures dd { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; margin: 0; font-variant-numeric: tabular-nums; }
.figures .base { color: var(--lane-base, #6b5a55); font-weight: 700; }
.figures .candidate { color: var(--lane-candidate, #1d5c86); font-weight: 800; }
.figures .arrow { color: var(--muted); }
.figures b { font-size: 14px; }
.figures .delta { color: var(--basalt); font-size: 13px; }
.reasons { display: flex; flex-wrap: wrap; gap: 6px; margin: 2px 0 0; padding: 0; list-style: none; }
.reasons li { padding: 2px 10px; border: 1px solid rgb(180 35 24 / 30%); border-radius: 999px; background: var(--paper); font-weight: 700; }
.next { color: var(--muted); }
.summaries { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 12px; }

.cases-section { display: grid; gap: 6px; min-width: 0; }
.cases-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
h3 { margin: 0 auto 0 0; font-size: 17px; }
.filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
.filters label { display: flex; align-items: center; gap: 6px; cursor: pointer; }
.filters input { width: 16px; height: 16px; margin: 0; accent-color: var(--basalt); }
select {
  min-height: 32px; max-width: 100%; padding: 3px 8px; border: 1px solid var(--line); border-radius: 8px;
  color: inherit; background: var(--paper); font: inherit;
}
.hint { color: var(--muted); font-size: 12px; }
.cases { margin: 4px 0 0; padding: 0; list-style: none; border-top: 2px solid var(--basalt); }
.cases > li { border-bottom: 1px solid var(--line); scroll-margin-top: 12px; }
.case-toggle {
  display: grid; grid-template-columns: 150px minmax(0, 1fr) auto auto; align-items: baseline; gap: 4px 14px;
  width: 100%; padding: 10px 8px; border: 0; background: transparent; text-align: left;
}
.case-toggle:hover, .open > .case-toggle { background: var(--sky); }
.case-name small { display: block; color: var(--muted); font-size: 12px; }
.case-sides { display: grid; gap: 2px; min-width: 0; }
.side { overflow-wrap: anywhere; }
.side b { margin-right: 4px; }
.side.base b { color: var(--lane-base, #6b5a55); }
.side.candidate b { color: var(--lane-candidate, #1d5c86); }
.swatch {
  display: inline-block; width: 8px; height: 8px; margin-right: 5px;
  border: 2px solid var(--lane-base, #6b5a55); border-radius: 50%;
}
.candidate .swatch { border-color: var(--lane-candidate, #1d5c86); background: var(--lane-candidate, #1d5c86); }
.bad { color: var(--error); }
strong.bad { margin-left: 6px; }
.case-diff { display: grid; gap: 2px; justify-items: end; font-weight: 800; white-space: nowrap; }
.regressed { color: var(--error); }
.fixed { color: var(--fixed, #2f7a4a); }
.schedule { color: var(--lane-candidate, #1d5c86); }
.same { color: var(--muted); font-weight: 500; }
.case-open { font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.case-body { padding: 12px 8px 22px; }
.empty { padding: 16px; color: var(--muted); }

@media (max-width: 760px) {
  .case-toggle { grid-template-columns: minmax(0, 1fr) auto; }
  .case-sides { grid-column: 1 / -1; grid-row: 2; }
  .case-diff { grid-column: 1 / -1; grid-row: 3; justify-items: start; display: flex; flex-wrap: wrap; gap: 2px 10px; }
  .case-open { grid-column: 2; grid-row: 1; }
}
</style>
