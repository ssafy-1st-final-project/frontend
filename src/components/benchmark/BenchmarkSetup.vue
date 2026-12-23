<script setup>
// 버전 한 개와 같은 횟수로 반복할 개발용 예시를 고르고, 실제 모델은 비용 확인과 동의 뒤에만 실행을 요청합니다.
import { computed, ref, watch } from 'vue'
import { amount, availableModels, estimate, modelOptions, promptVersionOptions, runSettings, version } from '../../utils/benchmark'

const props = defineProps({
  catalog: { type: Object, required: true },
  busy: { type: Boolean, required: true },
  submitting: { type: Boolean, required: true },
  active: { type: Array, default: () => [] },
  // 2단계에서 고른 기준 실행입니다. 같은 예시·반복으로 맞출 때만 읽습니다.
  reference: { type: Object, default: null },
  // 실행 패널이 열려 있는지입니다. 열 때와 열린 채 기준이 바뀔 때 기준의 예시·반복을 불러옵니다.
  open: { type: Boolean, default: false },
})
const emit = defineEmits(['start'])
const mode = ref('FIXED')
const scenarioIds = ref(props.catalog.scenarios.slice(0, 1).map(item => item.id))
const promptVersion = ref(null)
const model = ref(props.catalog.model)
const repeats = ref(1)
const confirmed = ref(false)

const live = computed(() => mode.value === 'LIVE')
const versions = computed(() => promptVersionOptions(props.catalog))
const models = computed(() => modelOptions(props.catalog))
const available = computed(() => availableModels(props.catalog, props.active))
const waiting = computed(() => props.active.length > 0 && !available.value.length)
const modelBusy = name => props.active.some(run => run.mode === 'LIVE' && run.model === name)
const count = computed(() => scenarioIds.value.length * repeats.value)
const allSelected = computed(() => scenarioIds.value.length === props.catalog.scenarios.length)
const selected = computed(() => models.value.find(option => option.model === model.value))
const estimatedCost = computed(() => estimate(
  props.catalog, mode.value, scenarioIds.value.length, repeats.value, model.value,
))
const unitCost = computed(() => selected.value?.estimatedCost)
const blocked = computed(() => {
  if (waiting.value) return '진행 중인 평가가 끝나면 새 평가를 시작할 수 있습니다.'
  if (props.active.length && !live.value) return '무료 점검은 진행 중인 평가가 끝나면 실행할 수 있습니다.'
  if (live.value && modelBusy(model.value)) return '이미 실행 중인 모델입니다. 다른 모델을 고르세요.'
  if (!scenarioIds.value.length) return '여행 예시를 하나 이상 고르세요.'
  if (!live.value) return ''
  if (!versions.value.length) return 'Langfuse에서 버전을 확인할 수 없습니다. 프롬프트 등록 상태를 확인한 뒤 새로고침하세요.'
  if (!props.catalog.liveEnabled) return '서버에서 유료 호출이 꺼져 있거나 제공자 키가 없어 실제 모델을 실행할 수 없습니다.'
  if (!selected.value?.model) return '실행할 모델을 확인하세요.'
  if (!Number.isFinite(estimatedCost.value) || !Number.isFinite(props.catalog.remaining)) {
    return '비용을 확인할 수 없습니다. 새로고침하세요.'
  }
  if (estimatedCost.value > props.catalog.remaining) return '예상 비용이 남은 예산보다 큽니다. 예시나 반복 횟수를 줄이세요.'
  if (!promptVersion.value) return '실행할 프롬프트 버전을 고르세요.'
  return ''
})
const canSubmit = computed(() => !props.busy && !blocked.value && (!live.value || confirmed.value))
const submitLabel = computed(() => {
  if (props.submitting) return '접수 중…'
  if (!live.value) return `${count.value}건 무료 점검 실행`
  return `${count.value}건 실제 모델로 실행${promptVersion.value ? ` (v${promptVersion.value})` : ''}`
})

