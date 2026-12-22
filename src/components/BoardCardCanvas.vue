<script setup>
// 저장된 카드 좌표를 표시하고 드래그가 끝났을 때 최종 좌표를 전달합니다.
import { nextTick, ref, watch } from 'vue'
import { Panel, VueFlow, setupVueFlow } from '@xyflow/vue'
import '@xyflow/vue/base.css'
import { cardPosition } from '../utils/cardPositions'

const props = defineProps({
  cards: { type: Array, required: true },
  memberNames: { type: Map, required: true },
  editingId: { type: Number, default: null },
  formOpen: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  pendingMove: { type: Object, default: null },
  moveError: { type: String, default: '' },
  arrangementPreview: { type: Object, default: null },
  candidateIds: { type: Set, default: null },
})
const emit = defineEmits(['edit-card', 'move-card', 'delete-card', 'toggle-candidate'])

const { fitView, zoomIn, zoomOut } = setupVueFlow()
const nodes = ref([])
const initialViewport = { x: 16, y: 16, zoom: 1 }
const CARD_WIDTH = 220
const CARD_HEIGHT = 271
let dragStart = null

// 제안된 목적지와 이전 위치를 같은 캔버스 좌표계에 표시합니다.
function arrangementNodes(preview) {
  const cards = new Map(props.cards.map(card => [card.cardId, card]))
  const groups = new Map(preview.groups.map(group => [group.key, []]))
  const markers = []
  for (const item of preview.items) {
    const card = cards.get(item.cardId)
    if (!card) continue
    const key = (preview.axis === 'REGION' ? item.region : item.theme).key
    groups.get(key)?.push(item.to)
    markers.push({ id: `previous-${card.cardId}`, type: 'previous', position: item.from, zIndex: 0 })
    markers.push({
      id: String(card.cardId), type: 'travel', position: item.to, zIndex: 1,
      data: { card, author: props.memberNames.get(card.authorMemberId) ?? '알 수 없는 작성자', proposed: true },
    })
    cards.delete(item.cardId)
  }
  for (const [key, points] of groups) {
    if (!points.length) continue
    let { x: left, y: top } = points[0]
    let right = left
    let bottom = top
    for (const { x, y } of points) {
      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
    markers.push({
      id: `group-${key}`, type: 'group', position: { x: left - 10, y: top - 10 }, zIndex: -1,
      data: { key, width: right - left + CARD_WIDTH + 20, height: bottom - top + CARD_HEIGHT + 20 },
    })
  }
  props.cards.forEach((card, index) => {
    if (cards.has(card.cardId)) {
      markers.push({
        id: String(card.cardId), type: 'travel', position: cardPosition(card, index),
        data: { card, author: props.memberNames.get(card.authorMemberId) ?? '알 수 없는 작성자' },
      })
    }
  })
  return markers
}

// 서버 카드가 바뀌거나 이동 요청이 끝나면 확정된 위치를 캔버스에 반영합니다.
function syncNodes() {
  if (props.arrangementPreview) {
    nodes.value = arrangementNodes(props.arrangementPreview)
    return
  }
  const dragging = dragStart && nodes.value.find(node => node.id === String(dragStart.card.cardId))
  nodes.value = props.cards.map((card, index) => {
    if (dragging?.id === String(card.cardId)) return dragging
    return {
      id: String(card.cardId),
      type: 'travel',
      position: props.pendingMove?.cardId === card.cardId ? props.pendingMove.position : cardPosition(card, index),
      data: { card, author: props.memberNames.get(card.authorMemberId) ?? '알 수 없는 작성자' },
      zIndex: card.cardId === props.editingId ? 1 : 0,
    }
  })
}

watch(() => [props.cards.slice(), props.memberNames, props.pendingMove, props.editingId, props.arrangementPreview],
  syncNodes, { immediate: true })

watch(() => props.arrangementPreview, async () => {
  await nextTick()
  await fitView({ maxZoom: 1, padding: 0.16 })
})

function startMove({ node }) {
  dragStart = { card: node.data.card, position: { ...node.position } }
}

function finishMove({ node }) {
  const start = dragStart
  dragStart = null
  const posX = Math.round(node.position.x)
  const posY = Math.round(node.position.y)
  // 드래그 도중 받은 변경으로 저장 버전을 바꾸면 다른 사람의 위치를 덮어쓸 수 있습니다.
  if (start && (posX !== start.position.x || posY !== start.position.y)) {
    emit('move-card', start.card, { posX, posY })
  } else {
    syncNodes()
  }
}
</script>

<template>
  <section class="card-canvas" aria-label="보드 카드" :style="{ '--travel-card-width': `${CARD_WIDTH}px` }">
    <VueFlow
      v-model:nodes="nodes"
      :default-viewport="initialViewport"
      :nodes-draggable="!busy && !formOpen"
      :nodes-connectable="false"
      :elements-selectable="false"
      :delete-key-code="null"
      :zoom-on-double-click="false"
      :min-zoom="0.15"
      :max-zoom="2"
      disable-keyboard-a11y
      @node-drag-start="startMove"
      @node-drag-stop="finishMove"
    >
      <template #node-group="{ data }">
        <div class="arrangement-group" :class="{ unclassified: data.key === 'UNCLASSIFIED' }"
             :style="{ width: `${data.width}px`, height: `${data.height}px` }">
          <span>{{ data.key === 'UNCLASSIFIED' ? '미분류' : data.key }}</span>
        </div>
      </template>
      <template #node-previous>
        <div class="arrangement-previous" aria-hidden="true" />
      </template>
      <template #node-travel="{ data }">
        <article
          class="board-tile travel-card"
          :class="{ editing: data.card.cardId === editingId, proposed: data.proposed,
                    'selected-candidate': candidateIds?.has(data.card.cardId) }"
          @dblclick.stop="!candidateIds && emit('edit-card', data.card, $event.currentTarget.querySelector('.edit-card'))"
        >
          <template v-if="candidateIds">
            <span v-if="data.card.category === '숙소'" class="candidate-unavailable">숙소 · 선택 불가</span>
            <label v-else class="candidate-checkbox nodrag nopan" @dblclick.stop>
              <input
                type="checkbox"
                :checked="candidateIds.has(data.card.cardId)"
                :disabled="busy"
                :aria-label="`${data.card.nameDesc || data.card.category} 후보 선택`"
                @change="emit('toggle-candidate', data.card.cardId)"
              >
            </label>
          </template>
          <img v-if="data.card.imageUrl" class="card-photo" :src="data.card.imageUrl"
               alt="카드에 첨부한 이미지" draggable="false">
          <div v-else class="card-photo card-photo-placeholder">
            <span class="help">이미지 없음</span>
          </div>
          <div class="board-info">
            <h2>{{ data.card.nameDesc || data.card.category }}</h2>
            <div class="card-details">
              <small>
                <template v-if="data.card.nameDesc">{{ data.card.category }} · </template>{{ data.author }}
              </small>
              <div v-if="!arrangementPreview && !candidateIds" class="card-actions nodrag nopan" @dblclick.stop>
                <button
                  class="button quiet edit-card"
                  type="button"
                  :aria-label="`${data.card.nameDesc || data.card.category} 카드 수정`"
                  :disabled="busy || formOpen"
                  @click="emit('edit-card', data.card, $event.currentTarget)"
                >수정</button>
                <button
                  class="button quiet delete-card"
                  type="button"
                  aria-haspopup="dialog"
                  :aria-label="`${data.card.nameDesc || data.card.category} 카드 삭제`"
                  :disabled="busy || formOpen"
                  @click="emit('delete-card', data.card, $event.currentTarget)"
                >삭제</button>
              </div>
            </div>
          </div>
        </article>
      </template>
      <Panel v-if="moveError" position="top-center" class="canvas-feedback">
        <p class="form-error" role="alert">{{ moveError }}</p>
      </Panel>
      <Panel position="bottom-center" class="canvas-controls">
        <button class="button quiet" type="button" aria-label="축소" @click="zoomOut()">−</button>
        <button class="button quiet" type="button" aria-label="확대" @click="zoomIn()">+</button>
        <button class="button quiet" type="button" @click="fitView({ maxZoom: 1, padding: 0.15 })">전체 보기</button>
      </Panel>
    </VueFlow>
  </section>
