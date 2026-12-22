<script setup>
// 실행 당시의 버전·비용과 진행 상태를 보여주고 저장한 파일을 연결합니다.
import { computed } from 'vue'
import { csvUrl } from '../../api/benchmarks'
import { MODES, STATUS, amount, progress, ratio, reasonText, version } from '../../utils/benchmark'

const props = defineProps({
  run: { type: Object, required: true },
  roleName: { type: String, required: true },
})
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
  <article>
    <header>
      <h3>{{ roleName }} {{ version(run) }}</h3>
      <a class="account-link" :href="csvUrl(run.runId)" download :aria-label="roleName + ' CSV 다운로드'">CSV 다운로드</a>
    </header>
    <p>{{ MODES[run.mode] }} · {{ STATUS[run.status] }} · {{ run.provider }} {{ run.model }}</p>
    <p v-if="run.requestedVersion && !run.promptVersion">요청 버전 v{{ run.requestedVersion }} · 사용 전 중단</p>
    <div role="status">
      <progress :value="counts.executed" :max="run.items.length" aria-label="실행을 시작한 예시"></progress>
      <div class="counts">
        <b>{{ counts.executed }}/{{ run.items.length }} 실행</b>
        <span>완료 {{ counts.COMPLETED }}</span>
        <span v-if="counts.RUNNING">진행 중 {{ counts.RUNNING }}</span>
        <span v-if="counts.PENDING">대기 {{ counts.PENDING }}</span>
        <span :class="{ 'form-error': counts.FAILED }">실패 {{ counts.FAILED }}</span>
        <span v-if="counts.UNCERTAIN" class="form-error">과금 미확인 {{ counts.UNCERTAIN }}</span>
        <span v-if="counts.STOPPED">중단 {{ counts.STOPPED }}</span>
        <span>미실행 {{ counts.skipped }}</span>
      </div>
    </div>
    <p v-if="run.reason" class="form-error">{{ reasonText(run.reason) }}</p>
    <p v-if="counts.UNCERTAIN" class="form-error">사용량이 확인되지 않아 예약액을 유지합니다. 과금 내역을 확인하세요.</p>
    <p v-if="transferFailures" class="form-error">점수 전송 실패 {{ transferFailures }}건 · 저장된 결과와 CSV를 확인하세요.</p>
    <p v-if="run.mode !== 'LIVE'">{{ MODES[run.mode] }} 결과는 실모델 성능 집계에서 제외됩니다.</p>
    <p>장부 합계 {{ amount(run.cost, run.unit) }} · 예상 {{ amount(run.estimatedCost, run.unit) }}</p>
    <p v-if="run.promptSource && judged.length">
      전체 실행 가능률 {{ ratio(feasible / judged.length) }} ({{ feasible }}/{{ judged.length }})
      · 조건 충돌 {{ conflicts }}건
    </p>
    <details>
      <summary>실행 ID와 설정</summary>
      <dl>
        <template v-for="(value, key) in metadata" :key="key">
          <dt v-if="value">{{ key }}</dt><dd v-if="value">{{ value }}</dd>
        </template>
      </dl>
    </details>
  </article>
</template>

<style scoped>
article { display: grid; align-content: start; gap: 4px; font-size: 13px; }
header, .counts { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px; }
header { justify-content: space-between; }
h3 { margin: 0; font-size: 17px; }
progress { display: block; width: 100%; height: 8px; margin-block: 1px 5px; accent-color: var(--basalt); }
summary { cursor: pointer; color: var(--muted); width: fit-content; }
dl { margin: 4px 0; display: grid; grid-template-columns: auto 1fr; gap: 2px 12px; }
dt { font-weight: 700; }
dd { margin: 0; }
</style>