// 기준 실행의 예시가 모두 현재 목록에 있을 때만 같은 설정으로 맞출 수 있습니다.
const referenceSettings = computed(() => {
  if (!props.reference?.items?.length) return null
  const settings = runSettings(props.reference)
  const known = new Set(props.catalog.scenarios.map(item => item.id))
  if (!settings.scenarioIds.length || !settings.scenarioIds.every(id => known.has(id))) return null
  if (settings.repeats < 1 || settings.repeats > 10) return null
  return settings
})
const matchesReference = computed(() => {
  const settings = referenceSettings.value
  if (!settings) return false
  return repeats.value === settings.repeats && scenarioIds.value.length === settings.scenarioIds.length
    && settings.scenarioIds.every(id => scenarioIds.value.includes(id))
})
const sameVersionAsReference = computed(() => live.value && promptVersion.value !== null
  && props.reference?.promptVersion === promptVersion.value)

function toggleScenarios() {
  scenarioIds.value = allSelected.value ? [] : props.catalog.scenarios.map(item => item.id)
}

// 기준 실행과 같은 예시·반복으로 바꿉니다. 실행은 사용자가 따로 누릅니다.
function applyReference() {
  const ids = new Set(referenceSettings.value.scenarioIds)
  scenarioIds.value = props.catalog.scenarios.filter(item => ids.has(item.id)).map(item => item.id)
  repeats.value = referenceSettings.value.repeats
}

// 고정 응답에는 모델 이름과 Langfuse 버전을 보내지 않습니다.
function submit() {
  if (!canSubmit.value) return
  emit('start', {
    mode: mode.value,
    ...(live.value && { promptVersion: promptVersion.value, model: model.value }),
    repeats: repeats.value,
    provider: props.catalog.provider,
    estimatedCost: estimatedCost.value,
    scenarioIds: [...scenarioIds.value],
  })
  confirmed.value = false
}

// 기준의 예시·반복을 그대로 불러오고, 불러올 수 없으면 기본값(첫 예시 1개, 1회)을 씁니다.
// 응답 방식은 바꾸지 않고, 버전과 동의는 사용자가 다시 고르게 비웁니다.
function seedFromReference() {
  if (referenceSettings.value) applyReference()
  else {
    scenarioIds.value = props.catalog.scenarios.slice(0, 1).map(item => item.id)
    repeats.value = 1
  }
  promptVersion.value = null
  model.value = props.active.length && available.value.length ? available.value[0].model : props.catalog.model
  confirmed.value = false
}

// 같은 기준의 목록 새로고침·폴링은 runId가 같아 다시 불러오지 않습니다.
watch([() => props.open, () => props.reference?.runId], ([open], [wasOpen, previousId] = []) => {
  if (open && (!wasOpen || props.reference?.runId !== previousId)) seedFromReference()
}, { immediate: true })

watch([scenarioIds, repeats, mode, promptVersion, model, blocked, () => props.catalog], () => { confirmed.value = false })
watch(waiting, (now, before) => {
  if (before && !now && modelBusy(model.value)) model.value = available.value[0].model
})
watch(models, options => {
  if (!options.some(option => option.model === model.value)) model.value = props.catalog.model
})
watch(versions, () => {
  if (!versions.value.some(item => item.id === promptVersion.value)) promptVersion.value = null
})
</script>

