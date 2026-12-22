<script setup>
// 같은 예시 원문에서 조건별 추출·반영과 두 일정의 방문 시각을 대조합니다.
import { computed } from 'vue'
import {
  amount, duration, fraction, isRunning, isSkipped, ratio, reasonText, STATUS, traceLink, version,
} from '../../utils/benchmark'
import { summarize } from '../../utils/benchmarkComparison'
import { conditionRows } from '../../utils/benchmarkConditions'
import { describeCondition } from '../../utils/candidateConditions'

const props = defineProps({
  runs: { type: Array, required: true },
  items: { type: Array, required: true },
  side: { type: String, default: '' },
})
const complete = computed(() => props.items.flatMap((item, i) =>
  item.status === 'COMPLETED' && item.detail ? [i] : []))
const rows = computed(() => complete.value.length
  ? conditionRows(complete.value.map(i => props.runs[i]), complete.value.map(i => props.items[i])) : [])
const cards = computed(() => props.items.find(item => item.detail)?.detail.cards ?? [])
const scores = computed(() => props.items.map(item => {
  const m = item.metrics
  if (m?.delivered == null && m?.preference_satisfaction == null) return null
  return {
    f1: ratio(m.interpretation_f1 ?? summarize([item]).f1),
    fulfillment: fraction(m.satisfied, m.delivered, m.condition_satisfaction),
    preference: fraction(m.reflected, m.expected_conditions, m.preference_satisfaction),
  }
}))

function visitName(id) {
  return cards.value.find(card => card.cardId === id)?.placeName || `카드 ${id}`
}

function hasOtherSchedule(run, item) {
  return item.status === 'COMPLETED' && item.scheduleHash && run.items.some(other =>
    other.scenarioId === item.scenarioId && other.status === 'COMPLETED'
    && other.scheduleHash && other.scheduleHash !== item.scheduleHash)
}
</script>

<template>
  <div v-if="rows.length" class="table-wrap">
    <table>
      <thead>
        <tr>
          <th scope="col">카드 원문</th>
          <th scope="col">조건</th>
          <th v-for="i in complete" :key="i" scope="col">
            {{ side || (i ? '후보' : '기준') }} {{ version(runs[i]) }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key">
          <th scope="row">{{ row.card?.placeName }}<br>“{{ row.card?.nameDesc || '메모 없음' }}”</th>
          <td>
            <strong v-if="row.change" :class="row.change === '개선' ? 'improved' : 'form-error'">
              {{ row.change }} ·
            </strong>
            {{ row.required ? '정답' : '정답 외' }}
            <br>{{ row.label }}
          </td>
          <td v-for="(result, i) in row.results" :key="i">
            <strong :class="{ 'form-error': !result.correct }">{{ result.label }}</strong>
            <span v-if="result.satisfied !== null && result.satisfied !== undefined">
              · {{ result.satisfied ? '일정 반영' : '미반영' }}
            </span>
            <p v-if="result.varies">반복마다 다름</p>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <details v-if="cards.length">
    <summary>전체 원문 {{ cards.length }}장</summary>
    <p v-for="card in cards" :key="card.cardId">{{ card.cardId }}. {{ card.placeName }} · {{ card.nameDesc || '메모 없음' }}</p>
  </details>
  <div class="columns">
    <article v-for="(item, i) in items" :key="runs[i].runId">
      <header>
        <b>{{ side || (i ? '후보' : '기준') }} {{ version(runs[i]) }} · {{ isSkipped(item) ? '미실행' : STATUS[item.status] }}</b>
        <a v-if="traceLink(item.traceUrl)" :href="traceLink(item.traceUrl)" target="_blank" rel="noopener noreferrer">
          Langfuse 기록
        </a>
      </header>
      <p v-if="isSkipped(item)">평가 중단으로 건너뜀</p>
      <p v-if="item.reason" class="form-error">{{ reasonText(item.reason) }}</p>
      <p v-if="item.scoreStatus === 'FAILED'" class="form-error">점수 전송 실패</p>
      <template v-if="item.status !== 'COMPLETED' && item.detail">
        <h4>중단 전 저장한 조건 · 비교 제외</h4>
        <p v-for="(rule, index) in item.detail.expected" :key="'expected' + index">
          정답 · {{ visitName(rule.cardId) }} · {{ describeCondition(rule, cards) }}
        </p>
        <p v-for="(rule, index) in item.detail.extracted" :key="'extracted' + index">
          추출 · {{ visitName(rule.cardId) }} · {{ describeCondition(rule, cards) }}
        </p>
      </template>
      <p v-if="!isRunning(item) && !isSkipped(item)">
        {{ item.model }} · {{ amount(item.cost, runs[i].unit) }} · {{ duration(item.latencyMs) }}
      </p>
      <template v-if="scores[i]">
        <p>해석 F1 {{ scores[i].f1 }}</p>
        <p>전달된 조건 충족률 <b>{{ scores[i].fulfillment }}</b></p>
        <p>정답 기준 일정 반영률 <b>{{ scores[i].preference }}</b></p>
      </template>
      <template v-if="item.detail?.visits.length">
        <h4>방문 일정 <span v-if="hasOtherSchedule(runs[i], item)">· 반복 결과가 달라요</span></h4>
        <p v-for="visit in item.detail.visits" :key="visit.cardId">
          <time>{{ visit.date }} {{ visit.arriveAt.slice(0, 5) }}–{{ visit.departAt.slice(0, 5) }}</time>
          {{ visitName(visit.cardId) }}
        </p>
      </template>
      <details v-if="item.traceId || item.promptHash || item.inputHash">
        <summary>호출 ID와 해시</summary>
        <p v-if="item.traceId">추적 ID {{ item.traceId }}</p>
        <p v-if="item.interpretationTraceId && item.interpretationTraceId !== item.traceId">
          해석 ID {{ item.interpretationTraceId }}
        </p>
        <p v-if="item.promptHash">프롬프트 {{ item.promptHash }}</p>
        <p v-if="item.inputHash">입력 {{ item.inputHash }}</p>
        <p v-if="item.answerHash">정답 {{ item.answerHash }}</p>
        <p v-if="item.scheduleHash">일정 {{ item.scheduleHash }}</p>
      </details>
    </article>
  </div>
</template>

<style scoped>
.table-wrap { overflow: auto; }
table { width: 100%; border-collapse: collapse; text-align: left; word-break: keep-all; }
th, td { border-bottom: 1px solid var(--line); padding: 6px 10px; min-width: 122px; }
thead { background: var(--sky); }
tbody th { font-weight: 500; }
.improved { color: #2f7a4a; }
summary { width: fit-content; cursor: pointer; font-weight: 700; }
details { margin-top: 8px; }
.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 18px; margin-top: 14px; }
header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 8px; }
h4 { margin: 8px 0 2px; }
time { display: inline-block; margin-right: 6px; color: var(--muted); }
a { color: inherit; text-underline-offset: 3px; }
</style>
