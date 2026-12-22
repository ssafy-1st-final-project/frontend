<script setup>
// 서버의 분모와 짝지은 차이를 유지하고 실행별 통계를 합산하지 않습니다.
import { computed, ref } from 'vue'
import { csvUrl } from '../../api/benchmarks'
import { METHODS, MODES, STATUS, amount, duration, isRunning, ratio, reasonText, traceLink } from '../../utils/benchmark'

const props = defineProps({
  run: { type: Object, required: true },
  comparison: { type: Object, default: null },
})
const POSITION = { '': '위치 전체', located_: '위치 있음', unlocated_: '위치 없음' }
const METRICS = {
  accuracy: '배정 정확도', coverage: '분류율', wrong_rate: '오분류율',
  unclassified_precision: '미분류 정확도', unsupported_evidence_rate: '근거 없음',
}
const PLAN = {
  feasible: '실행 가능률', preference_satisfaction: '선호 반영률', condition_satisfaction: '조건 충족률',
  interpretation_f1: '해석 F1', unsupported_evidence_rate: '근거 없음',
}
const BASELINE = { G1: 'G0', A4: 'A1', A2: 'A4' }
const position = ref('')
const errorsOnly = ref(false)
const scenario = ref('')
const counts = computed(() => {
  const values = { COMPLETED: 0, FAILED: 0, UNCERTAIN: 0, STOPPED: 0, RUNNING: 0, PENDING: 0, skipped: 0 }
  for (const item of props.run.items) {
    if (isSkipped(item)) values.skipped++
    else values[item.status]++
  }
  return values
})
const executed = computed(() => props.run.items.length - counts.value.skipped - counts.value.PENDING)
const transferFailures = computed(() => props.run.items.filter(item => item.scoreStatus === 'FAILED').length)
const issues = computed(() => props.run.items.filter(item =>
  (!isRunning(item) && item.status !== 'COMPLETED') || item.scoreStatus === 'FAILED'))
const runs = computed(() => [props.run, props.comparison].filter(Boolean))
const scenarios = computed(() => [...new Set(props.run.items.map(item => item.scenarioId))])
const items = computed(() => (errorsOnly.value ? issues.value : props.run.items)
  .filter(item => !scenario.value || scenario.value === item.scenarioId))
const sections = computed(() => [
  { key: 'region', title: '권역', prefix: 'region_' + position.value, metrics: METRICS, type: 'G' },
  { key: 'theme', title: '테마', prefix: 'theme_' + position.value, metrics: METRICS, type: 'G' },
  { key: 'plan', title: '일정', prefix: '', metrics: PLAN, type: 'A' },
].map(section => ({
  ...section,
  rows: runs.value.flatMap(run => ['G0', 'G1', 'A0', 'A1', 'A4', 'A2']
    .filter(method => method.startsWith(section.type) && run.summary?.[method])
    .map(method => ({ run, method, values: run.summary[method] }))),
})).filter(section => section.rows.length))

// 짝비교는 실행 안에서만 가능하며, 신뢰구간을 계산할 수 없는 경우 따로 알립니다.
const differences = computed(() => sections.value.flatMap(section => section.rows
  .filter(row => row.run === props.run)
  .flatMap(({ method, values }) => Object.entries(section.metrics).flatMap(([key, label]) => {
    const name = section.prefix + key
    if (!Number.isFinite(values['delta_' + name])) return []
    return [{
      name: `${method} − ${BASELINE[method]} · ${section.title} ${label}`,
      pairs: values['pairs_' + name], delta: values['delta_' + name],
      low: values['ci_low_' + name], high: values['ci_high_' + name],
    }]
  }))))

// 실행을 시작한 행은 추적 ID가 있습니다. 시작 전 중단한 행과 실행 도중 중단된 행을 구분합니다.
function isSkipped(item) {
  return item.status === 'STOPPED' && !item.traceId
}

function headline(item) {
  const m = item.metrics
  if (item.reason) return reasonText(item.reason)
  if (item.status !== 'COMPLETED') return '—'
  if (item.method.startsWith('G')) return `권역 ${ratio(m.region_accuracy)} · 테마 ${ratio(m.theme_accuracy)}`
  return `실행 가능 ${ratio(m.feasible)} · 선호 ${ratio(m.preference_satisfaction)}`
}
</script>

