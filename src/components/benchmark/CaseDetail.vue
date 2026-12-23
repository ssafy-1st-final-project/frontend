<script setup>
// 한 예시·회차에서 카드 메모별 조건, 두 일정의 방문과 제외 사유를 대조하고 호출 기록을 연결합니다.
import { computed } from 'vue'
import {
  amount, duration, fraction, isRunning, isSkipped, ratio, reasonText, skipReason, STATUS, traceLink, versionAndModel,
} from '../../utils/benchmark'
import { summarize } from '../../utils/benchmarkComparison'
import { conditionRows, rowKind } from '../../utils/benchmarkConditions'
import { describeCondition } from '../../utils/candidateConditions'

const props = defineProps({
  runs: { type: Array, required: true },
  items: { type: Array, required: true },
  // 짝이 없는 결과를 볼 때 '기준' 또는 '후보'를 받습니다.
  side: { type: String, default: '' },
})
const complete = computed(() => props.items.flatMap((item, i) =>
  item.status === 'COMPLETED' && item.detail ? [i] : []))
const rows = computed(() => complete.value.length
  ? conditionRows(complete.value.map(i => props.runs[i]), complete.value.map(i => props.items[i])) : [])
const cards = computed(() => props.items.find(item => item.detail)?.detail.cards ?? [])

// 조건을 카드 순서대로 묶어 같은 메모에서 나온 조건을 함께 읽습니다.
const groups = computed(() => {
  const order = new Map(cards.value.map((card, index) => [card.cardId, index]))
  const map = new Map()
  for (const row of rows.value) {
    const id = row.card?.cardId ?? 'unknown'
    if (!map.has(id)) map.set(id, { id, card: row.card, rows: [] })
    map.get(id).rows.push(row)
  }
  return [...map.values()].sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity))
})
const quietCards = computed(() => cards.value.filter(card => !groups.value.some(group => group.id === card.cardId)))
const changedCards = computed(() => new Set(rows.value.filter(row => row.change).map(row => row.card?.cardId)))

// 두 일정의 같은 날짜를 한 줄에 맞춥니다.
const schedule = computed(() => {
  if (!complete.value.length) return null
  const dates = [...new Set(complete.value.flatMap(i => (props.items[i].detail.visits ?? []).map(visit => visit.date)))].sort()
  return dates.map(date => ({
    date,
    cells: props.items.map(item => (item.status === 'COMPLETED' ? item.detail?.visits ?? [] : [])
      .filter(visit => visit.date === date)
      .toSorted((a, b) => a.arriveAt.localeCompare(b.arriveAt))),
  }))
})

// 같은 카드를 기준으로 한쪽의 제외 사유와 다른 쪽의 실제 방문을 맞춥니다.
const exclusions = computed(() => {
  const ids = new Set(complete.value.flatMap(i => (props.items[i].detail.exclusions ?? []).map(row => row.cardId)))
  const byId = new Map(cards.value.map(card => [card.cardId, card]))
  return [...ids].map(id => {
    const card = byId.get(id)
    return {
      id, name: card?.placeName || card?.nameDesc || `카드 ${id}`,
      cells: props.items.map(item => {
        if (item.status !== 'COMPLETED') return { note: `${statusOf(item)} · 일정 없음` }
        const exclusion = item.detail?.exclusions?.find(row => row.cardId === id)
        if (exclusion) return { reason: exclusion.reasonText || exclusion.reasonCode || '제외 사유 기록 없음' }
        const visit = item.detail?.visits?.find(row => row.cardId === id)
        return visit ? { visit } : { note: '제외 사유 기록 없음' }
      }),
    }
  })
})

const scores = computed(() => props.items.map(item => {
  const m = item.metrics
  if (item.status !== 'COMPLETED' || (m?.delivered == null && m?.preference_satisfaction == null
    && m?.achievable_conditions == null)) return null
  return {
    f1: ratio(m.interpretation_f1 ?? summarize([item]).f1),
    fulfillment: fraction(m.satisfied, m.delivered, m.condition_satisfaction),
    preference: fraction(m.reflected, m.expected_conditions, m.preference_satisfaction),
    achievable: fraction(m.achievable_reflected, m.achievable_conditions),
  }
}))

function roleOf(i) {
  return props.side || (i ? '후보' : '기준')
}

function laneOf(i) {
  return roleOf(i) === '후보' ? 'candidate' : 'base'
}

