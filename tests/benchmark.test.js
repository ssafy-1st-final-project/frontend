// DEV 전용 실행의 비용 경계와 화면 조회 시 모델 호출이 없는지 검증합니다.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { estimate, ratio, traceLink } from '../src/utils/benchmark.js'

const catalog = {
  methods: ['G0', 'G1', 'A0', 'A1', 'A4', 'A2'],
  scenarios: [{ id: 'dev01', title: '제주도' }],
  provider: 'GMS', model: 'test', remaining: 200, unit: 'CREDITS', liveEnabled: true,
  estimates: { G0: 0, G1: 10.5, A0: 0, A1: 57, A4: 58.5, A2: 0, INTERPRET: 22.5 },
}
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const { default: Setup } = await vite.ssrLoadModule('/src/components/benchmark/BenchmarkSetup.vue')
const { default: Results } = await vite.ssrLoadModule('/src/components/benchmark/BenchmarkResults.vue')
const api = await vite.ssrLoadModule('/src/api/benchmarks.js')

test('고정 응답과 규칙은 무료이고 A4·A2의 해석은 한 번만 합산한다', () => {
  assert.equal(estimate(catalog, 'FIXED', 3, catalog.methods), 0)
  assert.equal(estimate(catalog, 'LIVE', 3, catalog.methods), 445.5)
  assert.equal(estimate(catalog, 'LIVE', 1, ['G0', 'A0']), 0)
  assert.equal(estimate(catalog, 'LIVE', 1, ['A2']), 22.5)
  assert.equal(estimate(catalog, 'LIVE', 1, ['A4']), 81)
  const usd = { estimates: { G1: 0.1, A1: 0.2 } }
  assert.equal(estimate(usd, 'LIVE', 2, ['G1', 'A1']), 0.6)
})

test('실행 중에는 제출할 수 없고 고정 응답이 기본이다', async () => {
  const html = await renderToString(createSSRApp(Setup, { catalog, busy: true, submitting: false }))
  assert.match(html, /<input(?=[^>]+checked)(?=[^>]+value="FIXED")[^>]*>/)
  assert.match(html, /<button type="submit"[^>]*disabled/)
})

test('결과와 비교 실행을 나눠 보여주고 전송 실패 후에도 CSV를 제공한다', async () => {
  const run = {
    runId: 'synthetic', mode: 'FIXED', status: 'COMPLETED', provider: 'GMS', unit: 'CREDITS',
    items: [{
      status: 'COMPLETED', method: 'G1', scenarioId: 'dev01', repeat: 1, metrics: {}, scoreStatus: 'FAILED',
      traceUrl: 'https://jp.cloud.langfuse.com/project/example/traces/example',
    }],
    summary: { G1: { region_accuracy: 0, delta_region_accuracy: 0, pairs_region_accuracy: 2,
      ci_low_region_accuracy: -0.3, ci_high_region_accuracy: 0.4 } },
  }
  const comparison = { ...run, runId: 'previous', mode: 'LIVE' }
  const html = await renderToString(createSSRApp(Results, { run, comparison }))
  assert.match(html, /점수 전송 실패/)
  assert.match(html, /1\/1 실행.*완료 1/s)
  assert.match(html, /점수 전송 실패 1건/)
  assert.match(html, /비교 실행 previous · 실모델/)
  assert.match(html, /차이 확인 안 됨/)
  assert.match(html, /href="\/api\/v1\/benchmarks\/runs\/synthetic\/csv"/)
  assert.match(html, /jp.cloud.langfuse.com/)
  assert.equal(traceLink('javascript:alert(1)'), null)
  assert.equal(traceLink('https://cloud.langfuse.com.example.org/'), null)
  assert.equal(ratio(null), '—')
  assert.equal(ratio(0), '0%')
})

test('중단된 18개 조합에서 완료 15건과 실패 1건만 실행으로 센다', async () => {
  const items = [...Array(15).fill('COMPLETED'), 'FAILED', 'STOPPED', 'STOPPED']
    .map((status, index) => ({ status, method: 'A1', scenarioId: String(index), repeat: 1, metrics: {} }))
  const run = { runId: 'synthetic', mode: 'LIVE', status: 'STOPPED', items }
  const html = await renderToString(createSSRApp(Results, { run }))
  assert.match(html, /<progress value="16" max="18"/)
  assert.match(html, /16\/18 실행.*완료 15.*실패 1.*미실행 2/s)
  assert.equal(html.match(/평가 중단으로 건너뜀/g).length, 2)
})

test('과금 미확인과 실행 도중 중단을 미실행이나 성공으로 합치지 않는다', async () => {
  const items = ['UNCERTAIN', 'STOPPED', 'STOPPED'].map((status, index) => ({
    status, method: 'A4', scenarioId: String(index), repeat: 1, metrics: {}, traceId: index < 2 ? 'example' : null,
  }))
  const run = { runId: 'synthetic', mode: 'LIVE', status: 'STOPPED', items }
  const html = await renderToString(createSSRApp(Results, { run }))
  assert.match(html, /2\/3 실행.*완료 0.*과금 미확인 1.*중단 1.*미실행 1/s)
  assert.match(html, /예약액을 유지합니다/)
})

test('목록·상세 조회는 GET만 사용하며 실행 시에만 CSRF를 발급받아 요청 ID를 전달한다', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push([path, options.method ?? 'GET', options.body])
    return Response.json({ headerName: 'X-CSRF', token: 'test' })
  })
  await api.requestCatalog()
  await api.requestRuns()
  await api.requestRun('sample')
  assert.deepEqual(calls.map(item => item[1]), ['GET', 'GET', 'GET'])
  const request = { requestId: 'same', mode: 'FIXED', methods: ['A0'], scenarioIds: ['dev01'] }
  await api.startRun(request)
  assert.equal(calls[3][0], '/api/v1/auth/csrf')
  assert.deepEqual(calls[4], ['/api/v1/benchmarks/runs', 'POST', JSON.stringify(request)])
})
