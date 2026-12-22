<script setup>
// 여행 보드 입력을 검증하고 저장한 뒤 새 보드를 엽니다.
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import { createBoard } from '../api/boards'
import BoardDateRange from '../components/BoardDateRange.vue'
import BoardLodgingPicker from '../components/BoardLodgingPicker.vue'
import { useSession } from '../stores/session'

const MINUTES_PER_STEP = 30
const LAST_SLOT = 24 * 60 / MINUTES_PER_STEP
// 마지막 눈금은 다음 날 00:00 대신 같은 날의 마지막 분입니다.
const timeOptions = [...Array.from({ length: LAST_SLOT }, (_, slot) => toTime(slot * MINUTES_PER_STEP)), '23:59']
const TRIP_FIELDS = ['title', 'startDate', 'endDate', 'dayStart', 'dayEnd', 'lodgingPlaceId']
const router = useRouter()
const session = useSession()
const title = ref('')
const startDate = ref('')
const endDate = ref('')
const dayStart = ref('05:00')
const dayEnd = ref('21:00')
const lodging = ref(null)
// 제출 시도 후 필수값 오류를 표시하고 저장 중에는 중복 요청을 막습니다.
const hasSubmitted = ref(false)
const isSubmitting = ref(false)
const fieldErrors = ref({})
const submitError = ref('')
const form = useTemplateRef('form')

const titleError = computed(() => fieldErrors.value.title
  || (hasSubmitted.value && !title.value.trim() ? '보드 이름을 입력해 주세요.' : ''))
const dateError = computed(() => {
  if (fieldErrors.value.startDate || fieldErrors.value.endDate) {
    return fieldErrors.value.startDate || fieldErrors.value.endDate
  }
  if (endDate.value && endDate.value < startDate.value) return '종료일은 시작일과 같거나 이후여야 합니다.'
  if (hasSubmitted.value && (!startDate.value || !endDate.value)) return '시작일과 종료일을 모두 선택해 주세요.'
  return ''
})

const timeError = computed(() => {
  if (fieldErrors.value.dayStart || fieldErrors.value.dayEnd) return fieldErrors.value.dayStart || fieldErrors.value.dayEnd
  if (!dayStart.value || !dayEnd.value) return hasSubmitted.value ? '시작 시간과 종료 시간을 모두 입력해 주세요.' : ''
  if (dayEnd.value <= dayStart.value) return '종료 시간은 시작 시간보다 늦어야 합니다.'
  return ''
})
const invalidStartTime = computed(() => Boolean(fieldErrors.value.dayStart || (timeError.value && !dayStart.value)))
const lodgingError = computed(() => fieldErrors.value.lodgingPlaceId ?? '')

const durationMinutes = computed(() => dayStart.value && dayEnd.value ? toMinutes(dayEnd.value) - toMinutes(dayStart.value) : 0)
const durationLabel = computed(() => {
  const hours = Math.floor(durationMinutes.value / 60)
  const minutes = durationMinutes.value % 60
  return [hours ? `${hours}시간` : '', minutes ? `${minutes}분` : ''].filter(Boolean).join(' ')
})
// 활동 시간 막대에 표시할 시작·종료 위치를 하루 대비 비율로 계산합니다.
const timeTrack = computed(() => ({
  '--from': `${timeOptions.indexOf(dayStart.value) / LAST_SLOT * 100}%`,
  '--to': `${timeOptions.indexOf(dayEnd.value) / LAST_SLOT * 100}%`,
}))

// 입력이 바뀌면 이전 요청에 대한 오류를 지우고 현재 값으로 다시 검사합니다.
watch([title, startDate, endDate, dayStart, dayEnd, lodging], () => {
  fieldErrors.value = {}
  submitError.value = ''
})

// 시간 입력값(HH:mm)을 자정부터의 분으로 변환합니다.
function toMinutes(time) {
  const [hours, minutes] = (time || '00:00').split(':').map(Number)
  return hours * 60 + minutes
}

// 활동 시간 막대의 분 단위 값을 HH:mm으로 변환합니다.
function toTime(minutes) {
  return [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, '0')).join(':')
}

// 첫 선택은 시작일로, 다음 선택은 종료일로 저장합니다.
function selectDate(date) {
  if (!startDate.value || (endDate.value && endDate.value >= startDate.value)) {
    startDate.value = date
    endDate.value = ''
    return
  }
  endDate.value = date
}

async function focusInvalidField() {
  await nextTick()
  const selector = '[aria-invalid="true"], .calendar.invalid .date[tabindex="0"], [data-lodging-invalid] #board-lodging-search-button'
  form.value?.querySelector(selector)?.focus()
}

// 검색과 저장 중 세션이 만료되면 다시 로그인할 수 있게 안내합니다.
async function redirectForAuthError(error) {
  if (router.currentRoute.value.name !== 'board-create' || !(error instanceof ApiError)) return false
  if (error.status === 401) {
    session.account = null
    await router.replace({ name: 'login', query: { error: 'session' } })
    return true
  }
  if (error.body.code === 'ERR_ONBOARDING_REQUIRED') {
    await router.replace({ name: 'onboarding' })
    return true
  }
  return false
}

