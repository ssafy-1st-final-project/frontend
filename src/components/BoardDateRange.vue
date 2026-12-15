<script setup>
// 여행 기간 달력을 표시하고, 선택한 날짜를 보드 생성 폼에 전달합니다.
import { computed, nextTick, ref, useTemplateRef } from 'vue'

const props = defineProps({
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  error: { type: String, default: '' },
})
const emit = defineEmits(['select-date'])

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
const ARROW_OFFSETS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
const MONTH_FORMAT = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long' })
const DATE_FORMAT = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })
const DAY_MS = 86_400_000

const today = new Date()
// 화면에 표시하는 달과 키보드로 선택할 날짜를 각각 관리합니다.
const visibleMonth = ref(new Date(today.getFullYear(), today.getMonth(), 1))
const focusedDate = ref(dateKey(today))
const calendar = useTemplateRef('calendar')

// 표시 중인 달의 날짜와 접근성 라벨을 만듭니다.
const dates = computed(() => {
  const year = visibleMonth.value.getFullYear()
  const month = visibleMonth.value.getMonth()
  const count = new Date(year, month + 1, 0).getDate()
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(year, month, index + 1)
    return { key: dateKey(date), day: date.getDate(), label: DATE_FORMAT.format(date) }
  })
})

// 선택된 기간의 요약이나 다음 선택 안내를 표시합니다.
const summary = computed(() => {
  if (!props.startDate) return '시작일을 선택하세요'

  const start = DATE_FORMAT.format(new Date(`${props.startDate}T12:00`))
  if (!props.endDate) return `${start}부터 · 종료일 선택`
  if (props.endDate < props.startDate) return `${start}부터 · 종료일 다시 선택`

  const end = DATE_FORMAT.format(new Date(`${props.endDate}T12:00`))
  const nights = (Date.parse(props.endDate) - Date.parse(props.startDate)) / DAY_MS
  return nights ? `${start} ~ ${end}, ${nights}박 ${nights + 1}일` : `${start}, 당일 여행`
})

// 날짜를 정렬과 비교에 사용할 YYYY-MM-DD 문자열로 변환합니다.
function dateKey(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
    .join('-')
}

// 이전·다음 달로 이동하고 새 달의 첫날을 키보드 선택 기준으로 둡니다.
function changeMonth(offset) {
  const nextMonth = new Date(visibleMonth.value.getFullYear(), visibleMonth.value.getMonth() + offset, 1)
  visibleMonth.value = nextMonth
  focusedDate.value = dateKey(nextMonth)
}

// 방향키로 날짜 포커스를 옮기며 월 경계를 넘으면 표시하는 달도 바꿉니다.
async function moveDateFocus(event, key) {
  const offset = ARROW_OFFSETS[event.key]
  if (offset === undefined) return

  event.preventDefault()
  const date = new Date(`${key}T12:00`)
  date.setDate(date.getDate() + offset)
  visibleMonth.value = new Date(date.getFullYear(), date.getMonth(), 1)
  focusedDate.value = dateKey(date)
  await nextTick()
  calendar.value?.querySelector('[tabindex="0"]')?.focus()
}
</script>

<template>
  <div role="group" aria-labelledby="board-date-label" :aria-describedby="error ? 'board-date-summary board-date-error' : 'board-date-summary'">
    <div class="date-heading">
      <span id="board-date-label" class="section-label">여행 기간 <span aria-hidden="true">*</span></span>
      <p id="board-date-summary" class="help date-summary" aria-live="polite">{{ summary }}</p>
    </div>
    <div class="calendar" :class="{ invalid: error }">
      <div class="calendar-header">
        <button class="button quiet" type="button" aria-label="이전 달" @click="changeMonth(-1)">‹</button>
        <b aria-live="polite">{{ MONTH_FORMAT.format(visibleMonth) }}</b>
        <button class="button quiet" type="button" aria-label="다음 달" @click="changeMonth(1)">›</button>
      </div>
      <div ref="calendar" class="calendar-days">
        <span v-for="weekday in WEEKDAYS" :key="weekday" class="weekday" aria-hidden="true">{{ weekday }}</span>
        <span v-for="n in visibleMonth.getDay()" :key="`blank-${n}`" aria-hidden="true"></span>
        <button
          v-for="date in dates"
          :key="date.key"
          type="button"
          class="date"
          :class="{
            start: date.key === startDate,
            end: date.key === endDate && endDate >= startDate,
            between: date.key > startDate && date.key < endDate,
          }"
          :tabindex="date.key === focusedDate ? 0 : -1"
          :aria-label="date.label"
          :aria-pressed="date.key === startDate || (date.key === endDate && endDate >= startDate)"
          @focus="focusedDate = date.key"
          @keydown="moveDateFocus($event, date.key)"
          @click="emit('select-date', date.key)"
        >{{ date.day }}</button>
      </div>
    </div>
    <p v-if="error" id="board-date-error" class="form-error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.date-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.section-label { padding: 0; font-size: 13px; font-weight: 800; flex: none; }
.section-label span { color: var(--error); }
.date-summary { text-align: right; }
.calendar { padding: 5px 10px 9px; border: 1px solid var(--line); border-radius: 14px; }
.calendar.invalid { border-color: var(--error); }
.calendar-header { display: flex; align-items: center; justify-content: space-between; }
.calendar-header .button { min-height: 30px; padding-inline: 10px; font-size: 18px; }
.calendar-header b { font-size: 13px; }
.calendar-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); row-gap: 2px; text-align: center; }
.weekday { color: var(--muted); padding: 4px 0; font-size: 11px; }
.weekday:first-child { color: var(--error); }
.date { height: 30px; border: 0; background: transparent; font-size: 13px; font-variant-numeric: tabular-nums; }
.date:hover { background: var(--sky); border-radius: 8px; }
.date.between { background: var(--sky); border-radius: 0; }
.date.start, .date.end { color: var(--paper); background: var(--basalt); font-weight: 800; }
.date.start { border-radius: 8px 0 0 8px; }
.date.end { border-radius: 0 8px 8px 0; }
.date.start.end, .date.start:nth-child(7n), .date.end:nth-child(7n + 1) { border-radius: 8px; }
.date:focus-visible { outline-offset: -2px; box-shadow: inset 0 0 0 3px var(--paper); }
.form-error { margin-top: 6px; }
@media (max-height: 820px) { .date { height: 27px; } }
</style>
