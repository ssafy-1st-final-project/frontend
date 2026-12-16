// 개발 서버와 미리보기에서 Vue 플러그인과 백엔드 프록시를 설정합니다.
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { API_PROXY_TARGET = 'http://127.0.0.1:8080' } = loadEnv(mode, process.cwd(), 'API_PROXY_')
  // Spring Security는 브라우저가 접속한 호스트로 카카오 리다이렉트 URI를 만든다.
  const oauthProxy = { target: API_PROXY_TARGET, changeOrigin: false }
  const proxy = {
    '/api': { target: API_PROXY_TARGET, changeOrigin: true },
    // 브라우저 출처를 유지해 백엔드가 WebSocket의 동일 출처를 확인합니다.
    '/ws': { target: API_PROXY_TARGET, ws: true },
    '/oauth2/authorization/kakao': oauthProxy,
    '/login/oauth2/code/kakao': oauthProxy,
  }

  return { plugins: [vue()], server: { proxy }, preview: { proxy } }
})
