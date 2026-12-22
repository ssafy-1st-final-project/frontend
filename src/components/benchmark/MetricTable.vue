<script setup>
// 두 버전 모두 완료한 같은 예시·반복의 점수와 지연 시간을 표시합니다.
import { computed } from 'vue'
import { amount, duration, fraction, ratio, version } from '../../utils/benchmark'
import { summarize } from '../../utils/benchmarkComparison'

const props = defineProps({
  runs: { type: Array, required: true },
  pairs: { type: Array, required: true },
})

function measured(value) {
  return Number.isFinite(value) ? value : '측정 불가'
}

function percentage(value) {
  return Number.isFinite(value) ? ratio(value) : '측정 불가'
}

// 차이는 후보에서 기준을 뺀 값이며, 분모가 0이면 개선 폭도 없습니다.
function difference(previous, current) {
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return '측정 불가'
  const points = Number(((current - previous) * 100).toFixed(2))
  return `${points > 0 ? '+' : ''}${points}%p`
}

const scores = computed(() => props.runs.map((run, index) => {
  const score = summarize(props.pairs.map(pair => pair[index]))
  return {
    f1: score.f1, preference: score.preference,
    values: {
      '누락 / 잘못 추가': `${measured(score.missing)} / ${measured(score.extra)}`,
      '해석 F1': percentage(score.f1),
      '근거 없는 제안 비율': percentage(score.evidence),
      '전달된 조건 충족률': fraction(score.satisfied, score.delivered),
      '정답 기준 일정 반영률': fraction(score.reflected, score.expected),
      '필수 제약 위반': measured(score.violations),
      '건당 비용 / 합계': `${amount(score.average, run.unit)} / ${amount(score.cost, run.unit)}`,
      '응답 시간 중앙값 / p95': `${duration(score.median)} / ${duration(score.p95)}`,
    },
  }
}))
</script>

<template>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th scope="col">완료 {{ pairs.length }}{{ runs.length > 1 ? '쌍' : '건' }} 기준</th>
          <th v-for="(run, i) in runs" :key="run.runId" scope="col">
            {{ i ? '후보' : '기준' }} {{ version(run) }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(_, name) in scores[0].values" :key="name">
          <th scope="row">{{ name }}</th>
          <td v-for="(score, i) in scores" :key="i">{{ score.values[name] }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-if="scores.length === 2">
    후보 − 기준 · 해석 F1 <b>{{ difference(scores[0].f1, scores[1].f1) }}</b>
    · 정답 기준 일정 반영률 <b>{{ difference(scores[0].preference, scores[1].preference) }}</b>
  </p>
</template>

<style scoped>
.table-wrap { overflow: auto; }
table { width: 100%; border-collapse: collapse; text-align: right; white-space: nowrap; }
th, td { border-bottom: 1px solid var(--line); padding: 4px 10px; }
thead { background: var(--sky); }
th:first-child { text-align: left; }
tbody th { font-weight: 500; }
p { text-align: right; }
</style>
