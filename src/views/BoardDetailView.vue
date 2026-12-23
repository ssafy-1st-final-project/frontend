<script setup>
// 보드 상세를 열고 HTTP 저장과 WebSocket 이벤트로 카드·멤버를 갱신합니다.
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import { useRouter } from "vue-router";
import { ApiError, requestMessage } from "../api";
import { applyArrangement, previewArrangement } from "../api/arrangements";
import {
  createBoardCard,
  deleteBoardCard,
  requestBoard,
  updateBoardCard,
  uploadBoardImage,
} from "../api/boards";
import { profileColor } from "../utils/profileColor";
import BoardToolIcon from "../components/BoardToolIcon.vue";
import BoardCardCanvas from "../components/BoardCardCanvas.vue";
import BoardArrangementPanel from "../components/BoardArrangementPanel.vue";
import BoardCandidatesPanel from "../components/BoardCandidatesPanel.vue";
import BoardItinerariesPanel from "../components/BoardItinerariesPanel.vue";
import BoardCardForm from "../components/BoardCardForm.vue";
import BoardInviteShare from "../components/BoardInviteShare.vue";
import BrandMark from "../components/BrandMark.vue";
import { useBoardSubscription } from "../composables/useBoardSubscription";
import { useBoardCandidates } from "../composables/useBoardCandidates";
import { useSession } from "../stores/session";
import { cardPosition, nextCardPosition } from "../utils/cardPositions";

const props = defineProps({
  boardId: { type: String, required: true },
});

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const IMAGE_EXTENSION = /\.(png|jpe?g|webp)$/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const canvasTool = ref("select");
const CONNECTION_LABELS = {
  connecting: "연결 중",
  connected: "실시간",
  reconnecting: "재연결 중",
};
const router = useRouter();
const session = useSession();
const board = ref(null);
const status = ref("loading");
const retries = ref(0);
const isCardFormOpen = ref(false);
const isSavingCard = ref(false);
const editingCard = shallowRef(null);
const needsCardReload = ref(false);
const pendingMove = shallowRef(null);
const moveError = ref("");
const cardFieldErrors = ref({});
const cardSaveError = ref("");
const cardNotice = ref("");
const isArrangementOpen = ref(false);
const arrangementAxis = ref("REGION");
const arrangementPreview = shallowRef(null);
let previousArrangement = null;
const arrangementPending = ref("");
const arrangementError = ref("");
const arrangementNotice = ref("");
const arrangeButton = useTemplateRef("arrangeButton");
const candidateButton = useTemplateRef("candidateButton");
const historyButton = useTemplateRef("historyButton");
const isHistoryOpen = ref(false);
const deleteDialog = useTemplateRef("deleteDialog");
const cardToDelete = shallowRef(null);
const isDeletingCard = ref(false);
const cardDeleteError = ref("");
// 현재 보드에서 삭제를 확인한 카드는 먼저 시작된 조회나 지연된 카드 응답에서도 제외합니다.
const deletedCardIds = new Set();
let deleteTrigger = null;
// 편집 중에만 미리보기를 유지하고, 업로드 성공 뒤에는 재시도에 쓸 이미지 ID를 보관합니다.
const cardImage = shallowRef(null);
const isImageRemoved = ref(false);
const imageError = ref("");
const imageInput = useTemplateRef("imageInput");
const addCardButton = useTemplateRef("addCardButton");
let editTrigger = null;

const travelPeriod = computed(() => {
  if (!board.value) return "";
  const { startDate, endDate } = board.value;
  return startDate === endDate ? startDate : `${startDate} ~ ${endDate}`;
});
const members = computed(
  () =>
    new Map(board.value?.members.map((member) => [member.memberId, member])),
);
const formImagePreview = computed(
  () =>
    cardImage.value?.preview ??
    (isImageRemoved.value ? "" : (editingCard.value?.imageUrl ?? "")),
);
const subscribedBoardId = computed(() =>
  session.account && status.value === "ready" ? board.value?.boardId : null,
);
const {
  isOpen: isCandidatesOpen,
  selectedIds: candidateIds,
  selectedCards: candidateCards,
  editLocation: candidateLocation,
  interpretation: candidateInterpretation,
  conflictIds: candidateConflictIds,
  itinerary: candidateItinerary,
  pending: candidatePending,
  error: candidateError,
  isReviewing: isReviewingCandidates,
  canReview: canReviewCandidates,
  canCalculate: canCalculateItinerary,
  reviewError: candidateReviewError,
  ...candidateActions
} = useBoardCandidates(board, {
  applySavedCard,
  redirectForBoardAccess,
  refreshCard,
  synchronizeBoard,
});
const isItineraryOpen = computed(
  () => isHistoryOpen.value || Boolean(candidateItinerary.value),
);
const isPlanningOpen = computed(
  () => isCandidatesOpen.value || isHistoryOpen.value,
);
const canOpenCandidates = computed(
  () =>
    !isArrangementOpen.value &&
    !isCardFormOpen.value &&
    !isSavingCard.value &&
    !cardToDelete.value,
);
const { connectionStatus, cursors, sendCursor } = useBoardSubscription(
  subscribedBoardId,
  {
    onCard: (card) => applySavedCard(board.value, card),
    onCardsMoved: applyArrangementEvent,
    onCardDeleted: (cardId) => applyCardDeletion(board.value, cardId),
    onBoardDeleted: exitDeletedBoard,
    onMember: addJoinedMember,
    syncBoard: synchronizeBoard,
  },
);

function openCandidates() {
  if (canOpenCandidates.value) candidateActions.open();
}

// 이력은 현재 카드가 전부 삭제된 보드에서도 열 수 있습니다.
function openHistory() {
  candidateActions.close();
  isHistoryOpen.value = true;
}

