// 보드의 후보 선택, 조건 분석·수정과 일정 계산 상태를 관리합니다.
import { computed, ref, shallowRef, watch } from 'vue'
import { ApiError, requestMessage } from '../api'
import { updateBoardCard } from '../api/boards'
import {
  calculateItinerary, createCandidateSet, interpretConditions, setCandidateCondition, updateCondition, updateRequiredVisit,
} from '../api/candidates'

// 후보 순서나 캔버스 이동으로 바뀌는 버전은 해석·계산 입력에 포함하지 않습니다.
function planningKey(cards) {
  return JSON.stringify(cards.map(card => [card.cardId, card.category, card.nameDesc, card.placeId])
    .sort(([a], [b]) => a - b))
}

export function useBoardCandidates(board, { applySavedCard, redirectForBoardAccess, refreshCard, synchronizeBoard }) {
  const isOpen = ref(false)
  const selectedIds = shallowRef(new Set())
  const editLocation = shallowRef(null)
  const savedSet = shallowRef(null)
  const interpretation = shallowRef(null)
  const itinerary = shallowRef(null)
  const pending = ref('')
  const error = ref('')
  const reviewPending = ref(false)
  const reviewError = ref('')
  // null은 충돌 없음, 빈 배열은 서버가 조건 번호를 특정하지 못한 충돌입니다.
  const conflictIds = shallowRef(null)
  let reviewRun = 0
  const eligible = computed(() => board.value?.cards.filter(card => card.category !== '숙소') ?? [])
  const selectedCards = computed(() => eligible.value.filter(card => selectedIds.value.has(card.cardId)))
  const planningInput = computed(() => planningKey(selectedCards.value))
  const canReview = computed(() => isOpen.value && selectedCards.value.length > 0
    && !editLocation.value && !pending.value && !interpretation.value && !reviewPending.value)
  const canCalculate = computed(() => isOpen.value && Boolean(interpretation.value)
    && !editLocation.value && !pending.value && !reviewPending.value)

  // 협업 중 원본 카드가 바뀌어도 이미 계산한 초안은 그대로 확정할 수 있습니다.
  function invalidateReview() {
    conflictIds.value = null
    interpretation.value = null
    reviewError.value = ''
  }

  function backToConditions() {
    itinerary.value = null
  }

  function close() {
    reviewRun += 1
    isOpen.value = false
    selectedIds.value = new Set()
    editLocation.value = null
    savedSet.value = null
    itinerary.value = null
    invalidateReview()
    pending.value = ''
    error.value = ''
    reviewPending.value = false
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
    invalidateReview()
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

  // 같은 후보 묶음은 재사용하고, 이전 보드나 선택으로 받은 해석 결과는 버립니다.
  async function review() {
    if (!canReview.value) return
    const currentBoard = board.value
    const selection = selectedIds.value
    const cardIds = selectedCards.value.map(card => card.cardId)
    const input = planningInput.value
    const run = ++reviewRun
    const isCurrent = () => run === reviewRun && board.value === currentBoard
      && selectedIds.value === selection && planningInput.value === input
    reviewPending.value = true
    reviewError.value = ''
    error.value = ''
    try {
      let set = savedSet.value
      if (!set || planningKey(set.candidates) !== input) {
        set = await createCandidateSet(currentBoard.boardId, cardIds)
        if (!isCurrent()) return
        // 실시간 이벤트가 늦게 도착해도 화면과 다른 스냅샷으로 유료 분석을 시작하지 않습니다.
        if (planningKey(set.candidates) !== input) {
          await synchronizeBoard()
          if (run === reviewRun) reviewError.value = '카드가 변경됐어요. 최신 후보를 확인하고 다시 분석해 주세요.'
          return
        }
        savedSet.value = set
      }
      const result = await interpretConditions(set.candidateSetId)
      if (isCurrent()) interpretation.value = result
    } catch (cause) {
      if (!isCurrent() || await redirectForBoardAccess(cause) || !isCurrent()) return
      reviewError.value = requestMessage(cause)
      if (cause instanceof ApiError && cause.body.code === 'ERR_NOT_FOUND') savedSet.value = null
      if (cause instanceof ApiError && cause.body.code === 'ERR_INVALID_CANDIDATE') {
        try {
          await synchronizeBoard()
        } catch (refreshError) {
          if (isCurrent()) reviewError.value = requestMessage(refreshError)
        }
      }
    } finally {
      if (run === reviewRun) reviewPending.value = false
    }
  }

  function saveCondition(condition, changes) {
    return persistCondition(setId => condition.constraintId == null
      ? setCandidateCondition(setId, condition.cardId, condition.type, changes)
      : updateCondition(condition.constraintId, changes))
  }

  function saveRequiredVisit(cardId, enabled) {
    return persistCondition(setId => updateRequiredVisit(setId, cardId, enabled))
  }

  // 조건은 서버가 저장한 응답으로만 교체하고, 이전 후보 묶음의 응답은 버립니다.
  async function persistCondition(save) {
    const currentBoard = board.value
    const current = interpretation.value
    if (!current || pending.value || editLocation.value) return false
    pending.value = 'condition'
    error.value = ''
    try {
      const saved = await save(current.candidateSetId)
      if (current !== interpretation.value || board.value !== currentBoard) return false
      let constraints = current.constraints.map(condition => condition.constraintId === saved.constraintId ? saved : condition)
      if (saved.type === 'MUST_VISIT') {
        constraints = [...constraints.filter(condition => condition.type !== saved.type || condition.cardId !== saved.cardId), saved]
      } else if (!constraints.includes(saved)) {
        constraints = [...constraints, saved]
      }
      interpretation.value = { ...current, constraints }
      if (conflictIds.value?.includes(saved.constraintId) || conflictIds.value?.length === 0) {
        conflictIds.value = null
      }
      itinerary.value = null
      return true
    } catch (cause) {
      if (board.value !== currentBoard || await redirectForBoardAccess(cause)) return false
      if (cause instanceof ApiError && ['ERR_CANDIDATE_SET_STALE', 'ERR_NOT_FOUND'].includes(cause.body.code)) {
        invalidateReview()
        error.value = '후보 조건이 바뀌었어요. AI 조건을 다시 분석해 주세요.'
        if (cause.body.code === 'ERR_NOT_FOUND') savedSet.value = null
      } else {
        error.value = requestMessage(cause)
      }
      return false
    } finally {
      if (board.value === currentBoard) pending.value = ''
    }
  }

  // 확인한 조건을 사용해 새 초안을 계산하고, 후보가 바뀐 동안 도착한 결과는 버립니다.
  async function calculate() {
    if (!canCalculate.value) return
    const currentBoard = board.value
    const input = planningInput.value
    const current = interpretation.value
    const isCurrent = () => board.value === currentBoard && interpretation.value === current
      && planningInput.value === input
    pending.value = 'calculate'
    error.value = ''
    try {
      const result = await calculateItinerary(current.candidateSetId)
      if (isCurrent()) {
        conflictIds.value = null
        itinerary.value = result
      }
    } catch (cause) {
      if (!isCurrent() || await redirectForBoardAccess(cause) || !isCurrent()) return
      const code = cause instanceof ApiError ? cause.body.code : null
      if (cause?.status === 422 && code === 'ERR_NO_FEASIBLE_PLAN') {
        const ids = cause.body.constraintIds
        conflictIds.value = Array.isArray(ids) ? ids.filter(Number.isSafeInteger) : []
      } else if (['ERR_CANDIDATE_SET_STALE', 'ERR_ITINERARY_STALE', 'ERR_NOT_FOUND'].includes(code)) {
        invalidateReview()
        if (code === 'ERR_NOT_FOUND') savedSet.value = null
        error.value = '일정에 사용할 정보가 바뀌었어요. AI 조건을 다시 분석해 주세요.'
      } else if (code === 'ERR_ROUTING_UNAVAILABLE') {
        error.value = '장소 간 이동시간을 가져오지 못해 일정을 계산하지 못했어요.'
      } else {
        error.value = requestMessage(cause)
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
  watch(planningInput, invalidateReview)
  watch(board, close)

  return { isOpen, selectedIds, selectedCards, editLocation, interpretation, itinerary, pending, error,
    isReviewing: reviewPending, canReview, canCalculate, reviewError, conflictIds,
    open, close, toggle, startLocation, cancelLocation, saveLocation, review, calculate, backToConditions,
    saveCondition, saveRequiredVisit }
}
