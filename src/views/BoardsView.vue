<script setup>
// 참여한 여행 보드 목록과 계정 메뉴를 표시합니다.
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError, requestMessage } from '../api'
import { requestMyBoards } from '../api/boards'
import BrandMark from '../components/BrandMark.vue'
import { useSession } from '../stores/session'

const router = useRouter()
const route = useRoute()
const session = useSession()
const boards = ref([])
// 조회 중, 조회 완료, 목록 준비 중, 조회 실패를 구분합니다.
const listStatus = ref('loading')
const logoutError = ref('')
const signingOut = ref(false)

// 내 보드 목록을 가져오고, 세션이 끝났으면 로그인으로 돌아갑니다.
async function loadBoards() {
  listStatus.value = 'loading'
  try {
    const result = await requestMyBoards()
    boards.value = result.items
    listStatus.value = 'ready'
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      session.account = null
      await router.replace({ name: 'login' })
      return
    }
    listStatus.value = error instanceof ApiError && error.status === 404 ? 'unavailable' : 'error'
  }
}

// 로그아웃이 끝나면 로그인 화면으로 이동합니다.
async function logout() {
  signingOut.value = true
  logoutError.value = ''
  try {
    await session.logout()
    await router.replace({ name: 'login' })
  } catch (error) {
    logoutError.value = requestMessage(error)
  } finally {
    signingOut.value = false
  }
}

onMounted(loadBoards)
</script>

<template>
  <header class="board-header">
    <span class="board-brand"><BrandMark /> AI 여행 캔버스</span>
    <div v-if="session.account" class="board-account">
      <span class="account-initial" aria-hidden="true">{{ [...session.account.nickname][0] }}</span>
      <b class="account-name">{{ session.account.nickname }}</b>
      <RouterLink class="button quiet" :to="{ name: 'profile' }">내 정보</RouterLink>
      <button class="button quiet" type="button" :disabled="signingOut" @click="logout">
        {{ signingOut ? '로그아웃 중…' : '로그아웃' }}
      </button>
    </div>
  </header>
  <main class="board-main">
    <h1>내 보드</h1>
    <p v-if="logoutError" class="form-error" role="alert">{{ logoutError }}</p>
    <p v-if="route.query.error === 'board-forbidden'" class="form-error" role="alert">
      참여 중인 보드만 열 수 있어요.
    </p>
    <div class="board-grid">
      <RouterLink class="board-new" :to="{ name: 'board-create' }">
        <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
        <span>새 보드 만들기</span>
      </RouterLink>
      <RouterLink
        v-for="board in boards"
        :key="board.boardId"
        class="board-tile"
        :to="{ name: 'board-detail', params: { boardId: board.boardId } }"
      >
        <div class="board-thumb dotted-canvas" aria-hidden="true"></div>
        <div class="board-info">
          <h2>{{ board.title }}</h2>
          <small>{{ board.startDate }} ~ {{ board.endDate }} · {{ board.role === 'CREATOR' ? '내가 만듦' : '참여 중' }} · {{ board.memberCount }}명</small>
          <small v-if="board.confirmed" class="board-confirmed">일정 확정</small>
        </div>
      </RouterLink>
    </div>
    <p v-if="listStatus === 'loading'" class="board-message" role="status">보드를 불러오는 중…</p>
    <p v-else-if="listStatus === 'unavailable'" class="board-message" role="status">보드 목록을 준비하고 있어요.</p>
    <p v-else-if="listStatus === 'error'" class="board-message" role="alert">
      보드를 불러오지 못했어요. <button class="button" type="button" @click="loadBoards">다시 시도</button>
    </p>
    <p v-else-if="boards.length === 0" class="board-message">아직 참여 중인 보드가 없어요.</p>
  </main>
</template>