// 입력이 유효하면 보드를 한 번 저장하고, 응답에 담긴 ID로 상세 화면을 엽니다.
async function submit() {
  if (isSubmitting.value) return
  fieldErrors.value = {}
  submitError.value = ''
  hasSubmitted.value = true
  if (titleError.value || dateError.value || timeError.value) {
    await focusInvalidField()
    return
  }

  isSubmitting.value = true
  try {
    const board = await createBoard({
      title: title.value.trim(),
      startDate: startDate.value,
      endDate: endDate.value,
      dayStart: dayStart.value,
      dayEnd: dayEnd.value,
      lodgingPlaceId: lodging.value?.placeId ?? null,
    })
    if (router.currentRoute.value.name === 'board-create') {
      await router.replace({ name: 'board-detail', params: { boardId: board.boardId } })
    }
  } catch (error) {
    if (router.currentRoute.value.name !== 'board-create') return
    if (await redirectForAuthError(error)) return
    if (error instanceof ApiError && error.body.code === 'ERR_INVALID_TRIP' && TRIP_FIELDS.includes(error.body.field)) {
      fieldErrors.value = { [error.body.field]: requestMessage(error) }
    } else {
      submitError.value = requestMessage(error)
    }
  } finally {
    isSubmitting.value = false
  }
  if (Object.keys(fieldErrors.value).length) await focusInvalidField()
}
</script>

<template>
  <main class="create-page dotted-canvas">
    <form ref="form" class="create-panel" aria-labelledby="create-heading" :aria-busy="isSubmitting" novalidate @submit.prevent="submit">
      <div class="create-scroll">
        <fieldset class="create-fields" :disabled="isSubmitting">
          <div class="title-field field">
            <h1 id="create-heading">새 여행 보드</h1>
            <label class="visually-hidden" for="board-title">보드 이름</label>
            <input
              id="board-title"
              v-model="title"
              type="text"
              maxlength="40"
              placeholder="보드 이름"
              required
              :aria-invalid="Boolean(titleError)"
              :aria-describedby="titleError ? 'board-title-error' : undefined"
            >
            <p v-if="titleError" id="board-title-error" class="form-error" role="alert">{{ titleError }}</p>
            <div class="region">
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5 7 12 7 12s7-7 7-12a7 7 0 0 0-7-7Zm0 10a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z" />
              </svg>
              <b>제주</b><span class="help">지금은 제주만 지원합니다.</span>
            </div>
          </div>

          <BoardDateRange :start-date="startDate" :end-date="endDate" :error="dateError" @select-date="selectDate" />

          <fieldset class="time-field">
            <legend>하루 활동 시간 <span class="required" aria-hidden="true">*</span></legend>
            <div class="time-controls">
              <select
                v-model="dayStart"
                aria-label="활동 시작 시간"
                required
                :aria-invalid="invalidStartTime"
                :aria-describedby="timeError ? 'board-time-error' : undefined"
              >
                <option v-for="time in timeOptions" :key="time">{{ time }}</option>
              </select>
              <span>부터</span>
              <select
                v-model="dayEnd"
                aria-label="활동 종료 시간"
                required
                :aria-invalid="Boolean(timeError && !invalidStartTime)"
                :aria-describedby="timeError ? 'board-time-error' : undefined"
              >
                <option v-for="time in timeOptions" :key="time">{{ time }}</option>
              </select>
              <span>까지<span v-if="durationMinutes > 0">, {{ durationLabel }}</span></span>
            </div>
            <div class="time-track" :style="timeTrack">
              <div class="track-background" aria-hidden="true"></div>
              <div v-if="durationMinutes > 0" class="track-active" aria-hidden="true"></div>
              <input
                class="time-range"
                type="range"
                min="0"
                :max="LAST_SLOT"
                :value="timeOptions.indexOf(dayStart)"
                aria-label="활동 시작 시간 조정"
                :aria-valuetext="dayStart"
                @input="dayStart = timeOptions[$event.target.valueAsNumber]"
              >
              <input
                class="time-range"
                type="range"
                min="0"
                :max="LAST_SLOT"
                :value="timeOptions.indexOf(dayEnd)"
                aria-label="활동 종료 시간 조정"
                :aria-valuetext="dayEnd"
                @input="dayEnd = timeOptions[$event.target.valueAsNumber]"
              >
            </div>
            <div class="time-ticks" aria-hidden="true">
              <span>0시</span>
              <span v-for="hour in [6, 12, 18]" :key="hour" class="time-tick" :style="{ left: `${hour / 24 * 100}%` }">{{ hour }}시</span>
              <span>{{ timeOptions[LAST_SLOT] }}</span>
            </div>
            <p v-if="timeError" id="board-time-error" class="form-error" role="alert">{{ timeError }}</p>
            <p v-else class="help time-help">이 시간 안에서 일정을 계획합니다. 일출을 보려면 시작 시간을 앞당기세요.</p>
          </fieldset>

          <div :data-lodging-invalid="lodgingError ? true : undefined">
            <BoardLodgingPicker
              v-model="lodging"
              :selection-error="lodgingError"
              @search-error="redirectForAuthError"
            />
          </div>
        </fieldset>
      </div>
      <div class="create-footer">
        <p v-if="submitError" class="form-error" role="alert">{{ submitError }}</p>
        <button v-if="isSubmitting" class="button quiet" type="button" disabled>취소</button>
        <RouterLink v-else class="button quiet" :to="{ name: 'boards' }">취소</RouterLink>
        <button class="button primary" type="submit" :disabled="isSubmitting">
          {{ isSubmitting ? '보드 만드는 중…' : '보드 만들기' }}
        </button>
      </div>
    </form>
  </main>
