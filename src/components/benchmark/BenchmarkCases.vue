<script setup>
// 같은 예시·회차는 한 행에 놓고, 비교 기준이 다른 실행은 각각의 목록에서 펼쳐 봅니다.
import { computed, nextTick, reactive, ref, useTemplateRef } from 'vue'
import { isSkipped, reasonText, skipReason, STATUS, versionAndModel } from '../../utils/benchmark'
import { itemKey } from '../../utils/benchmarkComparison'
import { conditionRows, rowKind } from '../../utils/benchmarkConditions'
import CaseDetail from './CaseDetail.vue'

const props = defineProps({
  runs: { type: Array, required: true },
  alignedRows: { type: Array, default: () => [] },
  comparable: { type: Boolean, required: true },
  titles: { type: Object, required: true },
})
const heading = useTemplateRef('heading')
const errorsOnly = ref(false)
const changedOnly = ref(false)
const scenario = ref('')
// 필터로 잠시 가려진 상세도 다시 표시할 때 열린 상태를 유지합니다.
const openKeys = reactive(new Set())
const paired = computed(() => props.alignedRows.length > 0)
const hasBlanks = computed(() => props.alignedRows.some(items => items.includes(null)))

// 양쪽이 완료된 쌍에서 조건 결과와 방문 일정의 차이를 셉니다.
function pairDifference(items) {
  if (!items.every(item => item?.status === 'COMPLETED')) return null
  const known = items.every(item => item.detail)
  const kinds = known ? conditionRows(props.runs, items).map(rowKind) : []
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

// 집계에서 제외한 실패·미실행도 같은 회차에 보여 줍니다. 과거 이력에는 예시·회차가 중복될 수 있습니다.
const lists = computed(() => {
  if (!paired.value) {
    return props.runs.map((run, i) => ({
      sources: [run],
      side: i ? '후보' : '기준',
      rows: run.items.map((item, index) => ({ key: `${run.runId}/${index}`, item, items: [item] })),
    }))
  }
  const rows = props.alignedRows.map(items => {
    const item = items[0] ?? items[1]
    return { key: itemKey(item), item, items, difference: pairDifference(items) }
  })
  return [{ sources: props.runs, side: '', rows }]
})
const scenarios = computed(() => [...new Set(lists.value.flatMap(list => list.rows.map(row => row.item.scenarioId)))])

// 한쪽에만 있는 회차는 그 실행의 상세만 열고 기준/후보 표시는 유지합니다.
function detailProps(list, items) {
  if (!items.includes(null)) return { runs: list.sources, items, side: list.side }
  const i = items[0] ? 0 : 1
  return { runs: [list.sources[i]], items: [items[i]], side: i ? '후보' : '기준' }
}

function needsAttention(item) {
  if (!item) return false
  return Boolean(item.reason || item.status === 'FAILED' || item.scoreStatus === 'FAILED'
    || item.metrics?.missing || item.metrics?.extra || item.metrics?.violation_count || isSkipped(item))
}

const filtered = computed(() => lists.value.map(list => ({
  ...list,
  rows: list.rows.filter(row => {
    if (scenario.value && row.item.scenarioId !== scenario.value) return false
    if (changedOnly.value && !differs(row.difference)) return false
    return !errorsOnly.value || row.items.some(needsAttention)
  }),
})))

function describe(item) {
  if (isSkipped(item)) return `미실행 · ${skipReason(item)}`
  if (item.reason) return `${STATUS[item.status]} · ${reasonText(item.reason)}`
  if (item.status !== 'COMPLETED' || !item.detail) {
    return [STATUS[item.status], item.traceId?.slice(0, 8)].filter(Boolean).join(' · ')
  }
  return `누락 ${item.metrics.missing} · 잘못 추가 ${item.metrics.extra} · 위반 ${item.metrics.violation_count}`
}

function toggle(key) {
  if (openKeys.has(key)) openKeys.delete(key)
  else openKeys.add(key)
}

function focusCases() {
  heading.value.focus({ preventScroll: true })
  heading.value.scrollIntoView({ block: 'start' })
}

// 달라진 조건에서 고른 회차를 펼치고 그 위치로 이동합니다.
async function openCase(key) {
  errorsOnly.value = false
  changedOnly.value = false
  scenario.value = ''
  openKeys.add(key)
  await nextTick()
  const target = document.getElementById(`case-${key}`)
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  target?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
  target?.querySelector('button')?.focus({ preventScroll: true })
}

defineExpose({ focusCases, openCase })
</script>

<template>
  <section class="cases-section" aria-labelledby="cases-title">
    <div class="cases-head">
      <h3 id="cases-title" ref="heading" tabindex="-1">예시별 결과</h3>
      <div class="filters">
        <button v-if="openKeys.size" class="collapse" type="button" @click="openKeys.clear()">모두 접기</button>
        <label><input v-model="errorsOnly" type="checkbox">문제가 있는 결과만</label>
        <label v-if="comparable"><input v-model="changedOnly" type="checkbox">두 실행의 결과가 다른 예시만</label>
        <select v-model="scenario" aria-label="예시 고르기">
          <option value="">모든 예시</option>
          <option v-for="id in scenarios" :key="id" :value="id">{{ id }}{{ titles[id] ? ` ${titles[id]}` : '' }}</option>
        </select>
      </div>
    </div>
    <p class="hint">
      여러 행을 펼쳐 메모, 조건, 방문 일정을 비교할 수 있습니다.
      <template v-if="hasBlanks">빈칸은 해당 실행에 이 예시나 회차가 없다는 뜻입니다.</template>
      ‘문제가 있는 결과만’을 선택하면 누락·잘못 추가·제약 위반·실패·미실행·점수 전송 실패를 표시합니다.
    </p>

    <div class="lists" :class="{ split: filtered.length > 1 }">
      <div v-for="list in filtered" :key="list.side" class="case-list" :class="{ paired }">
        <div class="list-head">
          <span v-if="paired" class="column-name">예시 · 회차</span>
          <span v-for="(run, i) in list.sources" :key="run.runId" class="lane"
                :class="i || list.side === '후보' ? 'candidate' : 'base'">
            <span class="swatch" aria-hidden="true"></span>{{ list.side || (i ? '후보' : '기준') }} {{ versionAndModel(run) }}
          </span>
          <span v-if="paired" class="column-name">결과 차이</span>
        </div>
        <ul v-if="list.rows.length" class="cases" :aria-label="list.side ? list.side + ' 실행 결과' : '기준과 후보 비교'">
          <li v-for="row in list.rows" :id="`case-${row.key}`" :key="row.key" :class="{ open: openKeys.has(row.key) }">
            <button type="button" class="case-toggle" :aria-expanded="openKeys.has(row.key)"
                    :aria-controls="`case-body-${row.key}`" @click="toggle(row.key)">
              <span class="case-name">
                <b>{{ row.item.scenarioId }}</b> {{ row.item.repeat }}회차
                <small v-if="titles[row.item.scenarioId]">{{ titles[row.item.scenarioId] }}</small>
              </span>
              <span v-for="(item, i) in row.items" :key="i" class="side"
                    :class="[i || list.side === '후보' ? 'candidate' : 'base', { bad: item?.reason }]">
                <template v-if="item">
                  <b class="lane"><span class="swatch" aria-hidden="true"></span>{{ list.side || (i ? '후보' : '기준') }}</b>
                  {{ describe(item) }}
                  <strong v-if="item.scoreStatus === 'FAILED'" class="bad">점수 전송 실패</strong>
                </template>
                <span v-else class="sr-only">{{ i ? '후보' : '기준' }}에 해당 회차 없음</span>
              </span>
              <span v-if="paired" class="case-diff">
                <template v-if="row.difference">
                  <span v-if="row.difference.regressed" class="bad"><span aria-hidden="true">✕ </span>새 오류 {{ row.difference.regressed }}</span>
                  <span v-if="row.difference.fixed" class="fixed"><span aria-hidden="true">✓ </span>개선 {{ row.difference.fixed }}</span>
                  <span v-if="row.difference.schedule" class="schedule">일정 반영만 다름 {{ row.difference.schedule }}</span>
                  <span v-if="row.difference.visits" class="schedule">방문 일정 다름</span>
                  <span v-if="!differs(row.difference)" class="same">{{ row.difference.known ? '결과 같음' : '상세 없음' }}</span>
                </template>
                <span v-else class="same">집계 제외</span>
              </span>
              <span class="case-open">{{ openKeys.has(row.key) ? '접기' : '상세' }}</span>
            </button>
            <div :id="`case-body-${row.key}`" :hidden="!openKeys.has(row.key)" class="case-body">
              <CaseDetail v-if="openKeys.has(row.key)" v-bind="detailProps(list, row.items)" />
            </div>
          </li>
        </ul>
        <p v-else class="empty">조건에 맞는 예시가 없습니다. 필터를 풀어 보세요.</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.cases-section { display: grid; gap: 6px; min-width: 0; }
.cases-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
h3 { scroll-margin-top: 16px; margin: 0 auto 0 0; font-size: 17px; }
.filters { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
.filters label { display: flex; align-items: center; gap: 6px; cursor: pointer; }
.filters input { width: 16px; height: 16px; margin: 0; accent-color: var(--basalt); }
select {
  min-height: 32px; max-width: 100%; padding: 3px 8px; border: 1px solid var(--line); border-radius: 8px;
  color: inherit; background: var(--paper); font: inherit;
}
.hint { color: var(--muted); font-size: 12px; }
.collapse { padding: 3px 6px; border: 0; background: none; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.lists { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin-top: 4px; }
.split { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.case-list {
  container-type: inline-size;
  --columns: minmax(115px, 26%) minmax(0, 1fr) auto;
}
.paired { --columns: 17% repeat(2, minmax(0, 1fr)) 22% 38px; }
.list-head, .case-toggle {
  display: grid; align-items: center; column-gap: 12px; padding: 10px 8px; text-align: left;
}
.list-head { border-top: 2px solid var(--basalt); border-bottom: 1px solid var(--line); font-weight: 800; }
.paired .list-head, .case-toggle { grid-template-columns: var(--columns); }
.base { --lane: var(--lane-base, #6b5a55); }
.candidate { --lane: var(--lane-candidate, #1d5c86); }
.lane { color: var(--lane); font-weight: 800; }
.swatch {
  display: inline-block; width: 9px; height: 9px; margin-right: 6px;
  border: 2px solid currentColor; border-radius: 50%;
}
.candidate .swatch { background: currentColor; }
.cases { margin: 0; padding: 0; list-style: none; }
.cases > li { border-bottom: 1px solid var(--line); scroll-margin-top: 12px; }
.case-toggle { width: 100%; border: 0; background: transparent; }
.case-toggle:hover, .open > .case-toggle { background: var(--sky); }
.case-name small { display: block; color: var(--muted); font-size: 12px; }
.side { font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.side .lane { margin-right: 5px; }
.bad { color: var(--error); }
strong.bad { margin-left: 6px; }
.case-diff { display: flex; flex-wrap: wrap; gap: 2px 10px; font-weight: 800; word-break: keep-all; }
.fixed { color: var(--fixed, #2f7a4a); }
.schedule { color: var(--lane-candidate, #1d5c86); }
.same { color: var(--muted); font-weight: 500; }
.case-open { justify-self: end; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.case-body { padding: 12px 8px 22px; }
.empty { padding: 16px; color: var(--muted); }

@container (max-width: 930px) {
  .side .lane { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
}
@container (max-width: 730px) {
  .paired .list-head { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .column-name { display: none; }
  .paired .case-toggle { grid-template-columns: minmax(0, 1fr) auto; row-gap: 4px; }
  .paired .side, .case-diff { grid-column: 1 / -1; }
  .paired .side .lane { position: static; width: auto; height: auto; clip-path: none; }
  .paired .case-open { grid-column: 2; grid-row: 1; }
}
@container (max-width: 430px) {
  .case-toggle { grid-template-columns: minmax(0, 1fr) auto; row-gap: 4px; }
  .side { grid-column: 1 / -1; }
  .case-open { grid-column: 2; grid-row: 1; }
}
@media (max-width: 900px) {
  .split { grid-template-columns: minmax(0, 1fr); }
}
</style>
