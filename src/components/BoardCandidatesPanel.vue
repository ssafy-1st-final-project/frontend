<script setup>
// 선택한 후보, 위치 누락과 후보 묶음 저장 상태를 표시합니다.
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import CardPlacePicker from './CardPlacePicker.vue'

const props = defineProps({
  cards: { type: Array, required: true },
  editLocation: { type: Object, default: null },
  savedSet: { type: Object, default: null },
  pending: { type: String, default: '' },
  error: { type: String, default: '' },
})
const emit = defineEmits(['edit-location', 'save-location', 'cancel-location', 'save', 'close'])
const heading = useTemplateRef('heading')
const place = ref(null)
const missing = computed(() => props.cards.filter(card => card.placeId == null))
const otherCards = computed(() => props.cards.filter(card => card.placeId != null))
// 이름 뒤에 붙은 메모를 빼고 이름으로 검색을 시작합니다.
const initialKeyword = computed(() => (props.editLocation?.nameDesc ?? '').trim().split(/[,\n]/, 1)[0].trim())

watch(() => props.editLocation, async (card, previous) => {
  place.value = null
  if (card || !previous) return
  await nextTick()
  heading.value?.focus()
})

onMounted(() => heading.value?.focus())
</script>

<template>
  <aside id="board-candidates-panel" class="candidate-panel" aria-labelledby="candidate-heading">
    <div class="candidate-body">
      <header>
        <h2 id="candidate-heading" ref="heading" tabindex="-1" aria-live="polite">후보 {{ cards.length }}곳</h2>
        <p class="help">일정에 넣을 카드를 고르세요. 숙소 카드는 선택할 수 없어요.</p>
      </header>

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

      <ul v-if="otherCards.length" class="candidate-list" aria-label="위치를 지정한 후보">
        <li v-for="card in otherCards" :key="card.cardId" class="located-row">
          <strong>{{ card.nameDesc || card.category }}</strong>
          <span class="help">{{ card.placeName || '위치 지정됨' }}</span>
        </li>
      </ul>
    </div>

    <footer class="candidate-footer">
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <p v-if="savedSet" class="help" role="status">후보 {{ savedSet.cardIds.length }}장을 저장했어요.</p>
      <div class="candidate-actions">
        <button class="button quiet" type="button" :disabled="Boolean(pending)" @click="emit('close')">보드로</button>
        <button
          class="button primary"
          type="button"
          :disabled="!cards.length || Boolean(pending || editLocation || savedSet)"
          @click="emit('save')"
        >{{ pending === 'set' ? '저장 중…' : '후보 묶음 저장' }}</button>
      </div>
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
.missing-locations { display: grid; gap: 10px; padding: 12px; border-radius: 12px; background: #fcebe8; color: #8a2f24; }
.missing-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
.missing-row strong { flex: 1; min-width: 0; }
.location-button { flex: none; min-height: 32px; padding-inline: 10px; font-size: 12px; }
.location-editor, .located-row { display: grid; gap: 4px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; }
.location-editor { gap: 12px; }
.candidate-footer { display: grid; gap: 8px; margin-top: auto; padding: 12px 16px; border-top: 1px solid var(--line); }
.candidate-actions, .location-actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
