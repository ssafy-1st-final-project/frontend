<script setup>
// 합성 DEV 목록에서 실행 범위와 예상 비용을 확인한 뒤 한 번만 제출합니다.
import { computed, ref, watch } from 'vue'
import { METHODS, amount, estimate } from '../../utils/benchmark'

const props = defineProps({
  catalog: { type: Object, required: true },
  busy: { type: Boolean, required: true },
  submitting: { type: Boolean, required: true },
})
const emit = defineEmits(['start'])
const mode = ref('FIXED')
const scenarioIds = ref(props.catalog.scenarios.slice(0, 1).map(item => item.id))
const methods = ref([...props.catalog.methods])
const confirmed = ref(false)
const count = computed(() => methods.value.length * scenarioIds.value.length)
const estimatedCost = computed(() => estimate(props.catalog, mode.value, scenarioIds.value.length, methods.value))
const paid = computed(() => estimatedCost.value > 0)
const blocked = computed(() => {
  if (!count.value) return '시나리오와 방식을 하나 이상 선택하세요.'
  if (!Number.isFinite(estimatedCost.value)) return '예상 비용을 확인할 수 없어요. 새로고침해 주세요.'
  if (!paid.value) return ''
  if (!props.catalog.liveEnabled) return '유료 호출이 꺼져 있거나 제공자 키가 없어요.'
  if (estimatedCost.value > props.catalog.remaining) return '예상 비용이 남은 예산을 초과해요.'
  return ''
})
const canSubmit = computed(() => !props.busy && !blocked.value && (!paid.value || confirmed.value))

function toggleScenarios() {
  scenarioIds.value = scenarioIds.value.length === props.catalog.scenarios.length
    ? [] : props.catalog.scenarios.map(item => item.id)
}

// 접수 시점에 동의한 비용과 제공자를 서버가 다시 검사합니다.
function submit() {
  if (!canSubmit.value) return
  emit('start', {
    mode: mode.value,
    methods: [...methods.value],
    provider: props.catalog.provider,
    estimatedCost: estimatedCost.value,
    scenarioIds: [...scenarioIds.value],
  })
  confirmed.value = false
}

watch([scenarioIds, methods, mode, () => props.catalog], () => { confirmed.value = false })
</script>

<template>
  <form @submit.prevent="submit">
    <h2>새 실행</h2>
    <fieldset :disabled="busy">
      <legend>응답 방식</legend>
      <div class="modes">
        <label><input v-model="mode" type="radio" value="FIXED">고정 응답</label>
        <label><input v-model="mode" type="radio" value="LIVE">실모델</label>
      </div>
      <div class="line">
        <strong>DEV 시나리오 {{ scenarioIds.length }}/{{ catalog.scenarios.length }}</strong>
        <button type="button" @click="toggleScenarios">
          {{ scenarioIds.length === catalog.scenarios.length ? '전체 해제' : '전체 선택' }}
        </button>
      </div>
      <div class="scenarios" role="group" aria-label="DEV 시나리오">
        <label v-for="item in catalog.scenarios" :key="item.id">
          <input v-model="scenarioIds" type="checkbox" :value="item.id">
          <span>{{ item.id }}</span> {{ item.title }}
        </label>
      </div>
      <div class="line">
        <strong>비교 방식 {{ methods.length }}/{{ catalog.methods.length }}</strong>
        <button type="button" @click="methods = methods.length === catalog.methods.length ? [] : [...catalog.methods]">
          {{ methods.length === catalog.methods.length ? '방식 전체 해제' : '방식 전체 선택' }}
        </button>
      </div>
      <div class="methods" role="group" aria-label="비교 방식">
        <label v-for="method in catalog.methods" :key="method">
          <input v-model="methods" type="checkbox" :value="method">
          <span>{{ method }}</span> {{ METHODS[method] }}
        </label>
      </div>
    </fieldset>
    <div class="budget">
      <strong>{{ catalog.provider }} · {{ catalog.model }}</strong>
      <p>남은 예산 {{ amount(catalog.remaining, catalog.unit) }}</p>
      <p>예상 비용 <b>{{ amount(estimatedCost, catalog.unit) }}</b></p>
      <p v-if="blocked" class="form-error" role="status">{{ blocked }}</p>
      <label v-else-if="paid">
        <input v-model="confirmed" type="checkbox" :disabled="busy">
        실제 사용량에 따른 비용 발생에 동의합니다.
      </label>
      <p v-else class="help">외부 모델 호출 없이 실행합니다.</p>
    </div>
    <button type="submit" class="button primary" :disabled="!canSubmit">
      {{ submitting ? '접수 중…' : `${count}개 조합 실행` }}
    </button>
  </form>
</template>

<style scoped>
form { display: grid; gap: 14px; min-width: 0; }
h2 { font-size: 19px; }
fieldset { display: grid; min-width: 0; margin: 0; padding: 0; border: none; }
legend { padding: 0 0 6px; font-weight: 700; }
label { display: flex; gap: 6px; align-items: center; font-size: 13px; padding: 5px 0; cursor: pointer; }
input { margin: 0; flex: none; accent-color: var(--basalt); width: 16px; height: 16px; }
.modes, .methods { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0 6px; }
.modes label { justify-content: center; min-height: 36px; border: 1px solid var(--line); border-radius: 8px; }
.modes label:has(:checked) { border-color: var(--basalt); background: var(--sky); font-weight: 700; }
span { flex: none; font-weight: 700; }
.line { display: flex; justify-content: space-between; align-items: center; margin: 12px 0 6px; }
.line button { border: 0; background: none; font-size: 13px; text-decoration: underline; text-underline-offset: 3px; }
.scenarios { max-height: clamp(110px, 17vh, 230px); overflow: auto; border-block: 1px solid var(--line); }
.scenarios label { padding: 7px 3px; overflow-wrap: anywhere; }
.scenarios label:has(:checked) { background: var(--sky); }
.budget { display: grid; gap: 3px; padding-top: 12px; border-top: 1px solid var(--line); font-size: 13px; }
.budget p { font-variant-numeric: tabular-nums; }
</style>
