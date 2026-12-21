<script setup>
// S04에서 후보 위치와 해석된 조건을 확인하고 수정합니다.
import { computed, nextTick, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'
import CardPlacePicker from './CardPlacePicker.vue'
import CandidateConditionRow from './CandidateConditionRow.vue'
import { describeCondition } from '../utils/candidateConditions'

const props = defineProps({
  cards: { type: Array, required: true },
  editLocation: { type: Object, default: null },
  interpretation: { type: Object, default: null },
  conflictIds: { type: Array, default: null },
  tripStart: { type: String, required: true },
  tripEnd: { type: String, required: true },
  pending: { type: String, default: '' },
  error: { type: String, default: '' },
  isReviewing: { type: Boolean, default: false },
  canReview: { type: Boolean, default: false },
  canCalculate: { type: Boolean, default: false },
  reviewError: { type: String, default: '' },
})
const emit = defineEmits(['edit-location', 'save-location', 'cancel-location', 'review', 'save-condition',
  'save-required-visit', 'calculate', 'close'])
const heading = useTemplateRef('heading')
const conflictSummary = useTemplateRef('conflictSummary')
const place = ref(null)
const editingRow = shallowRef(null)
const missing = computed(() => props.cards.filter(card => card.placeId == null))
const listedCards = computed(() => props.interpretation ? props.cards : props.cards.filter(card => card.placeId != null))
// 이름 뒤에 붙은 메모를 빼고 이름으로 검색을 시작합니다.
const initialKeyword = computed(() => (props.editLocation?.nameDesc ?? '').trim().split(/[,\n]/, 1)[0].trim())
const candidateNames = computed(() => new Map(props.cards.map(card => [card.cardId, card.nameDesc || card.category])))

const CONDITION_TYPES = ['TIME_WINDOW', 'DURATION', 'MUST_VISIT', 'DAY_PIN']
const conflicts = computed(() => (props.interpretation?.constraints ?? [])
  .filter(item => props.conflictIds?.includes(item.constraintId)))

// 제안이 없는 유형도 자리를 유지하고, 같은 유형의 제안이 여러 개면 개별 수정할 수 있게 둡니다.
const rowsByCard = computed(() => {
  const conditions = props.interpretation?.constraints ?? []
  return new Map(props.cards.map(({ cardId }) => {
    const cardConditions = conditions.filter(condition => condition.cardId === cardId)
    const rows = CONDITION_TYPES.flatMap(type => {
      let values = cardConditions.filter(condition => condition.type === type)
      if (type === 'MUST_VISIT' && values.length) values = [values.find(condition => condition.enabled) ?? values[0]]
      if (!values.length) values = [{ cardId, type, params: {}, enabled: false }]
      return values.map((condition, index) => ({
        key: `${cardId}-${type}-${index === 0 ? 'first' : condition.constraintId}`,
        heading: index === 0,
        condition,
      }))
    })
    const additional = cardConditions.filter(condition => !CONDITION_TYPES.includes(condition.type))
      .map(condition => ({
        key: `extra-${condition.constraintId}`,
        condition,
        description: describeCondition(condition, props.cards),
        additional: true,
      }))
    return [cardId, rows.concat(additional)]
  }))
})

// 충돌 목록에서 해당 후보의 실제 편집 도구로 이동합니다.
function focusCondition(id) {
  const row = document.getElementById(`condition-${id}`)
  row?.scrollIntoView({ block: 'center' })
  row?.querySelector('button, input')?.focus({ preventScroll: true })
}

function edit(row) {
  editingRow.value = editingRow.value?.key === row.key ? null : row
}

function requestSave(row, changes) {
  emit('save-condition', row.condition, changes)
}

// 빈 행에 처음 저장할 때는 ID 대신 후보와 유형으로 저장 응답을 확인합니다.
function savedValue(interpretation, condition) {
  return interpretation?.constraints.find(value => {
    if (condition.constraintId != null) return value.constraintId === condition.constraintId
    return value.cardId === condition.cardId && value.type === condition.type
  })
}

const ruleMessages = {
  NO_TEXT: '해석할 설명이 없어 카테고리 규칙을 적용했어요.',
  AI_DISABLED: 'AI 해석이 꺼져 있어 카테고리 규칙을 적용했어요.',
  BUDGET_BLOCKED: 'AI 호출 한도에 도달해 카테고리 규칙만 사용합니다.',
  MODEL_FAILED: 'AI 해석에 실패해 카테고리 규칙을 적용했어요.',
  INVALID_OUTPUT: 'AI 해석을 확인할 수 없어 카테고리 규칙을 적용했어요.',
}
const ruleNotice = computed(() => props.interpretation?.mode === 'RULE_ONLY'
  ? ruleMessages[props.interpretation.reason] ?? '카테고리 규칙을 적용했어요.' : '')

watch(() => props.conflictIds, async ids => {
  if (ids) {
    await nextTick()
    conflictSummary.value?.focus()
  }
})

watch(() => props.editLocation, async (card, previous) => {
  place.value = null
  if (card) editingRow.value = null
  if (card || !previous) return
  await nextTick()
  heading.value?.focus()
})

// 저장 응답이 도착하면 편집을 닫습니다. 실패한 동안에는 입력을 보존합니다.
watch(() => props.interpretation, (current, previous) => {
  const condition = editingRow.value?.condition
  if (condition && (!current || savedValue(current, condition) !== savedValue(previous, condition))) {
    editingRow.value = null
  }
})

onMounted(() => heading.value?.focus())
</script>

<template>
  <aside id="board-candidates-panel" class="candidate-panel" aria-labelledby="candidate-heading">
    <div class="candidate-body">
      <header>
        <h2 id="candidate-heading" ref="heading" tabindex="-1" aria-live="polite">후보 {{ cards.length }}곳</h2>
        <p class="help">{{ interpretation ? '위치와 해석된 조건을 확인하세요.' : '일정에 넣을 카드를 고르세요. 숙소 카드는 선택할 수 없어요.' }}</p>
      </header>

      <section v-if="conflictIds" ref="conflictSummary" class="conflict-summary" tabindex="-1" role="alert">
        <h3>함께 적용할 수 없는 조건이 있어요</h3>
        <p v-if="conflicts.length">조건을 수정하거나 끈 뒤 다시 계산하세요.</p>
        <p v-if="!conflicts.length || conflicts.length < conflictIds.length">
          일부 충돌 조건을 찾지 못했어요. 후보와 조건을 확인해 주세요.
        </p>
        <ul v-if="conflicts.length" class="candidate-list">
          <li v-for="item in conflicts" :key="item.constraintId">
            <button type="button" :disabled="Boolean(pending || editLocation)"
                    @click="focusCondition(item.constraintId)">
              {{ cards.find(card => card.cardId === item.cardId)?.placeName || candidateNames.get(item.cardId) }}
              · {{ describeCondition(item, cards) }}
            </button>
          </li>
        </ul>
      </section>

      <div v-if="missing.length" class="missing-locations">
        <p>위치가 없는 후보 {{ missing.length }}곳은 위치를 지정하지 않으면 일정 계산에서 빠져요.</p>
        <ul class="candidate-list" aria-label="위치가 없는 후보">
          <li v-for="card in missing" :key="card.cardId" class="missing-row">
            <strong>{{ card.nameDesc || card.category }}</strong>
            <button
              class="button location-button"
              type="button"
              :disabled="Boolean(pending)"
              :aria-label="`${card.nameDesc || card.category} 위치 지정`"
              :aria-expanded="editLocation?.cardId === card.cardId"
              @click="emit('edit-location', card)"
            >위치 지정</button>
          </li>
        </ul>
      </div>

      <form v-if="editLocation" class="location-editor" @submit.prevent="emit('save-location', place?.placeId)">
        <p><strong>{{ editLocation.nameDesc || editLocation.category }}</strong> 위치 지정</p>
        <CardPlacePicker
          :key="`${editLocation.cardId}-${editLocation.version}`"
          v-model="place"
          :initial-keyword="initialKeyword"
          :disabled="Boolean(pending)"
          focus-on-mount
        />
        <div class="location-actions">
          <button class="button quiet" type="button" :disabled="Boolean(pending)" @click="emit('cancel-location')">취소</button>
          <button class="button primary" type="submit" :disabled="!place || Boolean(pending)">
            {{ pending === 'location' ? '저장 중…' : '위치 저장' }}
          </button>
        </div>
      </form>

      <p v-if="isReviewing" class="help" role="status">후보 설명에서 일정 조건을 확인하는 중이에요.</p>
      <div v-if="reviewError" class="review-error">
        <p class="form-error" role="alert">{{ reviewError }}</p>
      </div>
      <p v-if="ruleNotice" class="rule-notice" role="status">{{ ruleNotice }}</p>
      <ul v-if="listedCards.length" class="candidate-list" :aria-label="interpretation ? '후보별 일정 조건' : '위치를 지정한 후보'">
        <li v-for="card in listedCards" :key="card.cardId" class="located-row">
          <h3 v-if="interpretation">{{ candidateNames.get(card.cardId) }}</h3>
          <strong v-else>{{ candidateNames.get(card.cardId) }}</strong>
          <span class="help">{{ card.placeName || (card.placeId == null ? '위치 없음' : '위치 지정됨') }}</span>
          <ul v-if="interpretation" class="condition-list" :aria-label="`${candidateNames.get(card.cardId)} 일정 조건`">
            <template v-for="row in rowsByCard.get(card.cardId)" :key="row.key">
              <li v-if="row.additional" :id="`condition-${row.condition.constraintId}`" class="additional"
                  :class="{ conflict: conflictIds?.includes(row.condition.constraintId) }">
                <template v-if="row.description">
                  <span v-if="conflictIds?.includes(row.condition.constraintId)" class="form-error">조건 충돌</span>
                  <div>
                    <strong>{{ row.description }}</strong>
                    <button type="button" class="button quiet" role="switch"
                            :aria-checked="row.condition.enabled" :aria-label="`${row.description} 적용`"
                            :disabled="Boolean(pending || editLocation)"
                            @click="requestSave(row, { enabled: !row.condition.enabled })">
                      {{ row.condition.enabled ? '적용 중 · 끄기' : '꺼짐 · 켜기' }}
                    </button>
                  </div>
                  <p v-if="row.condition.origin === 'USER'" class="help">사용자 수정</p>
                  <p v-if="row.condition.type === 'WEATHER' && row.condition.enabled" class="help">
                    예보가 없는 날은 이 후보가 일정에서 빠져요.
                  </p>
                </template>
                <strong v-else>반영하지 못한 설명</strong>
                <p v-if="row.condition.sourceSpan" class="required-visit-evidence">
                  {{ row.description ? '근거' : '원문' }} <mark>{{ row.condition.sourceSpan }}</mark>
                </p>
              </li>
              <li v-else-if="row.condition.type === 'MUST_VISIT'" class="required-visit"
                  :id="row.condition.constraintId && `condition-${row.condition.constraintId}`">
                <label class="required-visit-label">
                  <input
                    type="checkbox"
                    :checked="row.condition.enabled"
                    :disabled="Boolean(pending || editLocation)"
                    @click.prevent="emit('save-required-visit', card.cardId, !row.condition.enabled)"
                  >
                  <strong>필수 방문</strong>
                </label>
                <p v-if="row.condition.origin === 'USER'" class="help">사용자 수정</p>
                <p v-if="row.condition.sourceSpan" class="required-visit-evidence">
                  근거 <mark>{{ row.condition.sourceSpan }}</mark>
                </p>
                <p class="help">가능한 일정에서 우선 포함해요.</p>
              </li>
              <CandidateConditionRow
                v-else
                :id="row.condition.constraintId && `condition-${row.condition.constraintId}`"
                :conflict="conflictIds?.includes(row.condition.constraintId)"
                :condition="row.condition"
                :show-heading="row.heading"
                :trip-start="tripStart"
                :trip-end="tripEnd"
                :editing="editingRow?.key === row.key"
                :busy="Boolean(pending || editLocation)"
                @edit="edit(row)"
                @cancel="editingRow = null"
                @toggle="changes => requestSave(row, changes)"
                @save="changes => requestSave(row, changes)"
              />
            </template>
          </ul>
        </li>
      </ul>
    </div>

    <footer class="candidate-footer">
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <div class="candidate-actions">
        <button class="button quiet" type="button" :disabled="Boolean(pending)" @click="emit('close')">보드로</button>
        <button v-if="!interpretation" class="button quiet analyze-button" type="button" :disabled="!canReview"
                @click="emit('review')">AI 조건 분석하기</button>
        <button class="button primary" type="button" :disabled="!canCalculate || editingRow != null"
                @click="emit('calculate')">{{ pending === 'calculate' ? '계산 중…' : '일정 계산' }}</button>
      </div>
      <p v-if="cards.length && !interpretation && !isReviewing" class="help">현재 후보의 조건을 분석하면 일정을 계산할 수 있어요.</p>
    </footer>
  </aside>
</template>

<style scoped>
.candidate-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-radius: 16px;
  background: var(--paper);
  box-shadow: var(--shadow);
}
.candidate-body { display: grid; align-content: start; gap: 12px; overflow: auto; padding: 20px; }
.candidate-body h2 { margin: 0 0 4px; font-size: 18px; }
.candidate-body p, .candidate-footer p { margin: 0; }
.candidate-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.candidate-list strong, .location-editor strong { overflow-wrap: anywhere; }
.located-row h3 { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
.condition-list { display: grid; margin: 4px 0 0; padding: 0; list-style: none; }
.conflict-summary { display: grid; gap: 6px; padding: 12px; background: #fcebe8; color: #8a2f24; font-size: 13px; }
.conflict-summary h3 { margin: 0; font-size: 14px; }
.conflict-summary button {
  padding: 2px 0; border: 0; background: transparent; text-decoration: underline;
  text-underline-offset: 3px; text-align: left; font-size: inherit; overflow-wrap: anywhere;
}
.additional { display: grid; gap: 4px; padding: 8px 0; border-top: 1px solid var(--line); font-size: 13px; }
.additional > div { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.additional button { flex: none; min-height: 30px; padding-inline: 4px; font-size: 12px; text-decoration: underline; }
.additional.conflict { border-top-color: var(--error); }
.required-visit { display: grid; gap: 4px; padding-top: 8px; border-top: 1px solid var(--line); }
.required-visit-label { display: flex; align-items: center; gap: 6px; min-height: 25px; font-size: 13px; }
.required-visit-label input { width: 16px; height: 16px; margin: 0; accent-color: var(--basalt); }
.required-visit-label input:focus-visible { outline: 2px solid var(--basalt); outline-offset: 2px; }
.required-visit-evidence { overflow-wrap: anywhere; color: var(--muted); font-size: 12px; }
.required-visit-evidence mark { padding-inline: 2px; border-radius: 2px; background: #ffe598; color: var(--basalt); }
.rule-notice { padding: 10px 12px; border-radius: 10px; background: #fff4cf; font-size: 12px; }
.review-error { display: grid; gap: 4px; justify-items: start; }
.missing-locations { display: grid; gap: 10px; padding: 12px; border-radius: 12px; background: #fcebe8; color: #8a2f24; }
.missing-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
.missing-row strong { flex: 1; min-width: 0; }
.location-button { flex: none; min-height: 32px; padding-inline: 10px; font-size: 12px; }
.location-editor, .located-row { display: grid; gap: 4px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; }
.location-editor { gap: 12px; }
.candidate-footer { display: grid; gap: 8px; margin-top: auto; padding: 12px 16px; border-top: 1px solid var(--line); }
.candidate-actions, .location-actions { display: flex; justify-content: flex-end; gap: 8px; }
.candidate-actions { flex-wrap: wrap; }
.candidate-actions .button { padding-inline: 10px; }
.analyze-button { border: 1px solid var(--line); }
</style>
