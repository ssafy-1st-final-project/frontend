<script setup>
import { profileColor } from "../utils/profileColor";
// 내 보드 목록과 계정 메뉴를 표시하고 생성자의 보드 삭제를 처리합니다.
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { ApiError, requestMessage } from "../api";
import { deleteBoard, requestMyBoards } from "../api/boards";
import BrandMark from "../components/BrandMark.vue";
import { useBoardSocket } from "../composables/useBoardSocket";
import { useSession } from "../stores/session";

const router = useRouter();
const route = useRoute();
const session = useSession();
const boards = ref([]);
// 조회 중, 조회 완료, 목록 준비 중, 조회 실패를 구분합니다.
const listStatus = ref("loading");
const logoutError = ref("");
const signingOut = ref(false);
const listHeading = useTemplateRef("listHeading");
const deleteDialog = useTemplateRef("deleteDialog");
const deletionNoticeDialog = useTemplateRef("deletionNoticeDialog");
const boardToDelete = ref(null);
const isDeletingBoard = ref(false);
const deleteError = ref("");
const deletedBoardTitles = ref([]);
// 이전 목록 응답이 늦게 돌아와도 삭제된 보드를 복원하지 않습니다.
const deletedBoardIds = new Set();
let deleteTrigger = null;
let pendingList;

const boardListTopic = computed(() => {
  const userId = session.account?.userId;
  return userId == null ? null : `/topic/users/${userId}/boards`;
});
useBoardSocket(boardListTopic, {
  onMessage: receiveBoardListEvent,
  synchronize: (signal) => loadBoards(signal),
});

// 내 보드 목록을 가져오고, 세션이 끝났으면 로그인으로 돌아갑니다.
async function loadBoards(signal) {
  pendingList?.abort();
  const request = new AbortController();
  pendingList = request;
  const requestSignal = signal
    ? AbortSignal.any([request.signal, signal])
    : request.signal;
  const hasList = listStatus.value === "ready";
  if (!hasList) listStatus.value = "loading";
  try {
    const result = await requestMyBoards(requestSignal);
    if (requestSignal.aborted) return;
    const currentIds = new Set(result.items.map((board) => board.boardId));
    for (const board of boards.value) {
      if (!currentIds.has(board.boardId))
        applyRemoteBoardDeletion(board.boardId);
    }
    boards.value = result.items.filter(
      (board) => !deletedBoardIds.has(board.boardId),
    );
    listStatus.value = "ready";
  } catch (error) {
    if (requestSignal.aborted) return;
    if (error instanceof ApiError && error.status === 401) {
      session.account = null;
      await router.replace({ name: "login" });
      return;
    }
    if (!hasList)
      listStatus.value =
        error instanceof ApiError && error.status === 404
          ? "unavailable"
          : "error";
  }
}

// 내 보드 목록 주제에서 받은 삭제 이벤트만 처리합니다.
function receiveBoardListEvent(body) {
  let event;
  try {
    event = JSON.parse(body);
  } catch {
    return;
  }
  if (
    event?.type === "BOARD_DELETED" &&
    Number.isSafeInteger(event.boardId) &&
    event.boardId > 0
  ) {
    applyRemoteBoardDeletion(event.boardId);
  }
}

function applyRemoteBoardDeletion(boardId) {
  if (deletedBoardIds.has(boardId)) return;
  deletedBoardIds.add(boardId);
  const deletedBoard = boards.value.find((board) => board.boardId === boardId);
  if (!deletedBoard) return;
  boards.value = boards.value.filter((board) => board.boardId !== boardId);
  if (deletedBoard.role === "MEMBER")
    deletedBoardTitles.value.push(deletedBoard.title);
  if (!isDeletingBoard.value && boardToDelete.value?.boardId === boardId) {
    cancelBoardDeletion();
    listHeading.value?.focus({ preventScroll: true });
  }
}

// 생성자가 선택한 보드의 삭제 확인창을 엽니다.
async function confirmBoardDeletion(board, trigger) {
  if (board.role !== "CREATOR" || boardToDelete.value) return;
  boardToDelete.value = board;
  deleteTrigger = trigger;
  deleteError.value = "";
  await nextTick();
  deleteDialog.value?.showModal();
}

function cancelBoardDeletion() {
  if (isDeletingBoard.value) return;
  deleteDialog.value?.close();
  boardToDelete.value = null;
  deleteTrigger?.focus();
  deleteTrigger = null;
}

