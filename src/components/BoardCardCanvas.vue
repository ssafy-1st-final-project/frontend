<script setup>
// 저장된 카드 좌표를 표시하고 드래그가 끝났을 때 최종 좌표를 전달합니다.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Panel, VueFlow, setupVueFlow } from '@xyflow/vue'
import '@xyflow/vue/base.css'
import MemberCursor from './MemberCursor.vue'
import { profileColor } from '../utils/profileColor'
import { cardPosition } from '../utils/cardPositions'

const props = defineProps({
  cards: { type: Array, required: true },
  tool: { type: String, required: true },
  myMemberId: { type: Number, required: true },
  cursors: { type: Map, required: true },
  members: { type: Map, required: true },
  editingId: { type: Number, default: null },
  openOnClick: { type: Boolean, default: false },
  formOpen: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
  pendingMove: { type: Object, default: null },
  moveError: { type: String, default: '' },
  arrangementPreview: { type: Object, default: null },
  candidateIds: { type: Set, default: null },
})
const emit = defineEmits(['edit-card', 'move-card', 'delete-card', 'toggle-candidate', 'cursor'])

const { fitView, zoomIn, zoomOut } = setupVueFlow()
const nodes = ref([])
const initialViewport = { x: 16, y: 16, zoom: 1 }
const CARD_WIDTH = 220
const CARD_HEIGHT = 271
let dragStart = null
const viewport = ref(initialViewport)
const pointer = ref(null)
let publishTimer
let heartbeat

// 각 화면의 이동·배율을 제외한 보드 좌표만 전송합니다.
function publishPointer() {
  if (!pointer.value) return
  const { x, y, zoom } = viewport.value
  emit('cursor', {
    x: Math.round((pointer.value.x - x) / zoom),
    y: Math.round((pointer.value.y - y) / zoom),
  })
}

function schedulePointer() {
  if (publishTimer || !pointer.value) return
  publishTimer = setTimeout(() => {
    publishTimer = null
    publishPointer()
  }, 40)
}

function trackPointer(event) {
  if (event.pointerType === 'touch' || event.target.closest('button, input, label, .vue-flow__panel, a')) {
    hidePointer()
    return
  }
  const rect = event.currentTarget.getBoundingClientRect()
  pointer.value = { x: event.clientX - rect.left, y: event.clientY - rect.top }
  schedulePointer()
}

function hidePointer() {
  if (pointer.value) emit('cursor', null)
  pointer.value = null
  clearTimeout(publishTimer)
  publishTimer = null
}

watch(viewport, schedulePointer)
onMounted(() => {
  heartbeat = setInterval(publishPointer, 3000)
  window.addEventListener('blur', hidePointer)
})
onBeforeUnmount(() => {
  hidePointer()
  clearInterval(heartbeat)
  window.removeEventListener('blur', hidePointer)
})

const visibleCursors = computed(() => {
  const { x, y, zoom } = viewport.value
  const visible = []
  for (const [id, position] of props.cursors) {
    const member = props.members.get(id)
    if (member && id !== props.myMemberId) {
      visible.push({ member, x: x + position.x * zoom, y: y + position.y * zoom })
    }
  }
  if (pointer.value && props.tool === 'select' && props.members.has(props.myMemberId)) {
    visible.push({ member: props.members.get(props.myMemberId), ...pointer.value })
  }
  return visible
})

function author(card) {
  return props.members.get(card.authorMemberId)?.nickname ?? '알 수 없는 작성자'
}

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
      data: { card, proposed: true },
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
        data: { card },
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
      data: { card },
      zIndex: card.cardId === props.editingId ? 1 : 0,
    }
  })
}

