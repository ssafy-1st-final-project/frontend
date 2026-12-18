<script setup>
// 저장된 카드 좌표를 표시하고 드래그가 끝났을 때 최종 좌표를 전달합니다.
import { ref, watch } from 'vue'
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
})
const emit = defineEmits(['edit-card', 'move-card', 'delete-card'])

const { fitView, zoomIn, zoomOut } = setupVueFlow()
const nodes = ref([])
const initialViewport = { x: 16, y: 16, zoom: 1 }
let dragStart = null

// 서버 카드가 바뀌거나 이동 요청이 끝나면 확정된 위치를 캔버스에 반영합니다.
function syncNodes() {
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

watch(() => [props.cards.slice(), props.memberNames, props.pendingMove, props.editingId], syncNodes, { immediate: true })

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
  <section class="card-canvas" aria-label="보드 카드">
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
      <template #node-travel="{ data }">
        <article
          class="board-tile travel-card"
          :class="{ editing: data.card.cardId === editingId }"
          @dblclick.stop="emit('edit-card', data.card, $event.currentTarget.querySelector('.edit-card'))"
        >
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
              <div class="card-actions nodrag nopan" @dblclick.stop>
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
      <Panel v-if="pendingMove || moveError" position="top-center" class="canvas-feedback">
        <p v-if="moveError" class="form-error" role="alert">{{ moveError }}</p>
        <p v-else class="help" role="status">위치를 저장하는 중이에요.</p>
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
.card-canvas { min-width: 0; min-height: 0; }
.travel-card { width: 220px; }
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