// 삭제가 확인된 보드만 목록에서 제거합니다.
async function submitBoardDeletion() {
  const board = boardToDelete.value;
  if (board?.role !== "CREATOR" || isDeletingBoard.value) return;
  isDeletingBoard.value = true;
  deleteError.value = "";

  try {
    await deleteBoard(board.boardId);
  } catch (error) {
    if (boardToDelete.value !== board) return;
    if (error instanceof ApiError && error.status === 401) {
      session.account = null;
      await router.replace({ name: "login", query: { error: "session" } });
      return;
    }
    if (
      error instanceof ApiError &&
      error.body.code === "ERR_ONBOARDING_REQUIRED"
    ) {
      await router.replace({ name: "onboarding" });
      return;
    }
    const alreadyDeleted =
      error instanceof ApiError &&
      error.status === 404 &&
      error.body.code === "ERR_NOT_FOUND";
    if (!alreadyDeleted) {
      deleteError.value = requestMessage(error);
      return;
    }
  } finally {
    isDeletingBoard.value = false;
  }

  if (boardToDelete.value !== board) return;
  deleteDialog.value?.close();
  boardToDelete.value = null;
  deleteTrigger = null;
  deletedBoardIds.add(board.boardId);
  boards.value = boards.value.filter((item) => item.boardId !== board.boardId);
  await nextTick();
  listHeading.value?.focus({ preventScroll: true });
}

// 로그아웃이 끝나면 로그인 화면으로 이동합니다.
async function logout() {
  signingOut.value = true;
  logoutError.value = "";
  try {
    await session.logout();
    await router.replace({ name: "login" });
  } catch (error) {
    logoutError.value = requestMessage(error);
  } finally {
    signingOut.value = false;
  }
}

// 다른 보드의 삭제 확인창이 열려 있으면 안내 모달을 이어서 표시합니다.
watch(
  [() => deletedBoardTitles.value.length, boardToDelete],
  ([noticeCount, pendingDeletion]) => {
    const dialog = deletionNoticeDialog.value;
    if (noticeCount && !pendingDeletion && dialog && !dialog.open)
      dialog.showModal();
  },
  { flush: "post" },
);

onMounted(() => {
  const history = router.options.history;
  const title = history.state.deletedBoardTitle;
  if (typeof title === "string") {
    deletedBoardTitles.value.push(title);
    history.replace(route.fullPath, { deletedBoardTitle: null });
  }
  void loadBoards();
});
onBeforeUnmount(() => {
  pendingList?.abort();
  boardToDelete.value = null;
  deleteTrigger = null;
});
</script>

<template>
  <header class="board-header">
    <span class="board-brand"><BrandMark /> AI 여행 캔버스</span>
    <div v-if="session.account" class="board-account">
      <span
        class="account-initial"
        :style="{ background: profileColor(session.account.profileColor) }"
        aria-hidden="true"
        >{{ [...session.account.nickname][0] }}</span
      >
      <b class="account-name">{{ session.account.nickname }}</b>
      <RouterLink v-if="session.account.developer === true" class="button quiet" :to="{ name: 'benchmarks' }">
        벤치마크
      </RouterLink>
      <RouterLink class="button quiet" :to="{ name: 'profile' }">내 정보</RouterLink>
      <button class="button quiet" type="button" :disabled="signingOut" @click="logout">
        {{ signingOut ? '로그아웃 중…' : '로그아웃' }}
      </button>
    </div>
  </header>
  <main class="board-main">
    <h1 ref="listHeading" tabindex="-1">내 보드</h1>
    <p v-if="logoutError" class="form-error" role="alert">{{ logoutError }}</p>
    <p
      v-if="route.query.error === 'board-forbidden'"
      class="form-error"
      role="alert"
    >
      참여 중인 보드만 열 수 있어요.
    </p>
    <div class="board-grid">
      <RouterLink class="board-new" :to="{ name: 'board-create' }">
        <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 5v14M5 12h14"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
        <span>새 보드 만들기</span>
      </RouterLink>
      <article v-for="board in boards" :key="board.boardId" class="board-tile">
        <RouterLink
          class="board-open"
          :to="{ name: 'board-detail', params: { boardId: board.boardId } }"
        >
          <div class="board-thumb dotted-canvas">
            <span v-if="!board.previewCards?.length" class="preview-empty">아직 카드가 없어요</span>
            <div v-else class="preview-stack" aria-label="최근 추가한 카드">
              <div v-for="card in board.previewCards" :key="card.cardId" class="board-mini-card">
                <img v-if="card.imageUrl" :src="card.imageUrl" :alt="card.category" loading="lazy" />
                <span v-else>{{ card.category }}</span>
              </div>
            </div>
          </div>
          <div class="board-info">
            <div class="board-summary-heading">
              <h2>{{ board.title }}</h2>
              <ul v-if="board.previewMembers?.length" class="preview-members" aria-label="참여자">
                <li v-for="member in board.previewMembers" :key="member.memberId" :title="member.nickname"
                    :style="{ backgroundColor: profileColor(member.profileColor) }">
                  <span aria-hidden="true">{{ [...member.nickname][0] }}</span>
                  <span class="visually-hidden">{{ member.nickname }}</span>
                </li>
                <li v-if="board.memberCount > board.previewMembers.length" class="extra-members">
                  +{{ board.memberCount - board.previewMembers.length }}
                </li>
              </ul>
            </div>
            <small
              >{{ board.startDate }} ~ {{ board.endDate }} ·
              {{ board.role === "CREATOR" ? "내가 만듦" : "참여 중" }} ·
              {{ board.memberCount }}명</small
            >
            <small v-if="board.confirmed" class="board-confirmed"
              >일정 확정</small
            >
          </div>
        </RouterLink>
        <button
          v-if="board.role === 'CREATOR'"
          class="button board-delete-entry"
          type="button"
          :aria-label="`보드 삭제: ${board.title}`"
          aria-haspopup="dialog"
          @click="confirmBoardDeletion(board, $event.currentTarget)"
        >
          삭제
        </button>
      </article>
    </div>
    <p v-if="listStatus === 'loading'" class="board-message" role="status">
      보드를 불러오는 중…
    </p>
    <p
      v-else-if="listStatus === 'unavailable'"
      class="board-message"
      role="status"
    >
      보드 목록을 준비하고 있어요.
    </p>
    <p v-else-if="listStatus === 'error'" class="board-message" role="alert">
      보드를 불러오지 못했어요.
      <button class="button" type="button" @click="loadBoards()">
        다시 시도
      </button>
    </p>
    <p v-else-if="boards.length === 0" class="board-message">
      아직 참여 중인 보드가 없어요.
    </p>
    <dialog
      v-if="boardToDelete"
      ref="deleteDialog"
      class="board-delete-dialog"
      role="alertdialog"
      aria-labelledby="board-delete-title"
      aria-describedby="board-delete-description"
      @cancel.prevent="cancelBoardDeletion"
    >
      <form :aria-busy="isDeletingBoard" @submit.prevent="submitBoardDeletion">
        <h2 id="board-delete-title">보드를 삭제할까요?</h2>
        <p id="board-delete-description">
          <strong>{{ boardToDelete.title }}</strong> 보드와 카드를 모든 참여자가
          더 이상 열 수 없어요.
        </p>
        <p v-if="deleteError" class="form-error" role="alert">
          {{ deleteError }}
        </p>
        <div class="board-delete-actions">
          <button
            class="button quiet"
            type="button"
            autofocus
            :disabled="isDeletingBoard"
            @click="cancelBoardDeletion"
          >
            취소
          </button>
          <button
            class="button primary board-delete-confirm"
            type="submit"
            :disabled="isDeletingBoard"
          >
            {{ isDeletingBoard ? "삭제 중…" : "삭제" }}
          </button>
        </div>
      </form>
    </dialog>
    <dialog
      v-if="deletedBoardTitles.length"
      ref="deletionNoticeDialog"
      class="board-delete-dialog"
      role="alertdialog"
      aria-labelledby="board-deletion-notice"
      @close="deletedBoardTitles.shift()"
    >
      <form method="dialog">
        <h2 id="board-deletion-notice">
          '{{ deletedBoardTitles[0] }}' 보드가 삭제됐어요.
        </h2>
        <div class="board-delete-actions">
          <button class="button primary" type="submit" autofocus>확인</button>
        </div>
      </form>
    </dialog>
  </main>
