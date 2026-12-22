<script setup>
// 유효한 완료 쌍만 집계하고 실패·미실행과 과거 이력은 원본 상태로 표시합니다.
import { computed, ref } from 'vue'
import { isSkipped, reasonText, STATUS } from '../../utils/benchmark'
import { compareRuns, itemKey } from '../../utils/benchmarkComparison'
import RunSummary from './RunSummary.vue'
import MetricTable from './MetricTable.vue'
import CaseDetail from './CaseDetail.vue'

const props = defineProps({
  run: { type: Object, required: true },
  comparison: { type: Object, default: null },
})
const errorsOnly = ref(false)
const scenario = ref('')
const openKey = ref('')
const runs = computed(() => [props.run, props.comparison].filter(Boolean))
const result = computed(() => props.comparison ? compareRuns(props.run, props.comparison) : null)
const comparable = computed(() => Boolean(result.value?.pairs.length))
const pairs = computed(() => {
  if (result.value) return result.value.pairs
  if (!props.run.promptSource) return []
  return props.run.items.filter(item => item.status === 'COMPLETED').map(item => [item])
})
const scenarios = computed(() => [...new Set(runs.value.flatMap(run => run.items.map(item => item.scenarioId)))])
const rows = computed(() => {
  if (comparable.value) {
    const candidates = new Map(props.comparison.items.map(item => [itemKey(item), item]))
    return props.run.items.map(item => ({
      key: itemKey(item), sources: runs.value, items: [item, candidates.get(itemKey(item))],
    }))
  }
  return runs.value.flatMap((run, i) => run.items.map((item, index) => ({
    key: `${run.runId}/${index}`, sources: [run], items: [item], side: i ? '후보' : '기준',
  })))
})
const filtered = computed(() => rows.value.filter(row => {
  if (scenario.value && row.items[0].scenarioId !== scenario.value) return false
  return !errorsOnly.value || row.items.some(item => item.reason || item.scoreStatus === 'FAILED'
    || item.metrics?.missing || item.metrics?.extra || item.metrics?.violation_count || isSkipped(item))
}))

function describe(item) {
  if (isSkipped(item)) return '미실행 · 평가 중단으로 건너뜀'
  if (item.reason) return `${STATUS[item.status]} · ${reasonText(item.reason)}`
  if (item.status !== 'COMPLETED' || !item.detail) {
    return [STATUS[item.status], item.traceId?.slice(0, 8)].filter(Boolean).join(' · ')
  }
  return `누락 ${item.metrics.missing} · 잘못 추가 ${item.metrics.extra} · 위반 ${item.metrics.violation_count}`
}
</script>

<template>
  <section class="results" aria-label="선택한 실행 결과">
    <h2 v-if="comparable">
      비교 가능 {{ pairs.length }}/{{ run.items.length }}쌍
      <small v-if="pairs.length < run.items.length">양쪽이 완료된 항목만 집계합니다.</small>
    </h2>
    <p v-else-if="result" class="form-error" role="status">
      비교 불가 · {{ result.reasons.join(', ') }}. 각 실행을 따로 확인하세요.
    </p>
    <div class="summaries">
      <RunSummary v-for="(source, i) in runs" :key="source.runId" :run="source" :role-name="i ? '후보' : '기준'" />
    </div>
    <MetricTable v-if="pairs.length" :runs="runs" :pairs="pairs" />
    <div class="controls">
      <h2>예시별 결과</h2>
      <label><input v-model="errorsOnly" type="checkbox">확인 필요 항목만</label>
      <select v-model="scenario" aria-label="결과 예시">
        <option value="">전체 예시</option>
        <option v-for="id in scenarios" :key="id">{{ id }}</option>
      </select>
    </div>
    <div v-if="filtered.length" class="cases">
      <div v-for="row in filtered" :key="row.key">
        <button type="button" :aria-expanded="row.key === openKey" @click="openKey = row.key === openKey ? '' : row.key">
          <b>{{ row.items[0].scenarioId }} · {{ row.items[0].repeat }}회차</b>
          <span v-for="(item, i) in row.items" :key="i" :class="{ 'form-error': item.reason }">
            {{ row.side || (i ? '후보' : '기준') }} {{ describe(item) }}
            <strong v-if="item.scoreStatus === 'FAILED'" class="form-error">점수 전송 실패</strong>
          </span>
          <span aria-hidden="true">{{ row.key === openKey ? '접기' : '상세' }}</span>
        </button>
        <div v-if="openKey === row.key" class="case">
          <CaseDetail :runs="row.sources" :items="row.items" :side="row.side" />
        </div>
      </div>
    </div>
    <p v-else>해당하는 예시가 없습니다.</p>
  </section>
</template>

<style scoped>
.results {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; font-variant-numeric: tabular-nums; font-size: 13px;
}
.summaries { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 20px; }
h2 { font-size: 17px; margin-right: auto; }
small { margin-left: 8px; font-size: 13px; font-weight: 400; color: var(--muted); }
.controls { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; }
label { display: flex; align-items: center; }
input { accent-color: var(--basalt); }
select { font: inherit; padding: 5px; border: 1px solid var(--line); border-radius: 6px; background: white; color: inherit; }
button {
  display: flex; gap: 8px; align-items: baseline; width: 100%; text-align: left;
  padding: 10px; border: 0; border-top: 1px solid var(--line); background: transparent;
}
button:hover, button[aria-expanded=true] { background: var(--sky); }
button b { flex: 0 0 112px; }
button span:not(:last-child) { flex: 1; }
button span:last-child { text-decoration: underline; text-underline-offset: 3px; }
.case { padding: 10px 0 20px; }
@media (max-width: 740px) {
  button { display: grid; grid-template-columns: 1fr auto; }
  button span:not(:last-child) { grid-column: 1; }
  button span:last-child { grid-row: 1; grid-column: 2; }
}
</style>