async function closePlanning() {
  const fromHistory = isHistoryOpen.value;
  isHistoryOpen.value = false;
  candidateActions.close();
  await nextTick();
  const trigger = fromHistory
    ? historyButton.value
    : (candidateButton.value ?? historyButton.value);
  trigger?.focus();
}

// 카드 입력을 열고 이전 입력에서 표시한 안내를 비웁니다.
function openCardForm() {
  if (isPlanningOpen.value) return;
  cardFieldErrors.value = {};
  cardSaveError.value = "";
  cardNotice.value = "";
  imageError.value = "";
  moveError.value = "";
  needsCardReload.value = false;
  isCardFormOpen.value = true;
}

function editCard(card, trigger) {
  if (isHistoryOpen.value) isHistoryOpen.value = false;
  if (
    (isCardFormOpen.value && !editingCard.value) ||
    isSavingCard.value ||
    isArrangementOpen.value ||
    isPlanningOpen.value
  )
    return;
  if (editingCard.value?.cardId === card.cardId) return;
  clearCardImage();
  editingCard.value = card;
  editTrigger = trigger;
  openCardForm();
}

// 삭제할 카드를 확인창에 표시하고 취소 버튼에 먼저 포커스를 둡니다.
async function confirmCardDeletion(card, trigger) {
  if (cardToDelete.value || isCardFormOpen.value || isSavingCard.value) return;
  cardToDelete.value = card;
  deleteTrigger = trigger;
  cardDeleteError.value = "";
  await nextTick();
  if (cardToDelete.value === card) deleteDialog.value?.showModal();
}

function cancelCardDeletion() {
  if (isDeletingCard.value) return;
  deleteDialog.value?.close();
  cardToDelete.value = null;
  deleteTrigger?.focus();
  deleteTrigger = null;
}

// 서버가 삭제를 확인한 뒤 캔버스에서 해당 카드만 제거합니다.
async function submitCardDeletion() {
  const currentBoard = board.value;
  const cardId = cardToDelete.value?.cardId;
  if (!currentBoard || cardId == null || isDeletingCard.value) return;

  isDeletingCard.value = true;
  cardDeleteError.value = "";
  cardNotice.value = "";
  let alreadyDeleted = false;
  try {
    await deleteBoardCard(cardId);
  } catch (error) {
    if (board.value !== currentBoard || (await redirectForBoardAccess(error)))
      return;
    alreadyDeleted =
      error instanceof ApiError &&
      error.status === 404 &&
      error.body.code === "ERR_NOT_FOUND";
    if (!alreadyDeleted) {
      cardDeleteError.value =
        error instanceof ApiError && error.status < 500
          ? requestMessage(error)
          : "카드를 삭제하지 못했어요. 다시 시도해 주세요.";
      return;
    }
  } finally {
    if (board.value === currentBoard) isDeletingCard.value = false;
  }

  if (board.value !== currentBoard) return;
  applyCardDeletion(currentBoard, cardId);
  cardNotice.value = alreadyDeleted
    ? "이미 삭제된 카드예요."
    : "카드를 삭제했어요.";
  deleteDialog.value?.close();
  cardToDelete.value = null;
  deleteTrigger = null;
  await nextTick();
  if (board.value === currentBoard) addCardButton.value?.focus();
}

function dismissDetail(event) {
  if (isHistoryOpen.value && !event.target.closest(".itinerary-panel, .travel-card")) {
    isHistoryOpen.value = false;
  }
  if (
    editingCard.value &&
    !isSavingCard.value &&
    !event.target.closest("#board-card-entry")
  ) {
    void closeCardForm(false);
  }
}

async function closeCardForm(restoreFocus = true) {
  const previousTrigger = editTrigger;
  isCardFormOpen.value = false;
  editingCard.value = null;
  editTrigger = null;
  needsCardReload.value = false;
  clearCardImage();
  await nextTick();
  if (!restoreFocus) return;
  if (previousTrigger?.isConnected) previousTrigger.focus();
  else addCardButton.value?.focus();
}

function clearCardError(field) {
  delete cardFieldErrors.value[field];
  if (!needsCardReload.value) cardSaveError.value = "";
}

// 파일이나 클립보드 이미지 한 장을 확인한 뒤 카드 입력에 미리보기를 띄웁니다.
function previewCardImage(file) {
  if (
    !board.value ||
    isSavingCard.value ||
    cardToDelete.value ||
    isPlanningOpen.value
  )
    return;
  if (file.size === 0) {
    imageError.value = "빈 파일은 올릴 수 없어요. 다른 이미지를 선택해 주세요.";
    return;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    imageError.value = "이미지는 5MB 이하로 선택해 주세요.";
    return;
  }
  if (!IMAGE_TYPES.includes(file.type) && !IMAGE_EXTENSION.test(file.name)) {
    imageError.value = "PNG, JPEG, WebP 이미지를 선택해 주세요.";
    return;
  }

  if (!isCardFormOpen.value) openCardForm();
  clearCardImage();
  cardImage.value = { file, preview: URL.createObjectURL(file), imageId: null };
}

function chooseCardImage() {
  imageInput.value?.click();
}

function selectCardImage(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (file) previewCardImage(file);
}

// 메모 등 텍스트 입력에서의 붙여넣기는 브라우저 기본 동작을 따릅니다.
function pasteCardImage(event) {
  if (
    !board.value ||
    isSavingCard.value ||
    isArrangementOpen.value ||
    isPlanningOpen.value ||
    event.defaultPrevented
  )
    return;
  const target = event.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target.matches('textarea, input:not([type="radio"])'))
  )
    return;

  const clipboard = event.clipboardData;
  const file =
    Array.from(clipboard?.files ?? []).find(
      (item) =>
        item.type.startsWith("image/") || IMAGE_EXTENSION.test(item.name),
    ) ??
    Array.from(clipboard?.items ?? [])
      .find((item) => item.kind === "file" && item.type.startsWith("image/"))
      ?.getAsFile();
  if (!file) return;
  event.preventDefault();
  previewCardImage(file);
}

