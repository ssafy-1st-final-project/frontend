<script setup>
// 두 실행 모두 완료한 같은 예시·반복의 점수, 비용과 응답 시간을 나란히 놓고 후보에서 기준을 뺀 차이를 표시합니다.
import { computed } from 'vue'
import { amount, duration, formatDifference, fraction, ratio, versionAndModel } from '../../utils/benchmark'
import { summarize, summarizeAchievable } from '../../utils/benchmarkComparison'

const props = defineProps({
  runs: { type: Array, required: true },
  pairs: { type: Array, required: true },
})

const UNMEASURED = '측정 불가'

function count(value) {
  return Number.isFinite(value) ? String(Number(value.toFixed(4))) : UNMEASURED
}

function percentage(value) {
  return Number.isFinite(value) ? ratio(value) : UNMEASURED
}

// 화면에서 읽는 순서대로 해석 → 일정 → 비용을 묶습니다. hint는 단일 실행 여부(paired)에 따라 달라질 수 있습니다.
const GROUPS = [
  {
    name: '조건 해석',
    metrics: [
      { name: '누락한 정답 조건', hint: '정답에 있는데 AI가 찾지 못한 조건 수. 적을수록 좋습니다.',
        value: s => s.missing, show: count, diff: 'count' },
      { name: '잘못 추가한 조건', hint: '정답에 없는데 AI가 만든 조건 수. 적을수록 좋습니다.',
        value: s => s.extra, show: count, diff: 'count' },
      { name: '해석 F1', hint: '누락과 잘못 추가를 함께 본 점수. 높을수록 좋습니다.',
        value: s => s.f1, show: percentage, diff: 'points' },
      { name: '근거 없는 제안 비율', hint: '원문 인용 검사에서 버려진 제안의 비율. 낮을수록 좋습니다.',
        value: s => s.evidence, show: percentage, diff: 'points' },
    ],
  },
  {
    name: '일정 반영',
    metrics: [
      { name: '전달된 조건 충족률', hint: 'AI가 넘긴 조건 중 일정이 지킨 비율. AI가 놓친 조건은 분모에 없습니다.',
        value: s => s.fulfillment, show: (_, s) => fraction(s.satisfied, s.delivered), diff: 'points' },
      { name: '정답 기준 일정 반영률', hint: '정답 조건 중 최종 일정이 지킨 비율. 높을수록 좋습니다.',
        value: s => s.preference, show: (_, s) => fraction(s.reflected, s.expected), diff: 'points' },
      { name: '실현 가능한 조건 기준 반영률', hint: () => achievableHint.value,
        value: s => s.achievable.rate, show: (_, s) => fraction(s.achievable.reflected, s.achievable.possible),
        diff: 'points' },
      { name: '필수 제약 위반', hint: '운영시간·하루 활동시간 위반 수. 0이어야 합니다.',
        value: s => s.violations, show: count, diff: 'count' },
    ],
  },
  {
    name: '비용과 응답 시간',
    metrics: [
      { name: '건당 비용', value: s => s.average, show: (v, _, unit) => amount(v, unit), diff: 'amount' },
      { name: '합계 비용', hint: paired => paired ? '비교한 쌍만 더했습니다.' : '완료한 건만 더했습니다.',
        value: s => s.cost, show: (v, _, unit) => amount(v, unit), diff: 'amount' },
      { name: '응답 시간 중앙값', value: s => s.median, show: duration, diff: 'duration' },
      { name: '응답 시간 p95', hint: '가장 느린 5% 경계입니다.', value: s => s.p95, show: duration, diff: 'duration' },
    ],
  },
]