function statusOf(item) {
  return isSkipped(item) ? '미실행' : STATUS[item.status] ?? item.status
}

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
  <div class="detail">
    <section v-if="groups.length" class="block" aria-label="메모와 조건">
      <h4>메모와 조건</h4>
      <p class="hint">카드별로 정답과 모델이 추출한 조건을 대조합니다. 일정 반영은 최종 일정이 그 조건을 지켰는지 보여 줍니다.</p>
      <div class="table-wrap">
        <table class="conditions">
          <thead>
            <tr>
              <th scope="col">조건</th>
              <th v-for="i in complete" :key="i" scope="col" :class="laneOf(i)">
                <span class="swatch" aria-hidden="true"></span>{{ roleOf(i) }} {{ versionAndModel(runs[i]) }}
              </th>
            </tr>
          </thead>
          <tbody v-for="group in groups" :key="group.id">
            <tr class="card-row">
              <th :colspan="complete.length + 1" scope="rowgroup">
                <span class="memo">“{{ group.card?.nameDesc || '메모 없음' }}”</span>
                <small>{{ group.card?.placeName || '위치를 지정하지 않은 카드' }}</small>
              </th>
            </tr>
            <tr v-for="row in group.rows" :key="row.key">
              <th scope="row">
                <span class="label">{{ row.label }}</span>
                <small>{{ row.required ? '정답 조건' : '정답에 없는 조건' }}</small>
                <strong v-if="row.change" class="change" :class="row.change === '개선' ? 'fixed' : 'regressed'">
                  <span aria-hidden="true">{{ row.change === '개선' ? '✓' : '✕' }} </span>{{ row.change }}
                </strong>
                <strong v-else-if="rowKind(row) === 'schedule'" class="change schedule">
                  <span aria-hidden="true">◐ </span>일정 반영만 다름
                </strong>
              </th>
              <td v-for="(result, i) in row.results" :key="i" :class="{ wrong: !result.correct }">
                <b><span aria-hidden="true">{{ result.correct ? '✓' : '✕' }} </span>{{ result.label }}</b>
                <span v-if="result.satisfied === true" class="sat">일정 반영</span>
                <span v-else-if="result.satisfied === false" class="sat">일정 미반영</span>
                <span v-if="result.varies" class="varies">반복마다 다름</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <details v-if="complete.length && quietCards.length" class="quiet">
      <summary>조건이 없는 카드 {{ quietCards.length }}장</summary>
      <p v-for="card in quietCards" :key="card.cardId">
        “{{ card.nameDesc || '메모 없음' }}” <small>{{ card.placeName || '위치를 지정하지 않은 카드' }}</small>
      </p>
    </details>

    <section v-if="schedule" class="block" aria-label="방문 일정">
      <h4>방문 일정</h4>
      <p v-if="changedCards.size" class="hint">
        <span class="flag" aria-hidden="true">●</span> 표시는 두 실행의 조건 해석이 달라진 카드입니다.
      </p>
      <div class="schedule" :style="{ '--columns': items.length }">
        <div class="schedule-head">
          <p v-for="(item, i) in items" :key="runs[i].runId" :class="laneOf(i)">
            <span class="swatch" aria-hidden="true"></span>{{ roleOf(i) }} {{ versionAndModel(runs[i]) }}
            <small v-if="hasOtherSchedule(runs[i], item)">같은 실행의 다른 회차와 일정이 다름</small>
          </p>
        </div>
        <p v-if="!schedule.length" class="none">방문 일정이 없습니다.</p>
        <div v-for="day in schedule" :key="day.date" class="day">
          <p class="date">{{ day.date }}</p>
          <div class="cells">
            <ol v-for="(visits, i) in day.cells" :key="i" :class="laneOf(i)"
                :data-lane="`${roleOf(i)} ${versionAndModel(runs[i])}`"
                :aria-label="`${roleOf(i)} ${versionAndModel(runs[i])} ${day.date}`">
              <li v-if="!visits.length" class="none">
                {{ items[i].status !== 'COMPLETED' ? '일정 없음' : items[i].detail ? '방문 없음' : '방문 기록 없음' }}
              </li>
              <li v-for="visit in visits" :key="visit.cardId" :class="{ changed: changedCards.has(visit.cardId) }">
                <time>{{ visit.arriveAt.slice(0, 5) }}–{{ visit.departAt.slice(0, 5) }}</time>
                <span>{{ visitName(visit.cardId) }}</span>
                <span v-if="changedCards.has(visit.cardId)" class="flag" title="조건 해석이 달라진 카드">●<span class="visually-hidden"> 조건 해석이 달라진 카드</span></span>
              </li>
            </ol>
          </div>
        </div>
      </div>
    </section>

    <section v-if="schedule" class="block" aria-label="장소별 제외 사유">
      <h4>장소별 제외 사유</h4>
      <div v-if="exclusions.length" class="table-wrap">
        <table class="exclusions">
          <thead>
            <tr>
              <th scope="col">장소 또는 메모</th>
              <th v-for="(run, i) in runs" :key="run.runId" scope="col" :class="laneOf(i)">
                <span class="swatch" aria-hidden="true"></span>{{ roleOf(i) }} {{ versionAndModel(run) }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="entry in exclusions" :key="entry.id">
              <th scope="row">{{ entry.name }}</th>
              <td v-for="(cell, i) in entry.cells" :key="runs[i].runId">
                <template v-if="cell.visit">
                  <b>방문</b> {{ cell.visit.date }} {{ cell.visit.arriveAt.slice(0, 5) }}–{{ cell.visit.departAt.slice(0, 5) }}
                </template>
                <span v-else-if="cell.note" class="muted">{{ cell.note }}</span>
                <template v-else>{{ cell.reason }}</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <template v-else>
        <p v-for="i in complete" :key="i" class="muted">
          <template v-if="items.length > 1">{{ roleOf(i) }} · </template>
          {{ items[i].detail.exclusions ? '제외된 장소가 없습니다.' : '제외 사유 기록이 없습니다.' }}
        </p>
      </template>
    </section>

    <section class="block calls" aria-label="호출 결과">
      <h4>호출 결과</h4>
      <p v-if="schedule" class="hint">
        실현 가능한 조건의 수는 한 일정에서 함께 지킬 수 있는 정답 조건의 최대 개수입니다.
        장소별로 날짜·시간대·날씨·체류 시간을 모두 지킨 방문만 셉니다.
      </p>
      <div class="columns">
        <article v-for="(item, i) in items" :key="runs[i].runId" :class="laneOf(i)">
          <header>
            <b><span class="swatch" aria-hidden="true"></span>{{ roleOf(i) }} {{ versionAndModel(runs[i]) }} · {{ statusOf(item) }}</b>
            <a v-if="traceLink(item.traceUrl)" :href="traceLink(item.traceUrl)" target="_blank" rel="noopener noreferrer">
              Langfuse 기록 열기
            </a>
          </header>
          <p v-if="isSkipped(item)">{{ skipReason(item) }}</p>
          <p v-if="item.reason && item.reason !== 'SCENARIO_EVIDENCE_LIMIT'" class="warn">
            <span aria-hidden="true">✕ </span>{{ reasonText(item.reason) }}
          </p>
          <p v-if="item.scoreStatus === 'FAILED'" class="warn">점수 전송 실패</p>
          <template v-if="item.status !== 'COMPLETED' && item.detail">
            <h5>중단 전 저장한 조건 · 비교 제외</h5>
            <p v-for="(rule, index) in item.detail.expected" :key="'expected' + index">
              정답 · {{ visitName(rule.cardId) }} · {{ describeCondition(rule, cards) }}
            </p>
            <p v-for="(rule, index) in item.detail.extracted" :key="'extracted' + index">
              추출 · {{ visitName(rule.cardId) }} · {{ describeCondition(rule, cards) }}
            </p>
          </template>
          <p v-if="!isRunning(item) && !isSkipped(item)" class="muted">
            <template v-if="item.model && item.model !== runs[i].model">{{ item.model }}, </template>
            {{ amount(item.cost, runs[i].unit) }}, {{ duration(item.latencyMs) }}
          </p>
          <dl v-if="scores[i]" class="scores">
            <div><dt>해석 F1</dt><dd>{{ scores[i].f1 }}</dd></div>
            <div><dt>전달된 조건 충족률</dt><dd>{{ scores[i].fulfillment }}</dd></div>
            <div><dt>정답 기준 일정 반영률</dt><dd>{{ scores[i].preference }}</dd></div>
            <div><dt>실현 가능한 조건 기준 반영률</dt><dd>{{ scores[i].achievable }}</dd></div>
          </dl>
          <p v-if="item.detail?.reconstructed" class="hint">
            식사 시간을 방문 시간대로 합쳐 다시 채점했습니다.
            <template v-if="item.detail.originalMetrics?.interpretation_f1 != null">
              실행 당시 해석 F1은 {{ ratio(item.detail.originalMetrics.interpretation_f1) }}입니다.
            </template>
            반영률과 제외 사유는 저장된 일정으로 재산출했습니다.
          </p>
          <details v-if="item.traceId || item.promptHash || item.inputHash">
            <summary>호출 ID와 해시</summary>
            <dl class="hashes">
              <template v-if="item.traceId"><dt>추적 ID</dt><dd>{{ item.traceId }}</dd></template>
              <template v-if="item.interpretationTraceId && item.interpretationTraceId !== item.traceId">
                <dt>해석 ID</dt><dd>{{ item.interpretationTraceId }}</dd>
              </template>
              <template v-if="item.promptHash"><dt>프롬프트</dt><dd>{{ item.promptHash }}</dd></template>
              <template v-if="item.inputHash"><dt>입력</dt><dd>{{ item.inputHash }}</dd></template>
              <template v-if="item.answerHash"><dt>정답</dt><dd>{{ item.answerHash }}</dd></template>
              <template v-if="item.scheduleHash"><dt>일정</dt><dd>{{ item.scheduleHash }}</dd></template>
            </dl>
          </details>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.detail { display: grid; gap: 18px; min-width: 0; font-size: 13px; }
.block { display: grid; gap: 6px; min-width: 0; }
h4 { margin: 0; font-size: 15px; }
h5 { margin: 6px 0 0; font-size: 13px; }
.hint { color: var(--muted); font-size: 12px; word-break: keep-all; }
.muted { color: var(--muted); }
.warn, .wrong { color: var(--error); }
.warn { font-weight: 700; }
.swatch {
  display: inline-block; width: 9px; height: 9px; margin-right: 6px;
  border: 2px solid currentColor; border-radius: 50%;
}
.base { color: var(--lane-base, #6b5a55); }
.candidate { color: var(--lane-candidate, #1d5c86); }
.candidate .swatch { background: currentColor; }

.table-wrap { overflow-x: auto; }
.conditions, .exclusions { width: 100%; border-collapse: collapse; text-align: left; }
th, td { padding: 7px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
thead th { border-bottom: 2px solid var(--basalt); font-weight: 800; }
thead th:first-child { color: var(--muted); }
.conditions thead th:not(:first-child) { width: 32%; }
.card-row th { padding-top: 12px; background: var(--memo, #fff8e8); border-bottom-color: transparent; color: var(--basalt); }
.card-row .memo { font-size: 15px; font-weight: 650; overflow-wrap: anywhere; }
.card-row small { margin-left: 8px; color: var(--muted); font-weight: 500; }
.conditions tbody th[scope='row'] { min-width: 160px; font-weight: 500; }
.label { display: block; font-weight: 700; }
tbody th small { color: var(--muted); font-size: 12px; }
.change { margin-left: 6px; font-size: 12px; }
.change.fixed { color: var(--fixed, #2f7a4a); }
.change.regressed { color: var(--error); }
.change.schedule { color: var(--lane-candidate, #1d5c86); }
.conditions td { min-width: 130px; color: var(--basalt); }
.conditions td.wrong b { color: var(--error); }
.sat, .varies { display: block; color: var(--muted); font-size: 12px; }
.varies { color: var(--basalt); font-weight: 700; }

.quiet summary { width: fit-content; font-weight: 700; cursor: pointer; }
.quiet p { margin-top: 4px; overflow-wrap: anywhere; }
.quiet small { color: var(--muted); }

.schedule { display: grid; gap: 0; border-top: 2px solid var(--basalt); }
.schedule-head, .cells { display: grid; grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); gap: 12px; }
.schedule-head { padding: 6px 0; border-bottom: 1px solid var(--line); font-weight: 800; }
.schedule-head small { display: block; color: var(--basalt); font-size: 12px; font-weight: 500; }
.day { padding: 6px 0 8px; border-bottom: 1px solid var(--line); }
.date { margin-bottom: 4px; color: var(--muted); font-size: 12px; font-weight: 800; font-variant-numeric: tabular-nums; }
.cells ol { display: grid; align-content: start; gap: 3px; margin: 0; padding: 0; list-style: none; color: var(--basalt); }
.cells li { display: flex; flex-wrap: wrap; gap: 0 8px; padding: 2px 6px; border-radius: 6px; }
.cells li.changed { background: var(--memo, #fff8e8); font-weight: 700; }
.cells time { color: var(--muted); font-variant-numeric: tabular-nums; }
.none { color: var(--muted); }
.flag { color: #c98a00; }

.exclusions { table-layout: fixed; min-width: 400px; word-break: keep-all; overflow-wrap: anywhere; }
.exclusions thead th:first-child { width: 22%; }
.exclusions td { font-variant-numeric: tabular-nums; }

.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 14px; }
.columns article { display: grid; align-content: start; gap: 4px; padding: 10px 12px; border-top: 3px solid currentColor; background: rgb(248 236 227 / 45%); border-radius: 0 0 10px 10px; }
.columns article > :not(header) { color: var(--basalt); }
.columns article > .warn { color: var(--error); }
.columns header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 8px; }
.columns a { color: var(--basalt); font-weight: 700; text-underline-offset: 3px; }
.scores { display: grid; gap: 2px; margin: 4px 0 0; }
.scores div { display: flex; justify-content: space-between; gap: 10px; }
.scores dt { color: var(--muted); }
.scores dd { margin: 0; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
details summary { width: fit-content; color: var(--muted); font-weight: 700; cursor: pointer; }
.hashes { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 10px; margin: 4px 0 0; font-size: 12px; }
.hashes dt { font-weight: 700; }
.hashes dd { margin: 0; font-family: ui-monospace, Consolas, monospace; overflow-wrap: anywhere; }

@media (max-width: 560px) {
  .schedule-head { display: none; }
  .cells { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .cells ol::before { content: attr(data-lane); font-size: 12px; font-weight: 800; }
}
</style>