// 보드 위에 파일을 놓을 수 있게 하고 브라우저가 파일을 직접 여는 동작을 막습니다.
function allowCardImageDrop(event) {
  const transfer = event.dataTransfer;
  if (!transfer?.types.includes("Files")) return;
  event.preventDefault();
  transfer.dropEffect =
    board.value &&
    !isSavingCard.value &&
    !isArrangementOpen.value &&
    !isPlanningOpen.value
      ? "copy"
      : "none";
}

function dropCardImage(event) {
  const transfer = event.dataTransfer;
  if (!transfer?.types.includes("Files")) return;
  event.preventDefault();
  if (
    !board.value ||
    isSavingCard.value ||
    isArrangementOpen.value ||
    isPlanningOpen.value
  )
    return;

  const { files } = transfer;
  if (files.length > 1) {
    imageError.value = "이미지를 한 번에 한 장씩 놓아 주세요.";
    return;
  }
  if (files.length === 1) previewCardImage(files[0]);
}

function clearCardImage() {
  if (cardImage.value) URL.revokeObjectURL(cardImage.value.preview);
  cardImage.value = null;
  isImageRemoved.value = false;
  imageError.value = "";
}

function removeCardImage() {
  clearCardImage();
  isImageRemoved.value = Boolean(editingCard.value?.imageUrl);
}

// 조회나 저장 중 접근 권한이 사라지면 해당 안내 화면으로 이동합니다.
async function redirectForBoardAccess(error) {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 401) {
    session.account = null;
    await router.replace({ name: "login", query: { error: "session" } });
  } else if (error.body.code === "ERR_BOARD_FORBIDDEN") {
    await router.replace({
      name: "boards",
      query: { error: "board-forbidden" },
    });
  } else if (error.body.code === "ERR_ONBOARDING_REQUIRED") {
    await router.replace({ name: "onboarding" });
  } else {
    return false;
  }
  return true;
}

// 보드 참조를 먼저 비워 구독과 진행 중인 화면 갱신을 정리합니다.
async function exitDeletedBoard() {
  const currentBoard = board.value;
  if (!currentBoard) return;
  const myMember = currentBoard.members.find(
    (member) => member.memberId === currentBoard.myMemberId,
  );
  board.value = null;
  status.value = "missing";
  await router.replace({
    name: "boards",
    state: {
      deletedBoardTitle:
        myMember?.role === "MEMBER" ? currentBoard.title : null,
    },
  });
}

// 같은 삭제가 HTTP 응답과 WebSocket으로 도착해도 한 번만 제거합니다.
function applyCardDeletion(currentBoard, cardId) {
  if (deletedCardIds.has(cardId)) return;
  deletedCardIds.add(cardId);
  currentBoard.cards = currentBoard.cards.filter(
    (card) => card.cardId !== cardId,
  );
}

// 같은 저장의 HTTP 응답과 WebSocket 이벤트는 카드 ID와 버전으로 한 번만 반영합니다.
function applySavedCard(currentBoard, card) {
  if (deletedCardIds.has(card.cardId)) return null;
  const index = currentBoard.cards.findIndex(
    (item) => item.cardId === card.cardId,
  );
  if (index === -1) {
    currentBoard.cards.push(card);
    currentBoard.cards.sort((first, second) => first.cardId - second.cardId);
  } else if (currentBoard.cards[index].version < card.version) {
    currentBoard.cards.splice(index, 1, card);
  } else {
    return currentBoard.cards[index];
  }
  return card;
}

// 묶음 이벤트의 좌표를 한 번에 반영합니다. 빠진 버전이 있으면 상세에서 카드 정보를 다시 읽습니다.
function applyArrangementEvent(event) {
  const currentBoard = board.value;
  if (!currentBoard) return;
  const moves = new Map(event.cards.map((move) => [move.cardId, move]));
  let needsSync = event.cards.some(
    (move) =>
      !deletedCardIds.has(move.cardId) &&
      !currentBoard.cards.some((card) => card.cardId === move.cardId),
  );
  currentBoard.cards = currentBoard.cards.map((card) => {
    const move = moves.get(card.cardId);
    if (!move || move.version <= card.version) return card;
    if (move.version !== card.version + 1) {
      needsSync = true;
      return card;
    }
    return { ...card, posX: move.x, posY: move.y, version: move.version };
  });
  if (needsSync) void refreshArrangementBoard(currentBoard);
  if (event.byMemberId !== currentBoard.myMemberId) {
    arrangementNotice.value = `다른 참여자가 카드 ${event.cards.length}장을 정리했어요.`;
  }
}

// 적용 응답을 받았거나 이벤트의 버전이 건너뛴 경우 서버의 카드 상태를 확인합니다.
async function refreshArrangementBoard(currentBoard) {
  try {
    await synchronizeBoard();
  } catch {
    if (board.value === currentBoard)
      moveError.value =
        "최신 카드 위치를 불러오지 못했어요. 다시 연결해 주세요.";
  }
}

function resetArrangement() {
  isArrangementOpen.value = false;
  arrangementPreview.value = null;
  previousArrangement = null;
  arrangementPending.value = "";
  arrangementError.value = "";
}

async function closeArrangement() {
  resetArrangement();
  await nextTick();
  arrangeButton.value?.focus();
}

