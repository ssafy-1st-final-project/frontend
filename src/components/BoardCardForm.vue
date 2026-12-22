<script setup>
// 카드 이미지 미리보기와 카테고리·메모·위치 입력을 표시합니다.
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import CardPlacePicker from './CardPlacePicker.vue'

const props = defineProps({
  card: { type: Object, default: null },
  isSaving: { type: Boolean, default: false },
  needsReload: { type: Boolean, default: false },
  imagePreview: { type: String, default: '' },
  imageError: { type: String, default: '' },
  fieldErrors: { type: Object, required: true },
  saveError: { type: String, default: '' },
})
const emit = defineEmits(['submit', 'cancel', 'clear-error', 'choose-image', 'remove-image', 'reload'])

const CATEGORIES = ['관광지', '음식·카페', '체험', '쇼핑', '숙소', '기타']
const MAX_MEMO_LENGTH = 500
const category = ref(props.card?.category ?? '')
const nameDesc = ref(props.card?.nameDesc ?? '')
// 저장된 장소를 검색 결과와 같은 형태로 복원합니다.
const place = ref(props.card?.placeId == null ? null : {
  placeId: props.card.placeId,
  name: props.card.placeName ?? '저장된 장소',
  address: props.card.placeAddress,
  openingHours: props.card.openingHours,
})
const hasSubmitted = ref(false)
const categoryGroup = useTemplateRef('categoryGroup')
const memoInput = useTemplateRef('memoInput')
const chooseImageButton = useTemplateRef('chooseImageButton')

const memo = computed(() => nameDesc.value.trim())
const isMemoTooLong = computed(() => [...memo.value].length > MAX_MEMO_LENGTH)
const categoryError = computed(() => props.fieldErrors.category
  || (hasSubmitted.value && !category.value ? '카테고리를 골라야 저장됩니다.' : ''))
const memoError = computed(() => props.fieldErrors.nameDesc
  || (isMemoTooLong.value ? '이름과 메모를 500자 이하로 입력해 주세요.' : ''))

function focusCategory() {
  const group = categoryGroup.value
  const radio = group?.querySelector('input:checked') ?? group?.querySelector('input')
  radio?.focus()
}

// 수정할 때는 달라진 필드만 보내고, 지운 메모와 장소는 null을 보냅니다.
function submit() {
  if (props.isSaving || props.needsReload) return
  hasSubmitted.value = true
  if (!category.value) {
    focusCategory()
    return
  }
  if (isMemoTooLong.value) {
    memoInput.value?.focus()
    return
  }
  const draft = {}
  const placeId = place.value?.placeId ?? null
  if (category.value !== props.card?.category) draft.category = category.value
  if (memo.value !== (props.card?.nameDesc ?? '').trim()) draft.nameDesc = memo.value || null
  if (placeId !== (props.card?.placeId ?? null)) draft.placeId = placeId
  emit('submit', draft)
}

function cancel() {
  if (!props.isSaving) emit('cancel')
}

async function removeImage() {
  emit('remove-image')
  await nextTick()
  chooseImageButton.value?.focus()
}

watch(() => props.fieldErrors, (errors) => {
  if (errors.category) focusCategory()
  else if (errors.nameDesc) memoInput.value?.focus()
}, { flush: 'post' })

onMounted(focusCategory)
</script>

