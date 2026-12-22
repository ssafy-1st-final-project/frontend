// 주소에 맞는 화면과 로그인 상태에 따른 이동 규칙을 정의합니다.
import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from './stores/session'
import { afterLoginRoute, clearPendingInvite } from './utils/inviteNavigation'
import LoginView from './views/LoginView.vue'
import OnboardingView from './views/OnboardingView.vue'
import SignupView from './views/SignupView.vue'
import BoardsView from './views/BoardsView.vue'
import BoardCreateView from './views/BoardCreateView.vue'
import BoardDetailView from './views/BoardDetailView.vue'
import BoardInviteView from './views/BoardInviteView.vue'
import ProfileView from './views/ProfileView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: { name: 'boards' } },
    { path: '/login', name: 'login', component: LoginView, meta: { title: '로그인' } },
    { path: '/onboarding', name: 'onboarding', component: OnboardingView, meta: { title: '닉네임 확인' } },
    { path: '/signup', name: 'signup', component: SignupView, meta: { title: '회원가입' } },
    {
      path: '/invites/:inviteToken', name: 'board-invite', component: BoardInviteView, props: true,
      meta: { title: '보드 초대' },
    },
    { path: '/boards', name: 'boards', component: BoardsView, meta: { title: '내 보드', requiresAccount: true } },
    {
      path: '/benchmarks', name: 'benchmarks', component: () => import('./views/BenchmarksView.vue'),
      meta: { title: '벤치마크', requiresAccount: true, requiresDeveloper: true },
    },
    { path: '/boards/new', name: 'board-create', component: BoardCreateView, meta: { title: '새 여행 보드', requiresAccount: true } },
    {
      path: '/boards/:boardId(\\d+)', name: 'board-detail', component: BoardDetailView, props: true,
      meta: { title: '여행 보드', requiresAccount: true },
    },
    { path: '/profile', name: 'profile', component: ProfileView, meta: { title: '내 정보', requiresAccount: true } },
    { path: '/:pathMatch(.*)*', redirect: { name: 'boards' } },
  ],
})

// 첫 접속과 보호 화면 진입 시 서버 세션을 확인합니다.
router.beforeEach(async (to, from) => {
  const session = useSession()
  const { requiresAccount } = to.meta
  const isOnboarding = to.name === 'onboarding'
  const isInvitation = to.name === 'board-invite'
  if (!requiresAccount && !isOnboarding && !isInvitation && from.name) return

  try {
    await session.refreshAccount()
  } catch {
    if (requiresAccount || isOnboarding) return { name: 'login', query: { error: 'session' } }
    return
  }

  // 공개 초대는 로그인 전에 유효성을 조회하고 필요한 인증 화면으로 이어집니다.
  if (isInvitation) return
  const account = session.account
  if (!account) {
    if (requiresAccount || isOnboarding) return { name: 'login' }
    return
  }
  // 첫 카카오 로그인은 닉네임 확인을 마쳐야 보호 화면에 들어갈 수 있습니다.
  if (account.provider === 'KAKAO' && !account.onboarded) {
    if (!isOnboarding) return { name: 'onboarding' }
    return
  }
  if (account.onboarded && !requiresAccount) return afterLoginRoute()
  if (!account.onboarded) return { name: 'login' }
  if (to.meta.requiresDeveloper && account.developer !== true) return { name: 'boards' }
})

router.afterEach((to, _from, failure) => {
  if (failure) return
  document.title = `${to.meta.title} | AI 여행 캔버스`
  if (!['board-invite', 'login', 'signup', 'onboarding'].includes(to.name)) clearPendingInvite()
})

export default router
