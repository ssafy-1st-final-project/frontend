import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from './stores/session'
import LoginView from './views/LoginView.vue'
import OnboardingView from './views/OnboardingView.vue'
import SignupView from './views/SignupView.vue'
import BoardsView from './views/BoardsView.vue'
import BoardCreateView from './views/BoardCreateView.vue'
import ProfileView from './views/ProfileView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: { name: 'boards' } },
    { path: '/login', name: 'login', component: LoginView, meta: { title: '로그인' } },
    { path: '/onboarding', name: 'onboarding', component: OnboardingView, meta: { title: '닉네임 확인' } },
    { path: '/signup', name: 'signup', component: SignupView, meta: { title: '회원가입' } },
    { path: '/boards', name: 'boards', component: BoardsView, meta: { title: '내 보드', requiresAccount: true } },
    { path: '/boards/new', name: 'board-create', component: BoardCreateView, meta: { title: '새 여행 보드', requiresAccount: true } },
    { path: '/profile', name: 'profile', component: ProfileView, meta: { title: '내 정보', requiresAccount: true } },
    { path: '/:pathMatch(.*)*', redirect: { name: 'boards' } },
  ],
})

router.beforeEach(async (to, from) => {
  const session = useSession()
  const { requiresAccount } = to.meta
  const isOnboarding = to.name === 'onboarding'
  if (!requiresAccount && !isOnboarding && from.name) return

  try {
    await session.refreshAccount()
  } catch {
    if (requiresAccount || isOnboarding) return { name: 'login', query: { error: 'session' } }
    return
  }

  const account = session.account
  if (!account) {
    if (requiresAccount || isOnboarding) return { name: 'login' }
    return
  }
  if (account.provider === 'KAKAO' && !account.onboarded) {
    if (!isOnboarding) return { name: 'onboarding' }
    return
  }
  if (account.onboarded && !requiresAccount) return { name: 'boards' }
  if (!account.onboarded) return { name: 'login' }
})

router.afterEach((to) => {
  document.title = `${to.meta.title} | AI 여행 캔버스`
})

export default router