// 기본 권역 미리보기를 연 뒤 같은 패널에서 테마 기준으로도 요청할 수 있습니다.
function openArrangement() {
  if (
    isArrangementOpen.value ||
    isCardFormOpen.value ||
    isSavingCard.value ||
    isPlanningOpen.value
  )
    return;
  isArrangementOpen.value = true;
  arrangementNotice.value = "";
  void selectArrangementAxis("REGION");
}

async function selectArrangementAxis(axis, retry = false) {
  const currentBoard = board.value;
  if (
    !currentBoard ||
    arrangementPending.value ||
    (!retry && arrangementPreview.value?.axis === axis)
  )
    return;
  // 통신 오류를 다시 시도할 때도 직전 분류를 유지합니다. AI 재시도만 새 분류를 요청합니다.
  if (retry) previousArrangement = null;
  arrangementAxis.value = axis;
  arrangementError.value = "";
  if (previousArrangement?.axis === axis) {
    arrangementPreview.value = previousArrangement;
    return;
  }
  arrangementPending.value = "preview";
  arrangementPreview.value = null;
  try {
    const preview = await previewArrangement(
      currentBoard.boardId,
      axis,
      previousArrangement?.arrangementId,
    );
    if (board.value !== currentBoard) return;
    previousArrangement = preview;
    arrangementPreview.value = preview;
  } catch (error) {
    if (board.value !== currentBoard || (await redirectForBoardAccess(error)))
      return;
    arrangementError.value = requestMessage(error);
  } finally {
    if (board.value === currentBoard) arrangementPending.value = "";
  }
}

// 이동 결과는 서버에서 받고 편집이 겹쳐 건너뛴 카드 수도 표시합니다.
async function submitArrangement() {
  const currentBoard = board.value;
  const preview = arrangementPreview.value;
  if (!currentBoard || !preview || arrangementPending.value) return;
  arrangementPending.value = "apply";
  arrangementError.value = "";
  try {
    const result = await applyArrangement(preview.arrangementId);
    if (board.value !== currentBoard) return;
    await closeArrangement();
    arrangementNotice.value = result.skippedCount
      ? `카드 ${result.movedCount}장을 옮겼어요. 변경된 카드 ${result.skippedCount}장은 건너뛰었어요.`
      : `카드 ${result.movedCount}장을 옮겼어요.`;
    await refreshArrangementBoard(currentBoard);
  } catch (error) {
    if (board.value !== currentBoard || (await redirectForBoardAccess(error)))
      return;
    if (
      error instanceof ApiError &&
      ["ERR_ARRANGEMENT_STALE", "ERR_NOT_FOUND"].includes(error.body.code)
    ) {
      await closeArrangement();
      arrangementNotice.value =
        "이 미리보기를 적용할 수 없어요. 새로 정리해 주세요.";
      await refreshArrangementBoard(currentBoard);
      return;
    }
    arrangementError.value = requestMessage(error);
  } finally {
    if (board.value === currentBoard) arrangementPending.value = "";
  }
}

// 같은 멤버가 보드 조회와 입장 이벤트로 도착해도 아바타는 한 번만 표시합니다.
function addJoinedMember(member) {
  const members = board.value.members;
  if (members.some((item) => item.memberId === member.memberId)) return;
  members.push(member);
  members.sort((first, second) => first.memberId - second.memberId);
}

// 조회와 이벤트 수신이 겹치면 조회를 시작한 뒤 들어온 카드와 멤버를 보존합니다.
async function synchronizeBoard(signal) {
  const currentBoard = board.value;
  const startingCardIds = new Set(
    currentBoard.cards.map((card) => card.cardId),
  );
  const startingMemberIds = new Set(
    currentBoard.members.map((member) => member.memberId),
  );
  try {
    const detail = await requestBoard(currentBoard.boardId, signal);
    if (signal?.aborted || board.value !== currentBoard) return;

    const cards = new Map(
      detail.cards
        .filter((card) => !deletedCardIds.has(card.cardId))
        .map((card) => [card.cardId, card]),
    );
    // 재연결 전 삭제된 카드도 기억해서 뒤늦은 이벤트로 복원되지 않게 합니다.
    for (const cardId of startingCardIds) {
      if (!cards.has(cardId)) deletedCardIds.add(cardId);
    }
    for (const card of currentBoard.cards) {
      if (deletedCardIds.has(card.cardId)) continue;
      const snapshot = cards.get(card.cardId);
      if (!snapshot || snapshot.version < card.version) {
        cards.set(card.cardId, card);
      }
    }
    const members = new Map(
      detail.members.map((member) => [member.memberId, member]),
    );
    for (const member of currentBoard.members) {
      if (
        !startingMemberIds.has(member.memberId) &&
        !members.has(member.memberId)
      ) {
        members.set(member.memberId, member);
      }
    }
    Object.assign(currentBoard, detail, {
      cards: [...cards.values()].sort(
        (first, second) => first.cardId - second.cardId,
      ),
      members: [...members.values()].sort(
        (first, second) => first.memberId - second.memberId,
      ),
    });
  } catch (error) {
    if (
      signal?.aborted ||
      board.value !== currentBoard ||
      (await redirectForBoardAccess(error))
    )
      return;
    if (error instanceof ApiError && error.status === 404) {
      if (error.body.code === "ERR_NOT_FOUND") {
        await exitDeletedBoard();
        return;
      }
      board.value = null;
      status.value = "missing";
      return;
    }
    throw error;
  }
}

// 충돌하거나 카드가 사라졌을 때 해당 카드만 최신 보드 상세 응답으로 맞춥니다.
async function refreshCard(currentBoard, cardId) {
  const previous = currentBoard.cards.find((item) => item.cardId === cardId);
  const detail = await requestBoard(currentBoard.boardId);
  if (board.value !== currentBoard) return null;
  const card = detail.cards.find((item) => item.cardId === cardId);
  if (card) return applySavedCard(currentBoard, card);

  const current = currentBoard.cards.find((item) => item.cardId === cardId);
  if (current !== previous) return current ?? null;
  currentBoard.cards = currentBoard.cards.filter(
    (item) => item.cardId !== cardId,
  );
  return null;
}

