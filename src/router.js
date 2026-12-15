import { createRouter, createWebHistory } from 'vue-router'
import { useSession } from './stores/session'
import LoginView from './views/LoginView.vue'
import SignupView from './views/SignupView.vue'
import BoardsView from './views/BoardsView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: { name: 'boards' } },
    { path: '/login', name: 'login', component: LoginView, meta: { title: '로그인' } },
    { path: '/signup', name: 'signup', component: SignupView, meta: { title: '회원가입' } },
    { path: '/boards', name: 'boards', component: BoardsView, meta: { title: '내 보드' } },
    { path: '/:pathMatch(.*)*', redirect: { name: 'boards' } },
  ],
})

router.beforeEach(async (to, from) => {
  const session = useSession()
  if (to.name !== 'boards' && from.name) return

  try {
    await session.refreshAccount()
  } catch {
    if (to.name === 'boards') return { name: 'login', query: { error: 'session' } }
    return
  }

  if (session.account?.onboarded && to.name !== 'boards') return { name: 'boards' }
  if (to.name === 'boards' && !session.account?.onboarded) return { name: 'login' }
})

router.afterEach((to) => {
  document.title = `${to.meta.title} | AI 여행 캔버스`
})

export default router
