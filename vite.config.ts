import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const { API_PROXY_TARGET = 'http://127.0.0.1:8080' } = loadEnv(mode, process.cwd(), 'API_PROXY_')
  const proxy = { '/api': { target: API_PROXY_TARGET, changeOrigin: true } }

  return { plugins: [vue()], server: { proxy }, preview: { proxy } }
})
