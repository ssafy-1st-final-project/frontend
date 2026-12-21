// 보드의 후보 선택과 위치 수정, 후보 묶음 저장을 관리합니다.
import { computed, ref, shallowRef, watch } from 'vue'
import { ApiError, requestMessage } from '../api'
import { updateBoardCard } from '../api/boards'
import { createCandidateSet } from '../api/candidates'

export function useBoardCandidates(board, { applySavedCard, redirectForBoardAccess, refreshCard, synchronizeBoard }) {
  const isOpen = ref(false)
  const selectedIds = shallowRef(new Set())
  const editLocation = shallowRef(null)
  const savedSet = shallowRef(null)
  const pending = ref('')
  const error = ref('')
  const eligible = computed(() => board.value?.cards.filter(card => card.category !== '숙소') ?? [])
  const selectedCards = computed(() => eligible.value.filter(card => selectedIds.value.has(card.cardId)))

  function close() {
    isOpen.value = false
    selectedIds.value = new Set()
    editLocation.value = null
    savedSet.value = null
    pending.value = ''
    error.value = ''
  }

  function open() {
    isOpen.value = true
  }

  function cancelLocation() {
    editLocation.value = null
    error.value = ''
  }

  function updateSelection(ids) {
    selectedIds.value = ids
    savedSet.value = null
    if (editLocation.value && !ids.has(editLocation.value.cardId)) cancelLocation()
  }

  function toggle(cardId) {
    if (pending.value || !eligible.value.some(card => card.cardId === cardId)) return
    const ids = new Set(selectedIds.value)
    if (ids.has(cardId)) ids.delete(cardId)
    else ids.add(cardId)
    error.value = ''
    updateSelection(ids)
  }

  function startLocation(card) {
    if (pending.value || !selectedIds.value.has(card.cardId) || card.placeId != null) return
    error.value = ''
    editLocation.value = card
  }

  // 편집을 열 때의 카드 버전으로 위치만 갱신해 다른 사람의 편집을 보존합니다.
  async function saveLocation(placeId) {
    const currentBoard = board.value
    const card = editLocation.value
    if (!currentBoard || !card || placeId == null || pending.value) return
    pending.value = 'location'
    error.value = ''
    try {
      const saved = await updateBoardCard(card.cardId, { version: card.version, placeId })
      if (board.value !== currentBoard) return
      applySavedCard(currentBoard, saved)
      cancelLocation()
    } catch (cause) {
      if (board.value !== currentBoard || await redirectForBoardAccess(cause)) return
      error.value = requestMessage(cause)
      if (cause instanceof ApiError && [404, 409].includes(cause.status)) {
        try {
          const latest = await refreshCard(currentBoard, card.cardId)
          if (board.value !== currentBoard) return
          editLocation.value = latest && latest.category !== '숙소' && latest.placeId == null ? latest : null
          error.value = editLocation.value
            ? '다른 변경이 있었어요. 최신 카드에서 장소를 다시 선택해 주세요.'
            : '카드가 변경됐어요. 최신 후보 목록을 확인해 주세요.'
        } catch (refreshError) {
          if (board.value !== currentBoard || await redirectForBoardAccess(refreshError)) return
          error.value = requestMessage(refreshError)
        }
      }
    } finally {
      if (board.value === currentBoard) pending.value = ''
    }
  }

  // 위치가 없는 카드도 포함하며, 저장 응답이 돌아오는 동안 후보가 바뀌면 다시 확인을 받습니다.
  async function save() {
    const currentBoard = board.value
    const ids = selectedCards.value.map(card => card.cardId)
    if (!currentBoard || !ids.length || pending.value || editLocation.value || savedSet.value) return
    pending.value = 'set'
    error.value = ''
    try {
      const result = await createCandidateSet(currentBoard.boardId, ids)
      if (board.value !== currentBoard) return
      if (result.cardIds.length === selectedCards.value.length && result.cardIds.every(id => selectedIds.value.has(id))) {
        savedSet.value = result
      } else {
        error.value = '저장하는 동안 후보가 바뀌었어요. 목록을 확인하고 다시 저장해 주세요.'
      }
    } catch (cause) {
      if (board.value !== currentBoard || await redirectForBoardAccess(cause)) return
      error.value = requestMessage(cause)
      if (cause instanceof ApiError && cause.body.code === 'ERR_INVALID_CANDIDATE') {
        try {
          await synchronizeBoard()
        } catch (refreshError) {
          if (board.value === currentBoard) error.value = requestMessage(refreshError)
        }
      }
    } finally {
      if (board.value === currentBoard) pending.value = ''
    }
  }

  // 실시간 삭제나 숙소 카테고리 변경을 선택 목록에 반영합니다.
  watch(eligible, cards => {
    if (!isOpen.value) return
    const ids = new Set(cards.filter(card => selectedIds.value.has(card.cardId)).map(card => card.cardId))
    if (ids.size !== selectedIds.value.size) updateSelection(ids)
  })
  watch(board, close)

  return { isOpen, selectedIds, selectedCards, editLocation, savedSet, pending, error,
    open, close, toggle, startLocation, cancelLocation, saveLocation, save }
}