async function reloadEditingCard() {
  const currentBoard = board.value;
  const cardId = editingCard.value?.cardId;
  if (!currentBoard || cardId == null || isSavingCard.value) return;

  isSavingCard.value = true;
  try {
    const latest = await refreshCard(currentBoard, cardId);
    if (board.value !== currentBoard) return;
    if (!latest) {
      isSavingCard.value = false;
      await closeCardForm();
      moveError.value = "카드를 찾을 수 없어요.";
      return;
    }
    editingCard.value = latest;
    clearCardImage();
    openCardForm();
  } catch (error) {
    if (board.value !== currentBoard || (await redirectForBoardAccess(error)))
      return;
    cardSaveError.value = requestMessage(error);
  } finally {
    if (board.value === currentBoard) isSavingCard.value = false;
  }
}

// 추가와 수정을 같은 패널에서 저장하고 서버가 반환한 카드로 보드를 갱신합니다.
async function saveCard(draft) {
  const currentBoard = board.value;
  if (isSavingCard.value || needsCardReload.value || !currentBoard) return;

  isSavingCard.value = true;
  cardFieldErrors.value = {};
  cardSaveError.value = "";
  imageError.value = "";
  const image = cardImage.value;
  const editing = editingCard.value;
  try {
    if (image && !image.imageId) {
      const uploaded = await uploadBoardImage(currentBoard.boardId, image.file);
      if (board.value !== currentBoard) return;
      image.imageId = uploaded.imageId;
    }
    const payload = { ...draft };
    if (image) payload.imageId = image.imageId;
    else if (isImageRemoved.value) payload.imageId = null;
    if (editing && Object.keys(payload).length === 0) {
      isSavingCard.value = false;
      await closeCardForm();
      return;
    }

    if (editing) {
      // 원점에 겹쳐 생성됐던 카드는 첫 수정 뒤에도 화면에서 보이던 자리를 유지합니다.
      const index = currentBoard.cards.findIndex(
        (card) => card.cardId === editing.cardId,
      );
      const { x, y } = cardPosition(editing, index);
      if (x !== editing.posX || y !== editing.posY)
        Object.assign(payload, { posX: x, posY: y });
    }
    const card = editing
      ? await updateBoardCard(editing.cardId, {
          version: editing.version,
          ...payload,
        })
      : await createBoardCard(currentBoard.boardId, {
          ...payload,
          ...nextCardPosition(currentBoard.cards),
        });
    if (board.value !== currentBoard) return;
    applySavedCard(currentBoard, card);
    cardNotice.value = editing
      ? "카드 수정을 저장했어요."
      : "카드를 저장했어요.";
    isSavingCard.value = false;
    await closeCardForm();
  } catch (error) {
    if (board.value !== currentBoard || (await redirectForBoardAccess(error)))
      return;
    if (
      editing &&
      error instanceof ApiError &&
      (error.status === 409 || error.status === 404)
    ) {
      needsCardReload.value = true;
      cardSaveError.value =
        error.status === 409
          ? "다른 변경이 먼저 저장됐어요. 최신 카드를 불러오면 현재 입력은 초기화돼요."
          : "카드를 찾을 수 없어요. 최신 보드 상태를 확인해 주세요.";
      return;
    }
    if (error instanceof ApiError && error.status === 404) {
      isCardFormOpen.value = false;
      isSavingCard.value = false;
      clearCardImage();
      board.value = null;
      status.value = "missing";
      return;
    }
    const field = error instanceof ApiError ? error.body.field : null;
    if (field === "category" || field === "nameDesc" || field === "placeId") {
      cardFieldErrors.value = { [field]: requestMessage(error) };
    } else if (field === "file" || field === "imageId") {
      // 서버가 이미지 참조를 거부하면 다음 저장 시 같은 로컬 파일을 다시 올릴 수 있습니다.
      if (field === "imageId" && image) image.imageId = null;
      imageError.value = requestMessage(error);
    } else {
      cardSaveError.value = requestMessage(error);
    }
  } finally {
    if (board.value === currentBoard) isSavingCard.value = false;
  }
}

// 드래그 중에는 화면 좌표만 움직이고, 놓았을 때 카드 버전과 최종 좌표를 저장합니다.
async function moveCard(card, position) {
  const currentBoard = board.value;
  if (!currentBoard || isSavingCard.value || isCardFormOpen.value) return;

  isSavingCard.value = true;
  pendingMove.value = {
    cardId: card.cardId,
    position: { x: position.posX, y: position.posY },
  };
  moveError.value = "";
  cardNotice.value = "";
  try {
    const saved = await updateBoardCard(card.cardId, {
      version: card.version,
      ...position,
    });
    if (board.value !== currentBoard) return;
    applySavedCard(currentBoard, saved);
    cardNotice.value = "카드 위치를 저장했어요.";
  } catch (error) {
    if (board.value !== currentBoard || (await redirectForBoardAccess(error)))
      return;
    if (
      error instanceof ApiError &&
      (error.status === 409 || error.status === 404)
    ) {
      try {
        const latest = await refreshCard(currentBoard, card.cardId);
        if (board.value !== currentBoard) return;
        moveError.value = latest
          ? "카드가 먼저 변경됐어요. 최신 위치에서 다시 옮겨 주세요."
          : "카드를 찾을 수 없어요.";
      } catch (refreshError) {
        if (
          board.value !== currentBoard ||
          (await redirectForBoardAccess(refreshError))
        )
          return;
        moveError.value =
          "최신 카드 위치를 불러오지 못했어요. 화면을 새로고침해 주세요.";
      }
    } else {
      moveError.value = "카드 위치를 저장하지 못했어요. 다시 옮겨 주세요.";
    }
  } finally {
    if (board.value === currentBoard) {
      pendingMove.value = null;
      isSavingCard.value = false;
    }
  }
}

