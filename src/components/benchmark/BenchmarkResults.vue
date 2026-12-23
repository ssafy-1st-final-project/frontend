<script setup>
// 비교 가능 여부와 핵심 수치를 먼저 보여 주고 달라진 조건, 전체 지표, 실행 정보, 예시별 결과 순으로 이어 갑니다.
// 같은 기준으로 채점한 완료 쌍만 집계하고, 저장 자료로 다시 채점한 경우 원본과 구분합니다.
import { computed, useTemplateRef } from 'vue'
import { formatDifference, fraction, progress, ratio, version } from '../../utils/benchmark'
import { compareRuns, summarize } from '../../utils/benchmarkComparison'
import { collectChanges } from '../../utils/benchmarkConditions'
import RunSummary from './RunSummary.vue'
import ConditionChanges from './ConditionChanges.vue'
import MetricTable from './MetricTable.vue'
import BenchmarkCases from './BenchmarkCases.vue'

const props = defineProps({
  run: { type: Object, required: true },
  comparison: { type: Object, default: null },
  // 예시 ID별 제목입니다. 카탈로그를 불러오지 못하면 비어 있습니다.
  titles: { type: Object, default: () => ({}) },
})
const cases = useTemplateRef('cases')
const runs = computed(() => [props.run, props.comparison].filter(Boolean))
const result = computed(() => props.comparison ? compareRuns(props.run, props.comparison) : null)
const comparable = computed(() => Boolean(result.value?.pairs.length))
const waiting = computed(() => Boolean(result.value?.reasons.includes('실행 중')))
const pairs = computed(() => {
  if (result.value) return result.value.pairs
  if (!props.run.promptSource) return []
  return props.run.items.filter(item => item.status === 'COMPLETED').map(item => [item])
})
const exclusions = computed(() => {
  if (!result.value?.rows.length) return []
  const { commonCount, pairs } = result.value
  const baseOnly = props.run.items.length - commonCount
  const candidateOnly = props.comparison.items.length - commonCount
  const incomplete = commonCount - pairs.length
  return [
    baseOnly && `기준에만 ${baseOnly}회`,
    candidateOnly && `후보에만 ${candidateOnly}회`,
    incomplete && `공통 회차 중 미완료 ${incomplete}쌍`,
  ].filter(Boolean)
})
const reviewed = computed(() => pairs.value.some(pair => pair.some(item => item.detail?.reconstructed)))
const detailPairs = computed(() => comparable.value
  ? pairs.value.filter(pair => pair.every(item => item.detail)) : [])
const changes = computed(() => comparable.value ? collectChanges(runs.value, detailPairs.value) : [])
const visits = computed(() => {
  const hashed = pairs.value.filter(pair => pair.length === 2 && pair.every(item => item.scheduleHash))
  return { compared: hashed.length, differ: hashed.filter(([a, b]) => a.scheduleHash !== b.scheduleHash).length }
})

// 첫 화면에서 두 실행의 차이를 바로 읽도록 핵심 수치 네 개만 고릅니다.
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

// 같은 버전의 관측값은 프롬프트 변경 효과와 구분합니다.
const comparisonLabel = computed(() => {
  const { run, comparison } = props
  if (run.promptVersion !== comparison.promptVersion) return '비교한 회차의 모델·설정·입력·정답·채점 기준이 같습니다.'
  if (run.model === comparison.model) return `같은 프롬프트 ${version(run)} · ${run.model} 재실행 결과`
  return `같은 프롬프트 ${version(run)} · 기준 ${run.model} → 후보 ${comparison.model}`
})
</script>

<template>
  <div class="results">
    <p v-if="reviewed" class="review-note">
      저장된 결과를 다시 채점했습니다. 식사 시간은 방문 시간대로 합쳤습니다. CSV와 Langfuse에는 실행 당시 점수가 남아 있습니다.
    </p>
    <div v-if="result" class="verdict" role="status"
         :class="{ ok: comparable, blocked: !comparable, observed: comparable && result.differences.length }">
      <template v-if="comparable">
        <div class="verdict-head">
          <p class="verdict-title">
            <span aria-hidden="true">✓ </span>비교 가능 {{ pairs.length }}/{{ result.commonCount }}쌍
            <small>{{ comparisonLabel }}</small>
          </p>
          <button class="jump" type="button" @click="cases.focusCases()">예시별 결과 보기 ↓</button>
        </div>
        <p v-if="result.differences.length" class="differences">
          <b>{{ result.differences.join('·') }}도 다릅니다.</b>
          결과 차이를 모델 변경만으로 설명하기 어렵습니다.
        </p>
        <p v-if="exclusions.length" class="excluded">집계 제외 · {{ exclusions.join(' · ') }}</p>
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
        <p v-if="!waiting" class="next">아래에서 각 회차의 상세를 열 수 있습니다. 집계하려면 같은 예시의 같은 회차를 완료한 실제 모델 실행 두 건을 고르세요.</p>
      </template>
    </div>

    <template v-if="comparable">
      <ConditionChanges :runs="runs" :changes="changes" :checked="detailPairs.length" :visits="visits"
                        :titles="titles" @open-case="cases.openCase($event)" />
      <MetricTable :runs="runs" :pairs="pairs" />
    </template>

    <section class="run-info" aria-label="실행 정보와 CSV">
      <div class="summaries">
        <RunSummary v-for="(source, i) in runs" :key="source.runId" :run="source" :role-name="i ? '후보' : '기준'" />
      </div>
    </section>

    <MetricTable v-if="!comparable && pairs.length" :runs="runs" :pairs="pairs" />

    <BenchmarkCases ref="cases" :key="comparable ? 'paired' : 'individual'"
                    :runs="runs" :aligned-rows="result?.rows" :comparable="comparable" :titles="titles" />
  </div>
</template>

<style scoped>
.results { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; font-size: 13px; }
.review-note { color: var(--muted); }
.verdict { container-type: inline-size; display: grid; gap: 6px; padding: 12px 16px; border-radius: 12px; border: 1px solid; }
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
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px 18px;
  margin: 2px 0 0; padding-top: 8px; border-top: 1px solid rgb(47 122 74 / 20%);
}
@container (max-width: 1050px) {
  .figures { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (max-width: 510px) {
  .figures { grid-template-columns: minmax(0, 1fr); }
}
.figures div { display: grid; align-content: start; gap: 1px; min-width: 0; }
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

.verdict-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 12px; }
.jump { padding: 3px 0; border: 0; background: none; font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.verdict.observed { background: var(--memo, #fff8e8); border-color: var(--line); }
.verdict.observed .verdict-title { color: var(--basalt); }
.differences { line-height: 1.6; }
</style>