</template>

<style scoped>
.create-page { position: relative; isolation: isolate; display: grid; place-items: center; min-height: 100dvh; padding: 16px; }
.create-page::before { position: absolute; z-index: -1; inset: 0; content: ''; background: color-mix(in srgb, var(--sky) 85%, transparent); backdrop-filter: blur(2px); }
.create-panel { display: flex; flex-direction: column; width: min(520px, 100%); max-height: calc(100dvh - 32px); border-radius: 20px; overflow: hidden; background: var(--paper); box-shadow: var(--shadow); }
.create-scroll { min-height: 0; overflow-y: auto; }
.create-fields { display: grid; gap: 18px; min-width: 0; margin: 0; padding: 24px 28px 10px; border: 0; }
.title-field h1 { color: var(--muted); font-size: 13px; font-weight: 800; letter-spacing: normal; }
.title-field input { height: 54px; padding: 0; border-width: 0 0 2px; border-radius: 0; font-size: 26px; font-weight: 800; }
.title-field input::placeholder { color: var(--muted); opacity: 1; }
.region { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 13px; }
.region svg { color: #c5275f; }
.time-field { min-width: 0; margin: 0; padding: 0; border: 0; }
.time-field legend { float: left; padding: 4px 0; font-size: 13px; font-weight: 800; }
.required { color: var(--error); }
.time-controls { display: grid; grid-template-columns: max-content max-content max-content 9em; white-space: nowrap; font-variant-numeric: tabular-nums; align-items: center; justify-content: flex-end; gap: 4px; color: var(--muted); font-size: 12px; }
.time-controls select { min-width: 0; padding: 2px 4px; border: 1px solid var(--line); border-radius: 6px; background: var(--paper); color: var(--basalt); font-size: 13px; font-weight: 700; }
.time-controls select[aria-invalid='true'] { border-color: var(--error); }
.time-track { position: relative; clear: both; height: 34px; margin: 5px 8px 0; }
.track-background, .track-active { position: absolute; top: 10px; height: 14px; border-radius: 7px; }
.track-background { inset-inline: 0; background: repeating-linear-gradient(135deg, #efe4dd 0 4px, #f7f0eb 4px 8px); }
.track-active { left: var(--from); right: calc(100% - var(--to)); background: linear-gradient(90deg, #ffc933, #f7a35c 60%, #e8457c); }
.time-range { appearance: none; position: absolute; margin: 0; inset: 0 -12px; width: calc(100% + 24px); height: 34px; background: transparent; pointer-events: none; }
.time-range:focus-visible { z-index: 1; }
.time-range::-webkit-slider-thumb { appearance: none; width: 24px; height: 24px; border: 3px solid var(--basalt); border-radius: 50%; background: var(--paper); box-shadow: 0 1px 4px #35292b40; pointer-events: auto; cursor: grab; }
.time-range::-moz-range-thumb { box-sizing: border-box; width: 24px; height: 24px; border: 3px solid var(--basalt); border-radius: 50%; background: var(--paper); box-shadow: 0 1px 4px #35292b40; pointer-events: auto; cursor: grab; }
.time-tick { position: absolute; transform: translateX(-50%); }
.time-ticks { position: relative; margin-inline: 8px; display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; }
.time-help, .time-field .form-error { margin-top: 6px; font-size: 12px; line-height: 1.5; }
.create-footer { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 12px 28px 18px; border-top: 1px solid var(--line); }
.create-footer p { margin-right: auto; }
.create-footer a { display: inline-flex; align-items: center; color: inherit; text-decoration: none; white-space: nowrap; }
.create-footer .primary { min-height: 36px; white-space: nowrap; }
@media (max-height: 820px) { .create-fields { gap: 14px; padding-top: 20px; } }
@media (max-width: 500px) {
  .create-fields, .create-footer { padding-inline: 16px; }
  .time-field legend { float: none; }
  .time-controls { justify-content: flex-start; }
}
</style>