// 보드를 다시 열거나 다른 ID로 이동하면 이전 응답이 새 화면에 섞이지 않도록 요청을 취소합니다.
watch(
  [() => props.boardId, retries],
  async ([boardId], _previous, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    deleteDialog.value?.close();
    cardToDelete.value = null;
    isDeletingCard.value = false;
    deleteTrigger = null;
    canvasTool.value = "select";
    deletedCardIds.clear();
    isCardFormOpen.value = false;
    isSavingCard.value = false;
    editingCard.value = null;
    editTrigger = null;
    needsCardReload.value = false;
    pendingMove.value = null;
    moveError.value = "";
    clearCardImage();
    cardNotice.value = "";
    resetArrangement();
    arrangementNotice.value = "";
    isHistoryOpen.value = false;
    board.value = null;
    status.value = "loading";

    try {
      const detail = await requestBoard(boardId, controller.signal);
      if (controller.signal.aborted) return;
      board.value = detail;
      status.value = "ready";
    } catch (error) {
      if (controller.signal.aborted || (await redirectForBoardAccess(error)))
        return;
      status.value =
        error instanceof ApiError && error.status === 404 ? "missing" : "error";
    }
  },
  { immediate: true },
);

onMounted(() => document.addEventListener("paste", pasteCardImage));
onBeforeUnmount(() => {
  document.removeEventListener("paste", pasteCardImage);
  clearCardImage();
  resetArrangement();
  board.value = null;
});
</script>