</template>

<style scoped>
.board-thumb { display: grid; align-items: center; overflow: hidden; padding: 20px; }
.preview-empty { justify-self: center; color: var(--muted); font-size: 13px; }
.preview-stack { display: flex; align-items: center; padding: 0 8px; }
.board-mini-card {
  flex: 0 1 68px; min-width: 0; height: 84px; padding: 5px 5px 15px;
  border-radius: 4px; background: var(--paper); box-shadow: var(--shadow);
  transform: translateY(-7px) rotate(-5deg);
}
.board-mini-card + .board-mini-card { margin-left: -12px; }
.board-mini-card:nth-child(even) { transform: translateY(9px) rotate(4deg); }
.board-mini-card img, .board-mini-card span { width: 100%; height: 100%; border-radius: 2px; object-fit: cover; }
.board-mini-card span {
  display: grid; place-items: center; background: #f6e6d6; color: var(--basalt); font-size: 10px;
}
.board-summary-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.preview-members { display: flex; flex: none; list-style: none; padding: 0; margin: 0; }
.preview-members li {
  display: grid; place-items: center; min-width: 26px; height: 26px; margin-left: -3px;
  padding-inline: 3px; border: 2px solid white; border-radius: 50%; color: white; font-size: 11px; font-weight: 750;
}
.preview-members .extra-members { background: var(--sky); color: var(--basalt); }

.board-tile {
  position: relative;
}
.board-open {
  display: block;
  min-height: 100%;
  color: inherit;
  text-decoration: none;
}
.board-open:focus-visible {
  outline-offset: -4px;
}
.board-delete-entry {
  position: absolute;
  top: 12px;
  right: 12px;
  background: var(--paper);
}
.board-delete-entry:hover {
  color: var(--error);
}
.board-delete-dialog {
  width: min(420px, calc(100% - 32px));
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--paper);
  color: var(--basalt);
}
.board-delete-dialog::backdrop {
  background: rgb(46 30 23 / 46%);
}
.board-delete-dialog form {
  display: grid;
  gap: 12px;
}
.board-delete-dialog h2 {
  font-size: 22px;
  overflow-wrap: anywhere;
}
.board-delete-dialog p {
  overflow-wrap: anywhere;
}
.board-delete-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
}
.board-delete-actions .board-delete-confirm {
  border-color: var(--error);
  background: var(--error);
}
</style>