const paired = computed(() => props.runs.length === 2)
const achievable = computed(() => summarizeAchievable(props.pairs))
const achievableHint = computed(() => {
  const measured = achievable.value[0]?.measured ?? 0
  const unit = paired.value ? '쌍' : '건'
  const coverage = measured < props.pairs.length ? ` ${props.pairs.length}${unit} 중 ${measured}${unit} 집계.` : ''
  const restored = achievable.value.some(score => score.reconstructed)
  return '한 일정에서 함께 지킬 수 있는 최대 조건 수가 분모입니다. 날짜·시간대·날씨·체류 시간을 모두 지킨 방문만 셉니다.'
    + coverage + (restored ? ' 저장된 일정으로 재산출한 결과를 포함합니다.' : '')
})
const scores = computed(() => props.runs.map((_, index) => ({
  ...summarize(props.pairs.map(pair => pair[index])),
  achievable: achievable.value[index] ?? {},
})))
const groups = computed(() => GROUPS.map(group => ({
  name: group.name,
  rows: group.metrics.map(metric => {
    const values = scores.value.map(score => metric.value(score))
    const cells = scores.value.map((score, i) => metric.show(values[i], score, props.runs[i].unit))
    const difference = paired.value
      ? formatDifference(metric.diff, values[0], values[1], props.runs[0].unit) : ''
    const hint = typeof metric.hint === 'function' ? metric.hint(paired.value) : metric.hint
    return { name: metric.name, hint, cells, difference }
  }),
})))
</script>

<template>
  <section class="metrics" aria-labelledby="metrics-title">
    <h3 id="metrics-title">전체 지표</h3>
    <p class="hint">
      {{ paired ? `두 실행 모두 완료한 ${pairs.length}쌍` : `완료한 ${pairs.length}건` }}만 집계합니다.
      비율은 분자와 분모를 각각 더해 계산합니다.
    </p>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">완료 {{ pairs.length }}{{ paired ? '쌍' : '건' }} 기준</th>
            <th v-for="(run, i) in runs" :key="run.runId" scope="col" :class="i ? 'candidate' : 'base'">
              <span class="swatch" aria-hidden="true"></span>{{ paired ? (i ? '후보' : '기준') : '' }} {{ versionAndModel(run) }}
            </th>
            <th v-if="paired" scope="col">차이 <small>후보 − 기준</small></th>
          </tr>
        </thead>
        <tbody v-for="group in groups" :key="group.name">
          <tr class="group-row">
            <th :colspan="runs.length + (paired ? 2 : 1)" scope="rowgroup">{{ group.name }}</th>
          </tr>
          <tr v-for="row in group.rows" :key="row.name">
            <th scope="row">
              <span class="name">{{ row.name }}</span>
              <small v-if="row.hint">{{ row.hint }}</small>
            </th>
            <td v-for="(cell, i) in row.cells" :key="i">{{ cell }}</td>
            <td v-if="paired" class="difference">{{ row.difference }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.metrics { display: grid; gap: 6px; min-width: 0; }
h3 { margin: 0; font-size: 17px; }
.hint { color: var(--muted); font-size: 12px; }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
th, td { padding: 7px 10px; border-bottom: 1px solid var(--line); text-align: right; vertical-align: top; }
thead th { white-space: nowrap; border-bottom: 2px solid var(--basalt); font-weight: 800; }
thead th:first-child { color: var(--muted); font-weight: 700; }
thead small { color: var(--muted); font-size: 11px; font-weight: 500; }
th:first-child { text-align: left; }
.swatch {
  display: inline-block; width: 9px; height: 9px; margin-right: 6px;
  border: 2px solid currentColor; border-radius: 50%;
}
.base { color: var(--lane-base, #6b5a55); }
.candidate { color: var(--lane-candidate, #1d5c86); }
.candidate .swatch { background: currentColor; }
.group-row th { padding-top: 14px; border-bottom-color: transparent; font-size: 12px; font-weight: 800; color: var(--muted); }
tbody th { min-width: 180px; font-weight: 500; }
tbody th .name { display: block; font-weight: 700; }
tbody th small {
  display: block; max-width: 44ch; color: var(--muted); font-size: 12px; line-height: 1.4; word-break: keep-all;
}
td { white-space: nowrap; }
.difference { font-weight: 800; }
</style>