<template>
  <main
    class="workspace dotted-canvas"
    @click.capture="dismissDetail"
    @dragover="allowCardImageDrop"
    @drop="dropCardImage"
  >
    <input
      ref="imageInput"
      type="file"
      :accept="IMAGE_TYPES.join(',')"
      aria-label="보드 이미지"
      hidden
      @change="selectCardImage"
    />
    <header class="workspace-header">
      <div class="workspace-bar">
        <RouterLink
          class="board-brand workspace-back"
          :to="{ name: 'boards' }"
          aria-label="AI 여행 캔버스 · 내 보드"
        >
          <BrandMark /> AI 여행 캔버스
        </RouterLink>
        <div v-if="board" class="workspace-title">
          <h1>{{ board.title }}</h1>
          <p class="help">
            {{ travelPeriod }} · {{ board.dayStart.slice(0, 5) }}–{{
              board.dayEnd.slice(0, 5)
            }}
          </p>
          <p v-if="board.lodgingName" class="help workspace-lodging">
            숙소 · {{ board.lodgingName }}
          </p>
        </div>
      </div>
      <div v-if="board" class="workspace-actions">
        <button
          v-if="!isItineraryOpen"
          ref="historyButton"
          class="button workspace-bar"
          type="button"
          :disabled="
            (!canOpenCandidates && !editingCard) ||
            isSavingCard ||
            isCandidatesOpen
          "
          @click="openHistory"
        >
          확정 이력
        </button>
        <div class="workspace-bar workspace-collaboration">
          <span
            class="workspace-live"
            :class="{ connected: connectionStatus === 'connected' }"
            role="status"
            >{{ CONNECTION_LABELS[connectionStatus] }}</span
          >
          <ul
            class="workspace-members"
            aria-label="보드 멤버"
            aria-live="polite"
          >
            <li
              v-for="member in board.members"
              :key="member.memberId"
              class="member-avatar"
              :class="{
                'current-member': member.memberId === board.myMemberId,
              }"
              :style="{ '--avatar-color': profileColor(member.profileColor) }"
              :title="member.nickname"
            >
              <span aria-hidden="true">{{ [...member.nickname][0] }}</span>
              <span class="visually-hidden"
                >{{ member.nickname
                }}{{
                  member.memberId === board.myMemberId ? " (나)" : ""
                }}</span
              >
            </li>
          </ul>
          <BoardInviteShare :key="board.boardId" :board-id="board.boardId" />
        </div>
      </div>
    </header>

    <p class="visually-hidden" role="status">{{ cardNotice }}</p>
    <p v-if="arrangementNotice" class="arrangement-notice" role="status">
      {{ arrangementNotice }}
    </p>
    <p
      v-if="imageError && !isCardFormOpen && board?.cards.length"
      id="board-image-error"
      class="form-error workspace-image-error"
      role="alert"
    >
      {{ imageError }}
    </p>
    <div
      v-if="status === 'ready'"
      class="workspace-content"
      :class="{
        'with-card-form': isCardFormOpen || isArrangementOpen || isPlanningOpen,
      }"
    >
      <BoardCardCanvas
        :key="board.boardId"
        :tool="canvasTool"
        :my-member-id="board.myMemberId"
        :cursors="cursors"
        @cursor="sendCursor"
        :cards="board.cards"
        :members="members"
        :editing-id="editingCard?.cardId"
        :open-on-click="isHistoryOpen"
        :form-open="isCardFormOpen || isArrangementOpen || isPlanningOpen"
        :arrangement-preview="arrangementPreview"
        :candidate-ids="
          isCandidatesOpen && !isItineraryOpen ? candidateIds : null
        "
        :busy="isSavingCard || Boolean(candidatePending)"
        :pending-move="pendingMove"
        :move-error="moveError"
        @edit-card="editCard"
        @move-card="moveCard"
        @delete-card="confirmCardDeletion"
        @toggle-candidate="candidateActions.toggle"
      >
        <template v-if="!board.cards.length" #empty>
          <section class="workspace-state workspace-empty">
            <div v-if="!isCardFormOpen" class="empty-card" aria-hidden="true">
              <BoardToolIcon name="image" />
            </div>
            <h2>
              {{
                isCardFormOpen
                  ? "아직 카드가 없어요."
                  : "찾아 둔 장소를 붙여 넣으세요"
              }}
            </h2>
            <p v-if="!isCardFormOpen" class="help">
              이미지를 끌어다 놓거나 붙여넣으세요. 카드 추가에서 카테고리만
              골라도 저장할 수 있어요.
            </p>
            <p
              v-if="imageError && !isCardFormOpen"
              class="form-error"
              role="alert"
            >
              {{ imageError }}
            </p>
          </section>
        </template>
        <template v-if="!isItineraryOpen" #tools>
          <div class="board-tools" role="group" aria-label="캔버스 도구">
            <button
              v-for="(label, tool) in { select: '선택', hand: '화면 이동' }"
              :key="tool"
              type="button"
              :aria-label="label"
              :title="label"
              :aria-pressed="canvasTool === tool"
              @click="canvasTool = tool"
            >
              <BoardToolIcon :name="tool" />
            </button>
            <button
              ref="addCardButton"
              type="button"
              :aria-expanded="isCardFormOpen && !editingCard"
              :disabled="
                (isCardFormOpen && !editingCard) ||
                isSavingCard ||
                isArrangementOpen ||
                isCandidatesOpen
              "
              @click="openCardForm"
            >
              <BoardToolIcon name="image" />카드 추가
            </button>
            <span class="tool-divider" aria-hidden="true"></span>
            <button
              ref="arrangeButton"
              type="button"
              class="arrange-tool"
              :aria-expanded="isArrangementOpen"
              :disabled="
                !board.cards.length ||
                (isCardFormOpen && !editingCard) ||
                isSavingCard ||
                isCandidatesOpen
              "
              @click="openArrangement"
            >
              <BoardToolIcon name="spark" />AI로 정리
            </button>
            <button
              ref="candidateButton"
              type="button"
              :aria-expanded="isCandidatesOpen"
              :disabled="
                !board.cards.length ||
                (!canOpenCandidates && !editingCard) ||
                isSavingCard
              "
              @click="openCandidates"
            >
              <BoardToolIcon name="check" />후보 고르기
            </button>
          </div>
        </template>
      </BoardCardCanvas>

      <BoardArrangementPanel
        v-if="isArrangementOpen"
        :axis="arrangementAxis"
        :preview="arrangementPreview"
        :pending="arrangementPending"
        :error="arrangementError"
        @choose-axis="selectArrangementAxis"
        @retry="selectArrangementAxis(arrangementAxis, true)"
        @apply="submitArrangement"
        @close="closeArrangement"
      />
      <BoardItinerariesPanel
        :class="{ 'panel-inset': isHistoryOpen }"
        v-if="isItineraryOpen"
        :key="board.boardId"
        :board-id="board.boardId"
        :draft="candidateItinerary"
        @show-history="openHistory"
        @access-error="redirectForBoardAccess"
        @back="candidateActions.backToConditions"
        @close="closePlanning"
      />
      <BoardCandidatesPanel
        v-else-if="isCandidatesOpen"
        :cards="candidateCards"
        :edit-location="candidateLocation"
        :interpretation="candidateInterpretation"
        :conflict-ids="candidateConflictIds"
        :trip-start="board.startDate"
        :trip-end="board.endDate"
        :pending="candidatePending"
        :error="candidateError"
        :is-reviewing="isReviewingCandidates"
        :can-review="canReviewCandidates"
        :can-calculate="canCalculateItinerary"
        :review-error="candidateReviewError"
        @edit-location="candidateActions.startLocation"
        @save-location="candidateActions.saveLocation"
        @cancel-location="candidateActions.cancelLocation"
        @review="candidateActions.review"
        @save-condition="candidateActions.saveCondition"
        @save-required-visit="candidateActions.saveRequiredVisit"
        @calculate="candidateActions.calculate"
        @close="closePlanning"
      />
      <BoardCardForm
        class="panel-inset"
        v-if="isCardFormOpen"
        :key="
          editingCard ? `${editingCard.cardId}-${editingCard.version}` : 'new'
        "
        :card="editingCard"
        :is-saving="isSavingCard"
        :needs-reload="needsCardReload"
        :image-preview="formImagePreview"
        :image-error="imageError"
        :field-errors="cardFieldErrors"
        :save-error="cardSaveError"
        @submit="saveCard"
        @cancel="closeCardForm"
        @clear-error="clearCardError"
        @choose-image="chooseCardImage"
        @remove-image="removeCardImage"
        @reload="reloadEditingCard"
      />
    </div>
    <section v-else class="workspace-state">
      <p v-if="status === 'loading'" role="status">보드를 불러오는 중…</p>
      <template v-else-if="status === 'missing'">
        <h1>보드를 찾을 수 없어요.</h1>
        <RouterLink class="account-link" :to="{ name: 'boards' }"
          >내 보드로 돌아가기</RouterLink
        >
      </template>
      <template v-else>
        <h1 role="alert">보드를 불러오지 못했어요.</h1>
        <button class="button" type="button" @click="retries += 1">
          다시 시도
        </button>
      </template>
    </section>
    <dialog
      ref="deleteDialog"
      class="delete-dialog"
      role="alertdialog"
      aria-labelledby="delete-card-title"
      aria-describedby="delete-card-description"
      @cancel.prevent="cancelCardDeletion"
    >
      <form :aria-busy="isDeletingCard" @submit.prevent="submitCardDeletion">
        <h2 id="delete-card-title">카드를 삭제할까요?</h2>
        <p v-if="cardToDelete" id="delete-card-description">
          <strong>{{ cardToDelete.nameDesc || cardToDelete.category }}</strong>
          카드가 보드에서 삭제돼요.
        </p>
        <p v-if="cardDeleteError" class="form-error" role="alert">
          {{ cardDeleteError }}
        </p>
        <div class="delete-actions">
          <button
            class="button quiet"
            type="button"
            autofocus
            :disabled="isDeletingCard"
            @click="cancelCardDeletion"
          >
            취소
          </button>
          <button
            class="button primary delete-confirm"
            type="submit"
            :disabled="isDeletingCard"
          >
            {{ isDeletingCard ? "삭제 중…" : "삭제" }}
          </button>
        </div>
      </form>
    </dialog>
  </main>
