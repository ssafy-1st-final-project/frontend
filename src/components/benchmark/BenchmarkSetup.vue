<script setup>
// 버전 한 개와 같은 횟수로 반복할 개발용 예시를 선택합니다.
import { computed, ref, watch } from 'vue'
import { amount, estimate } from '../../utils/benchmark'

const props = defineProps({
  catalog: { type: Object, required: true },
  busy: { type: Boolean, required: true },
  submitting: { type: Boolean, required: true },
})
const emit = defineEmits(['start'])
const mode = ref('FIXED')
const scenarioIds = ref(props.catalog.scenarios.slice(0, 1).map(item => item.id))
const promptVersion = ref(null)
const repeats = ref(1)
const confirmed = ref(false)

const live = computed(() => mode.value === 'LIVE')
const versions = computed(() => {
  const { productionVersion, candidateVersion } = props.catalog
  if (productionVersion && productionVersion === candidateVersion) {
    return [{ id: productionVersion, name: '운영 · 후보' }]
  }
  return [{ id: productionVersion, name: '운영' }, { id: candidateVersion, name: '후보' }]
    .filter(item => item.id)
})
const count = computed(() => scenarioIds.value.length * repeats.value)
const estimatedCost = computed(() => estimate(props.catalog, mode.value, scenarioIds.value.length, repeats.value))
const blocked = computed(() => {
  if (!scenarioIds.value.length) return '예시를 하나 이상 선택하세요.'
  if (!live.value) return ''
  if (!versions.value.length) return 'Langfuse에서 운영·후보 버전을 확인할 수 없어요.'
  if (!props.catalog.liveEnabled) return '유료 호출이 꺼져 있거나 제공자 키가 없어요.'
  if (!Number.isFinite(estimatedCost.value) || !Number.isFinite(props.catalog.remaining)) {
    return '비용을 확인할 수 없어요. 새로고침해 주세요.'
  }
  if (estimatedCost.value > props.catalog.remaining) return '예상 비용이 남은 예산을 초과해요.'
  if (!promptVersion.value) return '실행할 버전을 하나 선택하세요.'
  return ''
})
const canSubmit = computed(() => !props.busy && !blocked.value && (!live.value || confirmed.value))

function toggleScenarios() {
  scenarioIds.value = scenarioIds.value.length === props.catalog.scenarios.length
    ? [] : props.catalog.scenarios.map(item => item.id)
}

// 고정 응답에 실제 Langfuse 버전을 붙이지 않습니다.
function submit() {
  if (!canSubmit.value) return
  emit('start', {
    mode: mode.value,
    ...(live.value && { promptVersion: promptVersion.value }),
    repeats: repeats.value,
    provider: props.catalog.provider,
    estimatedCost: estimatedCost.value,
    scenarioIds: [...scenarioIds.value],
  })
  confirmed.value = false
}

watch([scenarioIds, repeats, mode, promptVersion, () => props.catalog], () => { confirmed.value = false })
watch(versions, () => {
  if (!versions.value.some(item => item.id === promptVersion.value)) promptVersion.value = null
})
</script>

<template>
  <form @submit.prevent="submit">
    <h2>새 평가</h2>
    <fieldset :disabled="busy">
      <legend class="visually-hidden">응답 방식</legend>
      <div class="modes">
        <label><input v-model="mode" type="radio" value="FIXED">고정 응답</label>
        <label><input v-model="mode" type="radio" value="LIVE">실모델</label>
      </div>
      <label v-if="live" class="line">
        프롬프트
        <select v-model="promptVersion" :disabled="!versions.length">
          <option :value="null">{{ versions.length ? '버전 선택' : '버전 없음' }}</option>
          <option v-for="item in versions" :key="item.id" :value="item.id">{{ item.name }} v{{ item.id }}</option>
        </select>
      </label>
      <p v-if="live" class="help">{{ catalog.promptName }}</p>
      <div class="line">
        <strong>개발용 예시 {{ scenarioIds.length }}/{{ catalog.scenarios.length }}</strong>
        <button type="button" @click="toggleScenarios">
          {{ scenarioIds.length === catalog.scenarios.length ? '전체 해제' : '전체 선택' }}
        </button>
      </div>
      <div class="scenarios" role="group" aria-label="개발용 예시">
        <label v-for="item in catalog.scenarios" :key="item.id">
          <input v-model="scenarioIds" type="checkbox" :value="item.id">
          <span>{{ item.id }}</span> {{ item.title }}
        </label>
      </div>
      <label class="line">
        예시별 반복
        <select v-model="repeats">
          <option v-for="n in 10" :key="n" :value="n">{{ n }}회</option>
        </select>
      </label>
    </fieldset>
    <div class="budget">
      <template v-if="live">
        <strong>{{ catalog.provider }} · {{ catalog.model }}</strong>
        <p>남은 예산 {{ amount(catalog.remaining, catalog.unit) }}</p>
        <p>예상 비용 <b>{{ amount(estimatedCost, catalog.unit) }}</b></p>
      </template>
      <p v-if="blocked" role="status">{{ blocked }}</p>
      <label v-else-if="live">
        <input v-model="confirmed" type="checkbox" :disabled="busy">
        두 사람이 정답을 검토했으며 실제 사용량에 따른 비용 발생에 동의합니다.
      </label>
      <p v-else>모델 호출 없이 무료로 점검합니다. 성능 비교에는 포함되지 않습니다.</p>
    </div>
    <button type="submit" class="button primary" :disabled="!canSubmit">
      {{ submitting ? '접수 중…' : `${count}건 ${live ? '유료 평가' : '무료 점검'} 실행` }}
    </button>
  </form>
</template>

<style scoped>
form { display: grid; gap: 14px; min-width: 0; }
h2 { font-size: 19px; }
fieldset { display: grid; min-width: 0; margin: 0; padding: 0; border: none; }
label { display: flex; gap: 8px; align-items: center; font-size: 13px; padding: 5px 0; cursor: pointer; }
input { margin: 0; flex: none; accent-color: var(--basalt); width: 16px; height: 16px; }
select {
  border: 1px solid var(--line); border-radius: 8px; min-width: 104px; padding: 5px 8px;
  color: inherit; font: inherit; background: var(--paper);
}
.modes { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0 6px; }
.modes label { justify-content: center; min-height: 36px; border: 1px solid var(--line); border-radius: 8px; }
.modes label:has(:checked) { border-color: var(--basalt); background: var(--sky); font-weight: 700; }
span { flex: none; font-weight: 700; }
.line { display: flex; justify-content: space-between; align-items: center; margin: 12px 0 6px; padding: 0; font-weight: 700; }
.line button { border: 0; background: none; font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }
.scenarios { max-height: clamp(110px, 17vh, 230px); overflow: auto; border-block: 1px solid var(--line); }
.scenarios label { padding: 7px 3px; overflow-wrap: anywhere; }
.scenarios label:has(:checked) { background: var(--sky); }
.budget { display: grid; gap: 3px; padding-top: 12px; border-top: 1px solid var(--line); font-size: 13px; }
.budget p { font-variant-numeric: tabular-nums; }
</style>