<template>
  <form class="setup" @submit.prevent="submit">
    <p v-if="waiting" class="lead" role="status">{{ blocked }}</p>
    <p v-else-if="active.length" class="lead">
      실제 모델을 선택하면 {{ available[0].model }}도 함께 실행할 수 있습니다. 두 모델은 GMS 예산을 공유합니다.
    </p>
    <p v-else class="lead">비교할 두 실행의 예시와 반복 횟수를 맞추세요.</p>
    <fieldset class="fields" :disabled="busy || waiting">
      <legend class="visually-hidden">실행 설정</legend>

      <fieldset class="group">
        <legend>응답 방식</legend>
        <div class="modes">
          <label class="mode">
            <input v-model="mode" type="radio" name="benchmark-mode" value="FIXED" :disabled="!!active.length">
            <span>
              <b>무료 점검</b>
              <small>미리 준비한 고정 응답으로 화면과 채점 흐름만 확인합니다. 버전 비교에는 쓰지 않습니다.</small>
            </span>
          </label>
          <label class="mode">
            <input v-model="mode" type="radio" name="benchmark-mode" value="LIVE">
            <span>
              <b>실제 모델</b>
              <small>선택한 모델을 호출하면 비용이 듭니다.</small>
            </span>
          </label>
        </div>
      </fieldset>

      <div v-if="live" class="group">
        <div class="live-options">
          <div class="group">
            <label class="field-label" for="benchmark-model">모델</label>
            <select id="benchmark-model" v-model="model" :disabled="models.length < 2"
                    aria-describedby="benchmark-model-cost">
              <option v-for="item in models" :key="item.model" :value="item.model" :disabled="modelBusy(item.model)">
                {{ item.model }}{{ modelBusy(item.model) ? ' (실행 중)' : '' }}
              </option>
            </select>
          </div>
          <div class="group">
            <label class="field-label" for="benchmark-version">프롬프트 버전</label>
            <select id="benchmark-version" v-model="promptVersion" :disabled="!versions.length"
                    aria-describedby="benchmark-version-help">
              <option :value="null">{{ versions.length ? '버전 고르기' : '버전 없음' }}</option>
              <option v-for="item in versions" :key="item.id" :value="item.id">{{ item.label }}</option>
            </select>
          </div>
        </div>
        <p id="benchmark-model-cost" class="unit-price" aria-live="polite">
          {{ catalog.provider }} · 건당 {{ amount(unitCost, catalog.unit) }}
        </p>
        <p id="benchmark-version-help" class="hint">
          {{ catalog.promptName }}에서 ‘운영’은 현재 서비스에 쓰는 버전이고 ‘후보’는 검토 중인 버전입니다.
        </p>
        <p v-if="sameVersionAsReference" class="hint" role="status">
          기준과 같은 v{{ promptVersion }}입니다. 같은 버전으로 실행한 결과도 비교할 수 있습니다.
        </p>
      </div>

      <div class="group">
        <div class="group-head">
          <span class="field-label" id="benchmark-scenarios">여행 예시 {{ scenarioIds.length }}/{{ catalog.scenarios.length }}</span>
          <button type="button" class="text-button" @click="toggleScenarios">
            {{ allSelected ? '전체 해제' : '전체 선택' }}
          </button>
        </div>
        <p class="hint">팀이 만든 개발용 예시입니다. 회원 보드는 쓰지 않습니다.</p>
        <p v-if="live" class="hint">
          실제 모델 평가에는 두 사람이 정답을 검토한 예시만 고르세요. 검토 여부는 이 화면에 표시되지 않습니다.
        </p>
        <div class="scenarios" role="group" aria-labelledby="benchmark-scenarios">
          <label v-for="item in catalog.scenarios" :key="item.id">
            <input v-model="scenarioIds" type="checkbox" :value="item.id">
            <span class="scenario-id">{{ item.id }}</span>
            <span>{{ item.title }}</span>
          </label>
        </div>
      </div>

      <div class="group repeat-row">
        <label class="field-label" for="benchmark-repeats">예시별 반복</label>
        <select id="benchmark-repeats" v-model="repeats">
          <option v-for="n in 10" :key="n" :value="n">{{ n }}회</option>
        </select>
      </div>
      <p class="hint">응답이 달라지는지 보려면 2회 이상 실행하세요.</p>

      <div v-if="referenceSettings" class="match" :class="{ matched: matchesReference }">
        <p v-if="matchesReference">
          <span aria-hidden="true">✓</span> 지금 고른 기준 실행({{ version(reference) }})과 같은 예시·반복입니다.
        </p>
        <template v-else>
          <p>지금 고른 기준 실행({{ version(reference) }}): 예시 {{ referenceSettings.scenarioIds.length }}개 × {{ referenceSettings.repeats }}회</p>
          <button type="button" class="text-button" @click="applyReference">같은 예시·반복으로 맞추기</button>
        </template>
      </div>
    </fieldset>

    <div class="cost" aria-live="polite">
      <template v-if="live">
        <dl>
          <div><dt>제공자·모델</dt><dd>{{ catalog.provider }} {{ model }}</dd></div>
          <div><dt>남은 예산</dt><dd>{{ amount(catalog.remaining, catalog.unit) }}</dd></div>
          <div class="total">
            <dt>예상 비용</dt>
            <dd>
              <b>{{ amount(estimatedCost, catalog.unit) }}</b>
              <small v-if="Number.isFinite(unitCost)">건당 {{ amount(unitCost, catalog.unit) }} × {{ count }}건</small>
            </dd>
          </div>
        </dl>
      </template>
      <p v-else class="free">모델을 호출하지 않아 비용이 들지 않습니다.</p>
      <p v-if="blocked && !waiting" class="blocked" role="status">{{ blocked }}</p>
      <label v-else-if="live" class="consent">
        <input v-model="confirmed" type="checkbox" :disabled="busy">
        <span>선택한 예시의 정답을 두 사람이 검토했음을 확인했습니다. 예상 비용과 남은 예산을 확인했고, 실제 사용량에 따른 비용 발생에 동의합니다.</span>
      </label>
    </div>

    <button type="submit" class="button primary" :disabled="!canSubmit">{{ submitLabel }}</button>
  </form>