<template>
  <aside id="board-card-entry" class="card-panel" aria-labelledby="card-panel-title">
    <form :aria-busy="isSaving" novalidate @submit.prevent="submit" @keydown.esc.stop="cancel">
      <header class="card-panel-header">
        <h2 id="card-panel-title">{{ card ? '카드 수정' : '카드 추가' }}</h2>
      </header>
      <div class="card-panel-body">
        <section class="card-image-field" aria-labelledby="card-image-label">
          <div class="card-image-actions">
            <h3 id="card-image-label">이미지 <span class="optional">선택</span></h3>
            <button
              ref="chooseImageButton"
              type="button"
              class="button quiet"
              :disabled="isSaving"
              :aria-describedby="imageError ? 'card-image-error' : undefined"
              @click="emit('choose-image')"
            >{{ imagePreview ? '바꾸기' : '이미지 선택' }}</button>
            <button
              v-if="imagePreview"
              type="button"
              class="button quiet"
              :disabled="isSaving"
              @click="removeImage"
            >제거</button>
          </div>
          <img v-if="imagePreview" class="card-image-preview" :src="imagePreview" alt="선택한 이미지 미리보기">
          <p v-if="imageError" id="card-image-error" class="form-error" role="alert">{{ imageError }}</p>
        </section>

        <fieldset ref="categoryGroup" class="category-group" :disabled="isSaving">
          <legend>카테고리 <span class="required" aria-hidden="true">*</span></legend>
          <div class="category-options" :class="{ invalid: categoryError }">
            <label v-for="option in CATEGORIES" :key="option" class="category-option">
              <input
                v-model="category"
                class="visually-hidden"
                name="card-category"
                type="radio"
                :value="option"
                required
                :aria-invalid="Boolean(categoryError)"
                :aria-describedby="categoryError ? 'card-category-error' : undefined"
                @change="emit('clear-error', 'category')"
              >
              <span>{{ option }}</span>
            </label>
          </div>
          <p v-if="categoryError" id="card-category-error" class="form-error" role="alert">{{ categoryError }}</p>
        </fieldset>

        <div class="field">
          <label for="card-memo">이름과 메모 <span class="optional">선택</span></label>
          <textarea
            id="card-memo"
            ref="memoInput"
            v-model="nameDesc"
            rows="3"
            placeholder="성산 근처 바다 보이는 카페, 저녁에"
            :disabled="isSaving"
            :aria-invalid="Boolean(memoError)"
            :aria-describedby="memoError ? 'card-memo-error' : 'card-memo-help'"
            @input="emit('clear-error', 'nameDesc')"
          ></textarea>
          <p v-if="memoError" id="card-memo-error" class="form-error" role="alert">{{ memoError }}</p>
          <p v-else id="card-memo-help" class="help">지역 이름을 적으면 AI가 권역을 정할 때 참고해요.</p>
        </div>

        <CardPlacePicker
          v-model="place"
          :disabled="isSaving"
          :selection-error="fieldErrors.placeId"
          @update:model-value="emit('clear-error', 'placeId')"
        />
      </div>
      <footer class="card-panel-footer">
        <p v-if="saveError" class="form-error" role="alert">{{ saveError }}</p>
        <div class="card-panel-actions">
          <button type="button" class="button quiet" :disabled="isSaving" @click="cancel">취소</button>
          <button v-if="needsReload" type="button" class="button primary" :disabled="isSaving" @click="emit('reload')">
            최신 카드 불러오기
          </button>
          <button v-else type="submit" class="button primary" :disabled="isSaving">{{ isSaving ? '저장 중…' : '저장' }}</button>
        </div>
      </footer>
    </form>
  </aside>
</template>

<style scoped>
.card-panel {
  min-height: 0;
  min-width: 0;
  border-radius: 16px;
  background: var(--paper);
  box-shadow: var(--shadow);
  overflow: hidden;
}
.card-panel form { height: 100%; display: flex; flex-direction: column; }
.card-panel-header { padding: 12px 16px 6px; }
.card-panel-header h2 { font-size: 17px; font-weight: 800; }
.card-panel-body { display: grid; align-content: start; gap: 12px; flex: 1; min-height: 0; overflow-y: auto; padding-inline: 16px; }
.card-image-field { min-width: 0; }
.card-image-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.card-image-actions h3 { flex: 1; margin: 0; font-size: 13px; font-weight: 800; }
.card-image-actions .button { min-height: 30px; padding-inline: 6px; font-size: 12px; text-decoration: underline; }
.card-image-preview {
  display: block;
  width: 100%;
  height: clamp(116px, 19vh, 168px);
  margin-top: 6px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--sky);
  object-fit: contain;
}
.card-image-field .form-error { margin-top: 6px; }
.category-group { min-width: 0; margin: 0; padding: 0; border: 0; }
.category-group legend { margin-bottom: 8px; padding: 0; font-size: 13px; font-weight: 800; }
.required { color: var(--error); }
.optional { color: var(--muted); font-weight: 400; }
.category-options { display: flex; flex-wrap: wrap; gap: 6px; border-radius: 10px; }
.category-options.invalid { outline: 1px solid var(--error); outline-offset: 4px; }
.category-option { position: relative; }
.category-option span {
  display: block;
  padding: 7px 13px;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
}
.category-option input:not(:disabled) + span { cursor: pointer; }
.category-option input:checked + span { border-color: var(--basalt); background: var(--basalt); color: var(--paper); }
.category-option input:focus-visible + span { outline: 2px solid var(--basalt); outline-offset: 2px; }
.category-group .form-error { margin-top: 9px; }
.field textarea {
  display: block;
  width: 100%;
  min-height: 72px;
  resize: vertical;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--paper);
  color: inherit;
  font: inherit;
}
.field textarea[aria-invalid='true'] { border-color: var(--error); }
.card-panel-footer { flex: none; padding-inline: 16px; border-top: 1px solid var(--line); }
.card-panel-footer .form-error { margin-bottom: 8px; overflow-wrap: anywhere; }
.card-panel-actions { display: flex; justify-content: flex-end; align-items: center; gap: 6px; }

@media (max-width: 680px) {
  .card-panel { grid-row: 1; }
  .card-panel form { height: auto; }
}
</style>