</template>

<style scoped>
.card-canvas { min-width: 0; min-height: 0; --xy-background-color: transparent; }
.travel-card { position: relative; width: var(--travel-card-width); }
.travel-card.proposed { outline: 2px dashed #ad6800; outline-offset: -2px; }
.travel-card.selected-candidate { outline: 2px solid var(--basalt); outline-offset: -2px; }
.candidate-checkbox, .candidate-unavailable {
  position: absolute;
  z-index: 1;
  inset: 8px auto auto 8px;
  border-radius: 8px;
  background: var(--paper);
  box-shadow: var(--shadow);
}
/* 카드 드래그가 잠겨도 후보 체크박스는 클릭할 수 있어야 합니다. */
.candidate-checkbox { display: grid; width: 36px; height: 36px; place-items: center; pointer-events: auto; cursor: pointer; }
.candidate-checkbox input { width: 19px; height: 19px; margin: 0; accent-color: var(--basalt); cursor: inherit; }
.candidate-checkbox:focus-within { outline: 2px solid var(--basalt); outline-offset: 2px; }
.candidate-unavailable { padding: 4px 8px; color: var(--muted); font-size: 12px; }
.arrangement-previous {
  width: var(--travel-card-width);
  height: 271px;
  border: 2px dashed #9c8d85;
  border-radius: 16px;
  background: rgb(255 255 255 / 25%);
  pointer-events: none;
}
.arrangement-group {
  position: relative;
  border: 1px dashed #ad6800;
  border-radius: 20px;
  background: #fff4cf99;
  pointer-events: none;
}
.arrangement-group span {
  position: absolute;
  bottom: calc(100% + 4px);
  left: 5px;
  padding: 2px 8px;
  border-radius: 6px;
  background: #ffcb59;
  font-weight: 800;
  white-space: nowrap;
}
.arrangement-group.unclassified { border-color: #94857d; background: #e8dcd466; }
.arrangement-group.unclassified span { background: var(--line); }
.travel-card.editing { outline: 2px solid var(--basalt); outline-offset: 3px; }
.travel-card:hover h2 { text-decoration: none; }
.card-photo { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; background: var(--sky); }
.card-photo-placeholder { display: grid; place-items: center; }
.travel-card .board-info { grid-template-rows: 44px 28px; }
.travel-card h2 {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-height: 22px;
  white-space: pre-wrap;
}
.card-details { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.card-details small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-actions { display: flex; flex: none; gap: 2px; }
.card-actions .button { min-height: 28px; padding-inline: 4px; font-size: 12px; text-decoration: underline; }
.card-actions .delete-card { color: var(--error); }
.canvas-controls, .canvas-feedback { border-radius: 14px; background: var(--paper); box-shadow: var(--shadow); }
.canvas-controls { display: flex; align-items: center; padding: 3px; white-space: nowrap; }
.canvas-controls .button { min-height: 32px; padding-inline: 12px; }
.canvas-feedback { max-width: calc(100% - 24px); padding: 8px 14px; }

@media (max-width: 680px) {
  .card-canvas { height: 60dvh; }
}
</style>