watch(() => [props.cards.slice(), props.pendingMove, props.editingId, props.arrangementPreview],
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
  <section class="card-canvas" aria-label="보드 카드" :class="{ selecting: tool === 'select' }"
           @pointermove.capture="trackPointer" @pointerleave="hidePointer" :style="{ '--travel-card-width': `${CARD_WIDTH}px` }">
    <VueFlow
      v-model:nodes="nodes"
      :default-viewport="initialViewport"
      :nodes-draggable="tool === 'select' && !busy && !formOpen"
      :pan-on-drag="tool === 'hand' ? true : [1, 2]"
      @viewport-change="viewport = $event"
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
          class="travel-card"
          :style="{ '--tilt': ['-2deg', '3deg', '-1deg'][data.card.cardId % 3] }"
          :class="{ editing: data.card.cardId === editingId, proposed: data.proposed,
                    'selected-candidate': candidateIds?.has(data.card.cardId) }"
          @click="openOnClick && emit('edit-card', data.card, $event.currentTarget.querySelector('.edit-card'))"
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
          <span class="author-badge" :title="author(data.card)" :aria-label="`작성자 ${author(data.card)}`"
                :style="{ background: profileColor(members.get(data.card.authorMemberId)?.profileColor) }">
            {{ [...author(data.card)][0] }}
          </span>
          <div class="card-photo" :class="{ 'card-photo-placeholder': !data.card.imageUrl }">
            <img v-if="data.card.imageUrl" :src="data.card.imageUrl" alt="카드에 첨부한 이미지" draggable="false">
            <span>{{ data.card.imageUrl ? '스크린샷' : '이미지 없음' }}</span>
          </div>
          <div class="board-info">
            <h2>{{ data.card.nameDesc || data.card.placeName || data.card.category }}</h2>
            <div class="card-details">
              <strong>{{ data.card.category }}</strong>
              <template v-if="data.card.placeName">
                <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true">
                  <path d="M6 13S1 8 1 5a5 5 0 1 1 10 0c0 3-5 8-5 8Z" fill="currentColor" />
                  <circle cx="6" cy="5" r="1.8" fill="white" />
                </svg>
                <span :title="data.card.placeAddress">{{ data.card.placeAddress?.match(/[^ ]+[읍면동](?= |$)/)?.[0] || data.card.placeName }}</span>
              </template>
              <div v-if="!arrangementPreview && !candidateIds" class="card-actions nodrag nopan" @dblclick.stop>
                <button
                  class="button quiet edit-card"
                  type="button"
                  :aria-label="`${data.card.nameDesc || data.card.category} 카드 수정`"
                  :disabled="busy || (formOpen && !editingId && !openOnClick)"
                  @click.stop="emit('edit-card', data.card, $event.currentTarget)"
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
      <Panel v-if="$slots.tools" position="bottom-center" class="canvas-toolbar"><slot name="tools" /></Panel>
      <Panel position="bottom-right" class="canvas-controls">
        <button class="button quiet" type="button" aria-label="축소" @click="zoomOut()">−</button>
        <output aria-label="배율">{{ Math.round(viewport.zoom * 100) }}%</output>
        <button class="button quiet" type="button" aria-label="확대" @click="zoomIn()">+</button>
        <button class="button quiet" type="button" @click="fitView({ maxZoom: 1, padding: 0.15 })">맞춤</button>
      </Panel>
    </VueFlow>
    <div v-if="$slots.empty" class="empty-overlay"><slot name="empty" /></div>
    <MemberCursor v-for="cursor in visibleCursors" :key="cursor.member.memberId" class="canvas-cursor"
                  :class="{ 'remote-cursor': cursor.member.memberId !== props.myMemberId }"
                  :name="cursor.member.nickname" :color="cursor.member.profileColor"
                  :style="{ transform: `translate(${cursor.x}px, ${cursor.y}px)` }" />
  </section>
</template>

<style scoped>
.card-canvas { position: relative; min-width: 0; min-height: 0; overflow: hidden; container-type: inline-size; --xy-background-color: transparent; }
.empty-overlay { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
.canvas-cursor { position: absolute; left: 0; top: 0; z-index: 4; }
.canvas-cursor.remote-cursor { transition: transform 40ms linear; }
.selecting :deep(.vue-flow__pane::before), .selecting :deep(.vue-flow__node) { cursor: none; }
.travel-card {
  position: relative;
  width: var(--travel-card-width);
  padding: 11px 11px 13px;
  border-radius: 8px;
  background: var(--paper);
  box-shadow: 0 1px 3px #35292b24, 0 7px 16px #35292b16;
  transform: rotate(var(--tilt));
  pointer-events: auto;
}
.author-badge {
  position: absolute; top: -8px; right: 12px; z-index: 1;
  display: grid; place-items: center; width: 30px; height: 30px;
  border: 3px solid white; border-radius: 50%; color: white; font-weight: 800;
}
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
.card-photo { position: relative; display: grid; place-items: end; width: 100%; aspect-ratio: 1.38; overflow: hidden; border-radius: 4px; background: var(--sky); }
.card-photo img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: contain; }
.card-photo-placeholder { background: linear-gradient(160deg, #ffb27a, #ee7563 52%, #625e94); }
.card-photo span { position: relative; margin: 6px; padding: 1px 5px; border-radius: 4px; color: white; background: #35292b75; font-size: 11px; }
.travel-card .board-info { display: grid; gap: 8px; padding: 9px 0 0; }
.travel-card h2 {
  display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
  min-height: 44px; line-height: 22px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 17px;
}
.card-details { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 13px; color: var(--muted); }
.card-details strong, .card-details svg { flex: none; }
.card-details strong { color: var(--basalt); }
.card-details span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.card-actions {
  position: absolute; right: 16px; top: 102px; display: flex; gap: 2px; padding: 2px;
  border-radius: 8px; background: white; opacity: 0; pointer-events: none;
}
.travel-card:hover .card-actions, .travel-card:focus-within .card-actions { opacity: 1; pointer-events: auto; }
.card-actions .button { min-height: 30px; padding-inline: 7px; font-size: 12px; }
.card-actions .delete-card { color: var(--error); }
.canvas-toolbar { width: max-content; max-width: calc(100% - 16px); }
.canvas-controls, .canvas-feedback { border-radius: 14px; background: var(--paper); box-shadow: var(--shadow); }
.canvas-controls { display: flex; align-items: center; padding: 3px; white-space: nowrap; }
.canvas-controls .button { min-height: 32px; padding-inline: 9px; }
.canvas-controls output { min-width: 37px; text-align: center; font-size: 12px; }
@container (max-width: 760px) { .canvas-controls { bottom: 60px; } }
.canvas-feedback { max-width: calc(100% - 24px); padding: 8px 14px; }

@container (max-width: 325px) { .canvas-controls { bottom: 106px; } }

@media (max-width: 680px) {
  .card-canvas { height: 60dvh; }
}
</style>