</template>

<style scoped>
.setup { display: grid; gap: 14px; min-width: 0; }
.lead { color: var(--muted); font-size: 13px; }
fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
.fields { display: grid; gap: 14px; }
.group { display: grid; gap: 6px; min-width: 0; }
.live-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.live-options select { min-width: 0; font-size: 13px; }
.unit-price { font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums; }
@media (max-width: 360px) { .live-options { grid-template-columns: 1fr; } }
legend, .field-label { padding: 0; font-size: 13px; font-weight: 800; }
.group > legend { margin-bottom: 6px; }
.hint { color: var(--muted); font-size: 12px; line-height: 1.45; }
input { flex: none; width: 16px; height: 16px; margin: 0; accent-color: var(--basalt); }
select {
  width: 100%; min-height: 36px; padding: 4px 8px; border: 1px solid var(--line); border-radius: 8px;
  color: inherit; background: var(--paper); font: inherit;
}

.modes { display: grid; gap: 6px; }
.mode {
  display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px;
  border: 1px solid var(--line); border-radius: 10px; cursor: pointer;
}
.mode input { margin-top: 3px; }
.mode span { display: grid; gap: 2px; }
.mode b { font-size: 14px; }
.mode small { color: var(--muted); font-size: 12px; line-height: 1.4; }
.mode:has(:checked) { border-color: var(--basalt); box-shadow: inset 0 0 0 1px var(--basalt); background: var(--sky); }
.mode:has(:disabled) { color: var(--muted); cursor: default; border-color: var(--line); box-shadow: none; background: var(--paper); }
.mode:has(:focus-visible) { outline: 2px solid var(--basalt); outline-offset: 2px; }

.group-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.text-button {
  width: fit-content; padding: 0; border: 0; background: none; font-size: 13px; font-weight: 700;
  text-decoration: underline; text-underline-offset: 3px;
}
.scenarios {
  max-height: clamp(120px, 22vh, 260px); overflow: auto;
  border-block: 1px solid var(--line); font-size: 13px;
}
.scenarios label { display: flex; gap: 8px; align-items: baseline; padding: 6px 4px; cursor: pointer; }
.scenarios label + label { border-top: 1px solid rgb(232 220 212 / 60%); }
.scenarios input { transform: translateY(3px); }
.scenarios label:has(:checked) { background: var(--sky); }
.scenario-id { flex: none; font-weight: 800; font-variant-numeric: tabular-nums; }
.repeat-row { grid-template-columns: 1fr 112px; align-items: center; }

.match { display: grid; gap: 4px; padding: 10px 12px; border-radius: 10px; background: var(--sky); font-size: 13px; }
.match.matched { color: #2f7a4a; font-weight: 700; }

.cost { display: grid; gap: 10px; padding-top: 14px; border-top: 1px solid var(--line); font-size: 13px; }
.cost dl { display: grid; gap: 4px; margin: 0; }
.cost dl div { display: flex; justify-content: space-between; gap: 12px; }
.cost dt { color: var(--muted); }
.cost dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.cost .total { padding-top: 4px; }
.cost .total dt { color: inherit; font-weight: 800; }
.cost .total b { font-size: 16px; }
.cost .total small { display: block; color: var(--muted); font-size: 12px; }
.free { color: var(--muted); }
.blocked { color: var(--error); font-weight: 700; }
.consent { display: flex; gap: 8px; align-items: flex-start; cursor: pointer; font-weight: 700; }
.consent input { margin-top: 2px; }
.button.primary { width: 100%; }
</style>