</template>

<style scoped>
.delete-dialog {
  width: min(420px, calc(100% - 32px));
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--paper);
  color: var(--basalt);
  box-shadow: var(--shadow);
}
.delete-dialog::backdrop {
  background: rgb(46 30 23 / 46%);
}
.delete-dialog form {
  display: grid;
  gap: 12px;
}
.delete-dialog h2 {
  font-size: 22px;
}
.delete-dialog p {
  overflow-wrap: anywhere;
}
.delete-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
.delete-actions .button {
  min-height: 44px;
}
.delete-actions .delete-confirm {
  border-color: var(--error);
  background: var(--error);
}

.workspace {
  display: flex;
  flex-direction: column;
  height: 100dvh;
}
.workspace-header {
  margin: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.workspace-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  margin-inline-start: auto;
}
.workspace-image-error {
  align-self: flex-end;
  margin-top: 8px;
}
.arrangement-notice {
  align-self: center;
  margin-top: 10px;
  padding: 8px 14px;
  border-radius: 10px;
  background: var(--paper);
  box-shadow: var(--shadow);
}
.board-tools {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 2px;
  padding: 5px;
  border-radius: 14px;
  background: var(--paper);
  box-shadow: var(--shadow);
}
.board-tools button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 40px;
  min-width: 40px;
  padding: 0 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  font-weight: 750;
  white-space: nowrap;
}
.board-tools button:disabled {
  opacity: 0.45;
}
.board-tools button:enabled:hover {
  background: var(--sky);
}
.board-tools button[aria-pressed="true"],
.board-tools button[aria-expanded="true"] {
  background: var(--basalt);
  color: var(--paper);
}
.board-tools .arrange-tool {
  background: #ffcb59;
}
@container (max-width: 450px) {
  .board-tools button {
    min-width: 32px;
    padding-inline: 6px;
  }
  .board-tools button[aria-expanded] svg {
    display: none;
  }
}
.tool-divider {
  width: 1px;
  height: 24px;
  margin: 0 4px;
  background: var(--line);
}
.workspace-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  max-width: 100%;
  padding: 8px 12px;
  border-radius: 14px;
  background: var(--paper);
  box-shadow: var(--shadow);
}
.workspace-actions > .workspace-bar {
  min-height: 48px;
}
.workspace-bar.button {
  justify-content: center;
  border: 0;
}
.workspace-back {
  color: inherit;
  text-decoration: none;
}
.workspace-back:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}
.workspace-title {
  min-width: 0;
  padding-left: 12px;
  border-left: 1px solid var(--line);
}
.workspace-title h1 {
  overflow-wrap: anywhere;
  font-size: 16px;
  font-weight: 800;
}
.workspace-lodging {
  overflow-wrap: anywhere;
}
.workspace-bar.workspace-collaboration {
  flex-wrap: nowrap;
  gap: 10px;
  padding: 6px 6px 6px 12px;
}
.workspace-live {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}
.workspace-live.connected {
  color: #2f7a4a;
}
.workspace-live::before {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
  content: "";
}
.workspace-live.connected::before {
  box-shadow: 0 0 0 3px rgb(47 122 74 / 18%);
}
.workspace-members {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  row-gap: 4px;
  max-width: min(40vw, 260px);
  margin: 0;
  padding: 0 0 0 7px;
  list-style: none;
}
.workspace-members .member-avatar {
  display: grid;
  flex: none;
  width: 30px;
  height: 30px;
  margin-inline-start: -7px;
  place-items: center;
  border: 2px solid var(--paper);
  border-radius: 50%;
  background: var(--avatar-color);
  color: var(--paper);
  font-size: 12px;
  font-weight: 800;
}
.workspace-members .current-member {
  position: relative;
  box-shadow: 0 0 0 2px var(--avatar-color);
}
.workspace-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  flex: 1;
  min-height: 0;
}
.workspace-content.with-card-form {
  grid-template-columns: minmax(0, 1fr) 340px;
}
.workspace-content > .panel-inset { margin: 0 12px 12px 0; }
@media (max-width: 680px) {
  .workspace-content > .panel-inset { margin-inline: 12px; }
}
.workspace-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 32px 16px;
  text-align: center;
}
.workspace-state h1,
.workspace-state h2 {
  font-size: 22px;
  font-weight: 800;
}
.workspace-empty {
  padding-block-end: clamp(32px, 12vh, 120px);
}
.workspace-empty h2 {
  font-size: 24px;
}
.workspace-empty .help {
  max-width: 420px;
  margin-bottom: 6px;
}
.empty-card svg {
  width: 36px;
  height: 36px;
}
.empty-card {
  display: grid;
  flex: none;
  width: 170px;
  height: 214px;
  margin-bottom: 12px;
  place-items: center;
  border: 2px dashed #cdb3a4;
  border-radius: 8px;
  background: rgb(255 255 255 / 50%);
  color: #b8998a;
  rotate: -3deg;
}
@media (max-width: 680px) {
  .workspace {
    height: auto;
    min-height: 100dvh;
  }
  .workspace-content.with-card-form {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
