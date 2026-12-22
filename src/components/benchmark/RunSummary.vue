<script setup>
// 실행 당시의 버전·비용과 진행 상태를 짧게 보여주고 저장한 CSV와 실행 ID·해시를 연결합니다.
import { computed } from 'vue'
import { csvUrl } from '../../api/benchmarks'
import {
  MODES, STATUS, amount, progress, ratio, reasonText, runScope, runShortId, runTime, version,
} from '../../utils/benchmark'

const props = defineProps({
  run: { type: Object, required: true },
  roleName: { type: String, required: true },
})
const lane = computed(() => props.roleName === '후보' ? 'candidate' : 'base')
const identity = computed(() => [
  [props.run.provider, props.run.model].filter(Boolean).join(' '),
  runScope(props.run), runTime(props.run), `실행 ${runShortId(props.run)}`,
].filter(Boolean).join(' · '))
const counts = computed(() => progress(props.run.items))
const transferFailures = computed(() => props.run.items.filter(item => item.scoreStatus === 'FAILED').length)
const judged = computed(() => props.run.items.filter(item => Number.isFinite(item.metrics?.feasible)))
const feasible = computed(() => judged.value.filter(item => item.metrics.feasible === 1).length)
const conflicts = computed(() => props.run.items.filter(item => item.reason === 'CONFLICT').length)
const metadata = computed(() => ({
  '실행 ID': props.run.legacyId || props.run.runId,
  '재생 원본': props.run.replayOf,
  '프롬프트': props.run.promptName,
  '출처': props.run.promptSource,
  '프롬프트 해시': props.run.promptHash,
  '코드 버전': props.run.gitCommit,
  '호출 설정': props.run.settingsHash,
  '검증기': props.run.validatorHash,
  '솔버 설정': props.run.solverHash,
  '채점 코드': props.run.scorerHash,
  '채점 기준': props.run.standardsHash,
  '평가 코드': props.run.methodHash,
}))
</script>

<template>
  <article class="run" :class="lane">
    <header>
      <p class="role"><span class="swatch" aria-hidden="true"></span>{{ roleName }}</p>
      <h3>{{ version(run) }}</h3>
      <span class="tag" :class="{ free: run.mode !== 'LIVE' }">{{ MODES[run.mode] ?? run.mode }}</span>
      <span class="tag">{{ STATUS[run.status] ?? run.status }}</span>
      <a class="csv" :href="csvUrl(run.runId)" download :aria-label="`${roleName} ${version(run)} CSV 내려받기`">CSV 내려받기</a>
    </header>
    <p class="identity">{{ identity }}</p>
    <p v-if="run.requestedVersion && !run.promptVersion" class="warn">
      요청한 v{{ run.requestedVersion }}을 확인하지 못해 모델 호출 전에 멈췄습니다.
    </p>

    <div class="progress" role="status">
      <progress :value="counts.executed" :max="run.items.length" aria-label="실행을 시작한 예시"></progress>
      <p class="counts">
        <b>{{ counts.executed }}/{{ run.items.length }} 실행</b>
        <span>완료 {{ counts.COMPLETED }}</span>
        <span v-if="counts.RUNNING">진행 중 {{ counts.RUNNING }}</span>
        <span v-if="counts.PENDING">대기 {{ counts.PENDING }}</span>
        <span :class="{ bad: counts.FAILED }">실패 {{ counts.FAILED }}</span>
        <span v-if="counts.UNCERTAIN" class="bad">과금 미확인 {{ counts.UNCERTAIN }}</span>
        <span v-if="counts.STOPPED">중단 {{ counts.STOPPED }}</span>
        <span>미실행 {{ counts.skipped }}</span>
      </p>
    </div>

    <p v-if="run.reason" class="warn"><span aria-hidden="true">✕ </span>{{ reasonText(run.reason) }}</p>
    <p v-if="counts.UNCERTAIN" class="warn">사용량이 확인되지 않아 예약액을 유지합니다. 과금 내역을 확인하세요.</p>
    <p v-if="transferFailures" class="warn">
      Langfuse 점수 전송 실패 {{ transferFailures }}건. 결과와 CSV는 저장돼 있습니다.
    </p>
    <p v-if="run.mode !== 'LIVE'" class="note">{{ MODES[run.mode] ?? run.mode }} 결과라 버전 성능 비교에서 제외됩니다.</p>

    <dl class="facts">
      <div>
        <dt>실제 사용 비용</dt>
        <dd>{{ amount(run.cost, run.unit) }} <small>예상 {{ amount(run.estimatedCost, run.unit) }}</small></dd>
      </div>
      <div v-if="run.promptSource && judged.length">
        <dt>일정 실행 가능률</dt>
        <dd>{{ ratio(feasible / judged.length) }} ({{ feasible }}/{{ judged.length }}) <small>조건 충돌 {{ conflicts }}건</small></dd>
      </div>
    </dl>

    <details>
      <summary>실행 ID와 설정 해시</summary>
      <dl class="meta">
        <template v-for="(value, key) in metadata" :key="key">
          <dt v-if="value">{{ key }}</dt><dd v-if="value">{{ value }}</dd>
        </template>
      </dl>
    </details>
  </article>
</template>

<style scoped>
.run {
  --lane: var(--lane-base, #6b5a55);
  display: grid; align-content: start; gap: 6px; min-width: 0; padding: 12px 14px 10px;
  border: 1px solid var(--line); border-top: 4px solid var(--lane); border-radius: 12px; background: var(--paper);
  font-size: 13px;
}
.run.candidate { --lane: var(--lane-candidate, #1d5c86); }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.role { display: inline-flex; align-items: center; gap: 6px; color: var(--lane); font-weight: 800; }
.swatch { width: 10px; height: 10px; border: 2px solid var(--lane); border-radius: 50%; }
.candidate .swatch { background: var(--lane); }
h3 { margin: 0 4px 0 0; font-size: 18px; letter-spacing: -0.02em; }
.tag { padding: 0 8px; border: 1px solid var(--line); border-radius: 999px; font-size: 12px; font-weight: 700; }
.tag.free { border-style: dashed; color: var(--muted); }
.csv { margin-left: auto; color: inherit; font-weight: 700; text-underline-offset: 3px; }
.identity { color: var(--muted); font-size: 12px; overflow-wrap: anywhere; }
progress { display: block; width: 100%; height: 6px; margin: 2px 0 4px; accent-color: var(--lane); }
.counts { display: flex; flex-wrap: wrap; gap: 2px 10px; font-variant-numeric: tabular-nums; }
.bad, .warn { color: var(--error); font-weight: 700; }
.note { color: var(--muted); }
.facts { display: grid; gap: 2px; margin: 0; padding-top: 6px; border-top: 1px solid var(--line); }
.facts div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; }
.facts dt { color: var(--muted); }
.facts dd { margin: 0; font-variant-numeric: tabular-nums; }
.facts small { color: var(--muted); font-size: 12px; }
summary { width: fit-content; color: var(--muted); font-weight: 700; cursor: pointer; }
.meta { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 12px; margin: 6px 0 0; font-size: 12px; }
.meta dt { font-weight: 700; }
.meta dd { margin: 0; font-family: ui-monospace, Consolas, monospace; overflow-wrap: anywhere; }
</style>
