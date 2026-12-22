<script setup>
// 방문 시간대, 체류 시간, 방문 날짜와 각 편집값을 표시합니다.
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'

const props = defineProps({
  condition: { type: Object, required: true },
  conflict: { type: Boolean, default: false },
  showHeading: { type: Boolean, default: true },
  tripStart: { type: String, required: true },
  tripEnd: { type: String, required: true },
  editing: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['edit', 'cancel', 'toggle', 'save'])
const DAY_MS = 86_400_000
const start = ref('')
const end = ref('')
const minutes = ref('')
const date = ref('')
const editor = useTemplateRef('editor')
const editButton = useTemplateRef('editButton')
const isTime = computed(() => props.condition.type === 'TIME_WINDOW')
const isDate = computed(() => props.condition.type === 'DAY_PIN')
const hasValue = computed(() => props.condition.constraintId != null)
const label = computed(() => ({ TIME_WINDOW: '방문 시간대', DURATION: '체류 시간', DAY_PIN: '방문 날짜' })[props.condition.type])
const isDefault = computed(() => props.condition.origin === 'CATEGORY_RULE')
const canToggle = computed(() => hasValue.value && (isDate.value || isTime.value || Boolean(props.condition.sourceSpan)))
const tripDay = computed(() => (Date.parse(date.value) - Date.parse(props.tripStart)) / DAY_MS + 1)

const savedDate = computed(() => {
  const day = props.condition.params.day
  if (!Number.isInteger(day)) return ''
  return new Date(Date.parse(props.tripStart) + (day - 1) * DAY_MS).toISOString().slice(0, 10)
})

const value = computed(() => {
  const { params } = props.condition
  if (!hasValue.value) return '미지정'
  if (isDate.value) return `${savedDate.value} · ${params.day}일차`
  return isTime.value ? `${params.start}–${params.end}` : `${params.minutes}분`
})

const invalid = computed(() => {
  if (isTime.value) return !start.value || !end.value || start.value >= end.value
  if (isDate.value) return !Number.isInteger(tripDay.value) || date.value < props.tripStart || date.value > props.tripEnd
  return !Number.isInteger(minutes.value) || minutes.value < 1 || minutes.value > 1440
})

const invalidMessage = computed(() => {
  if (isTime.value) return '시작 시각은 끝 시각보다 빨라야 해요.'
  if (isDate.value) return '여행 기간에 포함되는 날짜를 선택해 주세요.'
  return '체류 시간은 1~1440분 사이의 정수로 입력해 주세요.'
})

// 날짜는 여행 첫날부터 센 일차로 변환해 전달합니다.
function submit() {
  if (invalid.value || props.busy) return
  let params = { minutes: minutes.value }
  if (isTime.value) params = { start: start.value, end: end.value }
  if (isDate.value) params = { day: tripDay.value }
  emit('save', { params })
}

watch(() => props.editing, async (editing, previous) => {
  if (editing) {
    start.value = props.condition.params.start ?? ''
    end.value = props.condition.params.end ?? ''
    minutes.value = props.condition.params.minutes ?? ''
    date.value = savedDate.value
  }
  if (!editing && !previous) return
  await nextTick()
  if (editing) editor.value?.querySelector('input')?.focus()
  else editButton.value?.focus()
}, { immediate: true })
</script>

<template>
  <li class="condition">
    <span v-if="conflict" class="form-error">조건 충돌</span>
    <div class="condition-header">
      <div class="condition-description">
        <strong v-if="showHeading">{{ label }}</strong>
        <span :class="{ help: !hasValue }">{{ value }}</span>
        <span v-if="isDefault" class="help">카테고리 기본값</span>
        <span v-if="condition.origin === 'USER'" class="help">사용자 수정</span>
      </div>
      <div class="condition-actions">
        <button
          ref="editButton"
          class="button quiet condition-edit"
          type="button"
          :disabled="busy"
          :aria-expanded="editing"
          :aria-label="`${label} ${hasValue ? '수정' : '지정'}`"
          @click="emit('edit')"
        >{{ hasValue ? '수정' : '지정' }}</button>
        <button
          v-if="canToggle"
          class="condition-switch"
          type="button"
          role="switch"
          :aria-checked="condition.enabled"
          :aria-label="`${label} 적용`"
          :disabled="busy"
          @click="emit('toggle', { enabled: !condition.enabled })"
        ><span aria-hidden="true"></span></button>
      </div>
    </div>

    <p v-if="condition.sourceSpan" class="condition-evidence">근거 <mark>{{ condition.sourceSpan }}</mark></p>

    <form v-if="editing" ref="editor" class="condition-editor" @submit.prevent="submit">
      <div v-if="isTime" class="time-fields">
        <label class="field">시작 <input v-model="start" type="time" :disabled="busy" required></label>
        <label class="field">끝 <input v-model="end" type="time" :disabled="busy" required></label>
      </div>
      <label v-else-if="isDate" class="field">
        방문 날짜 <input v-model="date" type="date" :min="tripStart" :max="tripEnd" :disabled="busy" required>
      </label>
      <label v-else class="field">
        체류 시간 (분) <input v-model="minutes" type="number" min="1" max="1440" step="1" :disabled="busy" required>
      </label>
      <p v-if="invalid" class="form-error" role="alert">{{ invalidMessage }}</p>
      <div class="editor-actions">
        <button class="button quiet" type="button" :disabled="busy" @click="emit('cancel')">취소</button>
        <button class="button primary" type="submit" :disabled="busy || invalid">저장</button>
      </div>
    </form>
  </li>
</template>

<style scoped>
.condition { display: grid; gap: 5px; padding: 8px 0; border-top: 1px solid var(--line); }
.condition-header, .condition-actions, .editor-actions { display: flex; align-items: center; gap: 6px; }
.condition-header { justify-content: space-between; }
.condition-description { display: flex; flex-wrap: wrap; gap: 0 6px; font-size: 13px; }
.condition-description .help { flex-basis: 100%; }
.condition-actions { flex: none; }
.condition-edit { min-height: 29px; padding-inline: 4px; font-size: 12px; text-decoration: underline; }
.condition-switch { display: grid; align-items: center; width: 36px; height: 23px; padding: 3px; border: 0; border-radius: 14px; background: #c3b5ae; cursor: pointer; }
.condition-switch span { width: 17px; height: 17px; border-radius: 50%; background: var(--paper); }
.condition-switch[aria-checked="true"] { justify-items: end; background: var(--basalt); }
.condition-switch:disabled { opacity: .65; cursor: default; }
.condition-switch:focus-visible { outline: 2px solid var(--basalt); outline-offset: 3px; }
.condition p { margin: 0; }
.condition-evidence { overflow-wrap: anywhere; color: var(--muted); font-size: 12px; }
.condition-evidence mark { padding-inline: 2px; border-radius: 2px; background: #ffe598; color: var(--basalt); }
.condition-editor { display: grid; gap: 8px; padding: 10px; border: 1px solid var(--basalt); border-radius: 10px; }
.time-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.condition-editor .field { min-width: 0; font-size: 13px; }
.condition-editor .field input { min-width: 0; padding-inline: 6px; font-size: 13px; }
.editor-actions { justify-content: flex-end; }
.editor-actions .button { min-height: 34px; padding-inline: 12px; }
</style>