<template>
  <section class="results" aria-label="선택한 실행 결과">
    <header>
      <h2>{{ MODES[run.mode] }} · {{ STATUS[run.status] }}</h2>
      <a class="account-link" :href="csvUrl(run.runId)" download>CSV 다운로드</a>
    </header>
    <div class="meta">
      <span>실행 ID {{ run.runId }}</span>
      <span>{{ run.provider }} · 예상 {{ amount(run.estimatedCost, run.unit) }} · 장부 {{ amount(run.cost, run.unit) }}</span>
    </div>
    <div class="progress" role="status">
      <progress :value="executed" :max="run.items.length" aria-label="실행을 시작한 조합"></progress>
      <div class="counts">
        <b>{{ executed }}/{{ run.items.length }} 실행</b>
        <span>완료 {{ counts.COMPLETED }}</span>
        <span v-if="counts.RUNNING">진행 중 {{ counts.RUNNING }}</span>
        <span v-if="counts.PENDING">대기 {{ counts.PENDING }}</span>
        <span v-if="counts.FAILED" class="form-error">실패 {{ counts.FAILED }}</span>
        <span v-if="counts.UNCERTAIN" class="form-error">과금 미확인 {{ counts.UNCERTAIN }}</span>
        <span v-if="counts.STOPPED">중단 {{ counts.STOPPED }}</span>
        <span v-if="counts.skipped">미실행 {{ counts.skipped }}</span>
      </div>
    </div>
    <p v-if="run.reason" class="form-error">{{ reasonText(run.reason) }}</p>
    <p v-if="counts.UNCERTAIN" class="form-error">
      사용량이 확인되지 않아 예약액을 유지합니다. 과금 내역을 확인하세요.
    </p>
    <p v-if="transferFailures" class="form-error">점수 전송 실패 {{ transferFailures }}건 · 저장된 결과와 CSV를 확인하세요.</p>
    <p v-if="run.mode !== 'LIVE'" class="help">{{ MODES[run.mode] }} 결과는 실모델 성능 집계에서 제외됩니다.</p>
    <p v-if="comparison">비교 실행 {{ comparison.runId }} · {{ MODES[comparison.mode] }} · {{ comparison.provider }}</p>

    <template v-if="sections.length">
      <div class="bar">
        <h3>방식별 비교</h3>
        <select v-if="sections.some(section => section.type === 'G')" v-model="position" aria-label="정리 카드 위치">
          <option v-for="(label, key) in POSITION" :key="key" :value="key">{{ label }}</option>
        </select>
      </div>
      <div class="table-wrap">
        <table v-for="section in sections" :key="section.key">
          <thead>
            <tr>
              <th scope="col">{{ section.title }}</th>
              <th v-for="(label, key) in section.metrics" :key="key" scope="col">{{ label }}</th>
              <th scope="col">p50 / p95</th>
              <th scope="col">비용</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in section.rows" :key="row.run.runId + row.method" :class="{ compare: row.run !== run }">
              <th scope="row">{{ row.method }} {{ row.run === run ? '' : '(비교)' }}</th>
              <td v-for="(_, key) in section.metrics" :key="key">{{ ratio(row.values[section.prefix + key]) }}</td>
              <td>{{ duration(row.values.p50_ms) }} / {{ duration(row.values.p95_ms) }}</td>
              <td>{{ amount(row.values.cost, row.run.unit) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="help">‘—’는 적용 제외 또는 측정 불가입니다. 권역·테마에 같은 정리 비용이 표시됩니다. A4·A2의 공유 해석은 한 번만 집계합니다.</p>
      <details v-if="differences.length">
        <summary>선택한 실행의 방식 간 차이와 95% 신뢰구간</summary>
        <p v-for="pair in differences" :key="pair.name">
          {{ pair.name }} ({{ pair.pairs }}쌍) · {{ ratio(pair.delta) }}p
          <template v-if="Number.isFinite(pair.low) && Number.isFinite(pair.high)">
            [{{ ratio(pair.low) }}p, {{ ratio(pair.high) }}p]
            <strong v-if="pair.low <= 0 && pair.high >= 0">차이 확인 안 됨</strong>
          </template>
          <span v-else>구간 측정 불가</span>
        </p>
      </details>
    </template>

    <div class="bar">
      <h3>조합별 결과</h3>
      <label><input v-model="errorsOnly" type="checkbox"> 확인 필요 {{ issues.length }}건만 보기</label>
      <select v-model="scenario" aria-label="결과 시나리오">
        <option value="">전체 시나리오</option>
        <option v-for="id in scenarios" :key="id">{{ id }}</option>
      </select>
    </div>
    <div v-if="items.length" class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">시나리오 / 반복</th>
            <th scope="col">방식</th>
            <th scope="col">상태</th>
            <th scope="col">품질 또는 사유</th>
            <th scope="col">시간</th>
            <th scope="col">비용</th>
            <th scope="col">추적</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="[item.scenarioId, item.method, item.repeat].join('-')">
            <th scope="row">{{ item.scenarioId }} / {{ item.repeat }}</th>
            <td>{{ item.method }}</td>
            <td :class="{ 'form-error': item.reason }">{{ isSkipped(item) ? '미실행' : STATUS[item.status] }}</td>
            <td>
              <span v-if="isSkipped(item)">평가 중단으로 건너뜀</span>
              <details v-else-if="!isRunning(item)">
                <summary>{{ headline(item) }}</summary>
                <p>{{ METHODS[item.method] }} · {{ item.model }}</p>
                <p v-if="item.metrics.plan_ms != null">
                  해석 {{ duration(item.metrics.interpret_ms) }} · 계획 {{ duration(item.metrics.plan_ms) }}
                </p>
                <p v-if="item.method.startsWith('A')">
                  조건 충족 {{ ratio(item.metrics.condition_satisfaction) }} · 해석 F1 {{ ratio(item.metrics.interpretation_f1) }}
                </p>
                <p v-if="item.traceId">추적 ID {{ item.traceId }}</p>
                <p v-if="item.interpretationTraceId">해석 ID {{ item.interpretationTraceId }}</p>
              </details>
              <span v-else>—</span>
            </td>
            <td>{{ isRunning(item) || (item.status === 'STOPPED' && !item.latencyMs) ? '—' : duration(item.latencyMs) }}</td>
            <td>{{ isRunning(item) || isSkipped(item) ? '—' : amount(item.cost, run.unit) }}</td>
            <td>
              <a v-if="traceLink(item.traceUrl)" :href="traceLink(item.traceUrl)" target="_blank" rel="noopener noreferrer">
                Langfuse
              </a>
              <span v-else>—</span>
              <p v-if="item.scoreStatus === 'FAILED'" class="form-error">점수 전송 실패</p>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="help">해당하는 조합이 없습니다.</p>
  </section>
</template>

<style scoped>
.results { display: grid; gap: 10px; min-width: 0; grid-template-columns: minmax(0, 1fr); font-variant-numeric: tabular-nums; }
h2, h3 { margin: 0; }
h2 { font-size: 19px; }
h3 { margin-right: auto; font-size: 16px; }
header, .meta, .progress, .bar { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
.meta { font-size: 13px; color: var(--muted); overflow-wrap: anywhere; }
.progress { font-size: 13px; }
progress { flex: 1 1 120px; min-width: 100px; height: 10px; accent-color: var(--basalt); }
.counts { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px; white-space: nowrap; }
.counts span::before { content: '·'; margin-right: 8px; color: var(--muted); }
.bar { margin-top: 8px; }
label { display: flex; align-items: center; font-size: 13px; }
input { accent-color: var(--basalt); }
select { font: inherit; padding: 5px; border: 1px solid var(--line); border-radius: 6px; background: white; color: inherit; }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; text-align: right; white-space: nowrap; font-size: 13px; }
thead { background: var(--sky); }
th, td { padding: 7px 6px; border-bottom: 1px solid var(--line); }
th:first-child { text-align: left; }
.compare { color: var(--muted); }
details { text-align: left; white-space: normal; min-width: 175px; font-size: 13px; overflow-wrap: anywhere; }
details p { margin-top: 5px; }
summary { cursor: pointer; }
a { color: inherit; text-underline-offset: 3px; }
</style>
