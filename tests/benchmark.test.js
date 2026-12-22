// DEV 전용 실행의 비용 경계와 이력·상세·비교 화면의 표시 및 요청을 검증합니다.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { estimate, promptVersionOptions, ratio, runName, traceLink } from '../src/utils/benchmark.js'

const catalog = {
  scenarios: [{ id: 'dev01', title: '제주도' }],
  provider: 'GMS', model: 'test', remaining: 200, unit: 'CREDITS', liveEnabled: true,
  estimates: { INTERPRET: 22.5 }, promptName: 'itinerary-conditions', productionVersion: 1, candidateVersion: 2,
}
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const { default: Setup } = await vite.ssrLoadModule('/src/components/benchmark/BenchmarkSetup.vue')
const { default: Results } = await vite.ssrLoadModule('/src/components/benchmark/BenchmarkResults.vue')
const { default: Detail } = await vite.ssrLoadModule('/src/components/benchmark/CaseDetail.vue')
const api = await vite.ssrLoadModule('/src/api/benchmarks.js')

const row = {
  status: 'COMPLETED', scenarioId: 'dev01', repeat: 1, scoreStatus: 'FAILED', cost: 12.5, latencyMs: 2345,
  traceUrl: 'https://jp.cloud.langfuse.com/project/example/traces/example', traceId: 'example', promptHash: 'hash1',
  model: 'test', inputHash: 'input', answerHash: 'answer',
  metrics: {
    missing: 2, extra: 0, matched_conditions: 2, expected_conditions: 4, conditions: 2,
    delivered: 2, satisfied: 2, reflected: 3, proposed: 2, rejected_evidence: 0, violation_count: 0,
    feasible: 1, interpretation_f1: 2 / 3, condition_satisfaction: 1, preference_satisfaction: 0.75,
  },
}
const run = {
  runId: 'synthetic', mode: 'LIVE', status: 'COMPLETED', provider: 'GMS', unit: 'CREDITS', model: 'test',
  promptVersion: 1, promptSource: 'LANGFUSE', promptName: 'itinerary-conditions', promptHash: 'hash1',
  methodHash: 'method', standardsHash: 'standards', validatorHash: 'validator', settingsHash: 'settings',
  solverHash: 'solver', scorerHash: 'scorer', cost: 12.5, estimatedCost: 22.5, items: [row],
}
const comparison = {
  ...run, runId: 'candidate', promptVersion: 2, promptHash: 'hash2',
  items: [{ ...row, promptHash: 'hash2', scoreStatus: 'SENT' }],
}

test('라벨 없는 과거 버전과 현재 운영·후보 버전을 중복 없이 최신순으로 표시한다', () => {
  assert.deepEqual(promptVersionOptions({ ...catalog, promptVersions: [3, 10, 2, 3] }), [
    { id: 10, label: 'v10' }, { id: 3, label: 'v3' },
    { id: 2, label: '후보 v2' }, { id: 1, label: '운영 v1' },
  ])
  assert.deepEqual(promptVersionOptions({ ...catalog, candidateVersion: 1, promptVersions: [1] }), [
    { id: 1, label: '운영 · 후보 v1' },
  ])
})

test('라벨이 없어도 유효한 번호를 선택할 수 있고 기존 서버의 라벨 번호도 지원한다', () => {
  assert.deepEqual(promptVersionOptions({ promptVersions: [null, '1', 0, -1, 1.5, 7] }), [
    { id: 7, label: 'v7' },
  ])
  assert.deepEqual(promptVersionOptions(catalog), [
    { id: 2, label: '후보 v2' }, { id: 1, label: '운영 v1' },
  ])
  assert.deepEqual(promptVersionOptions({ promptVersions: [] }), [])
})

test('고정 응답은 무료이고 실모델은 개발용 예시 수와 반복 횟수를 모두 곱한다', () => {
  assert.equal(estimate(catalog, 'FIXED', 3, 2), 0)
  assert.equal(estimate(catalog, 'LIVE', 1, 1), 22.5)
  assert.equal(estimate(catalog, 'LIVE', 3, 2), 135)
  const usd = { estimates: { INTERPRET: 0.1 } }
  assert.equal(estimate(usd, 'LIVE', 2, 3), 0.6)
})

test('실행 중에는 제출할 수 없고 고정 응답이 기본이다', async () => {
  const html = await renderToString(createSSRApp(Setup, { catalog, busy: true, submitting: false }))
  assert.match(html, /<input(?=[^>]+checked)(?=[^>]+value="FIXED")[^>]*>/)
  assert.match(html, /<button type="submit"[^>]*disabled/)
})

test('양쪽 완료 쌍의 전달 조건 충족률 100%와 정답 기준 75%를 구분하고 전송 실패 후에도 두 CSV를 제공한다', async () => {
  const html = await renderToString(createSSRApp(Results, { run, comparison }))
  assert.match(html, /비교 가능 1\/1쌍/)
  assert.match(html, /1\/1 실행.*완료 1/s)
  assert.match(html, /점수 전송 실패 1건/)
  assert.match(html, /기준 v1.*후보 v2/s)
  assert.match(html, /해석 F1.*66.67%.*전달된 조건 충족률.*100% \(2\/2\).*정답 기준 일정 반영률.*75% \(3\/4\)/s)
  assert.match(html, /href="\/api\/v1\/benchmarks\/runs\/synthetic\/csv"/)
  assert.match(html, /href="\/api\/v1\/benchmarks\/runs\/candidate\/csv"/)
  assert.match(html, /실행 ID.*synthetic.*hash1.*candidate.*hash2/s)
  assert.match(html, /해석 F1.*0%p/s)
  assert.equal(ratio(null), '—')
  assert.equal(ratio(0), '0%')
})

test('조건이 다른 실행은 이유를 표시하고 개선 폭을 계산하지 않는다', async () => {
  const changed = { ...comparison, solverHash: 'different' }
  const html = await renderToString(createSSRApp(Results, { run, comparison: changed }))
  assert.match(html, /비교 불가.*솔버 설정 다름/)
  assert.doesNotMatch(html, /%p/)
})

test('버전 없는 과거 실행의 실제 ID, 장부 금액, 원본 CSV를 유지한다', async () => {
  const old = {
    runId: 'old', legacyId: 'plan-fixed-01', mode: 'FIXED', status: 'COMPLETED', items: [row],
    provider: 'GMS', unit: 'CREDITS', cost: 12.5, createdAt: null,
  }
  assert.match(runName(old), /버전 기록 없음.*plan-fixed-01/)
  const html = await renderToString(createSSRApp(Results, { run: old, comparison }))
  assert.match(html, /버전 기록 없음/)
  assert.match(html, /plan-fixed-01/)
  assert.match(html, /장부 합계 12.5 크레딧/)
  assert.match(html, /href="\/api\/v1\/benchmarks\/runs\/old\/csv"/)
  assert.doesNotMatch(html, /%p/)
})

test('모의 예시의 원문, 고쳐진 조건, 실제 일정, 양쪽 호출의 트레이스와 해시를 연결한다', async () => {
  const card = { cardId: 3, placeName: '관덕정', nameDesc: '둘째 날에 가자' }
  const day = { type: 'DAY_PIN', cardId: 3, params: { day: 2 }, satisfied: false }
  const detail = { cards: [card], expected: [day], extracted: [], visits: [] }
  const visit = { cardId: 3, date: '2027-04-06', arriveAt: '09:10:00', departAt: '10:10:00' }
  const answer = { ...day, satisfied: true }
  const items = [
    { ...row, detail, metrics: { ...row.metrics, condition_satisfaction: null, preference_satisfaction: null } },
    { ...comparison.items[0], traceId: 'second', traceUrl: 'https://jp.cloud.langfuse.com/project/example/traces/second',
      detail: { ...detail, expected: [answer], extracted: [answer], visits: [visit] } },
  ]
  const html = await renderToString(createSSRApp(Detail, { runs: [run, comparison], items }))
  assert.match(html, /둘째 날에 가자.*개선.*방문 날짜 2일차.*누락.*미반영.*추출.*일정 반영/s)
  assert.match(html, /2027-04-06 09:10–10:10.*관덕정/s)
  assert.match(html, /전달된 조건 충족률 <b[^>]*>100% \(2\/2\)<\/b>.*정답 기준 일정 반영률 <b[^>]*>75% \(3\/4\)<\/b>/s)
  assert.match(html, /traces\/example.*추적 ID example.*hash1.*traces\/second.*추적 ID second.*hash2/s)
  assert.equal(traceLink('javascript:alert(1)'), null)
  assert.equal(traceLink('https://cloud.langfuse.com.example.org/'), null)
})

test('조건 충돌로 일정을 만들지 못한 항목의 정답과 추출값은 개선 판단 없이 따로 표시한다', async () => {
  const date = { type: 'DAY_PIN', cardId: 3, params: { day: 2 }, satisfied: null }
  const detail = {
    cards: [{ cardId: 3, placeName: '관덕정', nameDesc: '둘째 날' }], expected: [date],
    extracted: [{ ...date, params: { day: 1 } }], visits: [],
  }
  const items = [{ ...row, detail, status: 'FAILED', reason: 'CONFLICT', metrics: { feasible: 0 } }]
  const html = await renderToString(createSSRApp(Detail, { runs: [run], items }))
  assert.match(html, /비교 제외.*정답 · 관덕정 · 방문 날짜 2일차.*추출 · 관덕정 · 방문 날짜 1일차/s)
  assert.doesNotMatch(html, /개선|새 오류/)
})

test('중단된 18개 항목에서 완료 15건과 실패 1건만 실행으로 센다', async () => {
  const items = [...Array(15).fill('COMPLETED'), 'FAILED', 'STOPPED', 'STOPPED']
    .map((status, index) => ({ status, scenarioId: String(index), repeat: 1, metrics: {} }))
  const stopped = { runId: 'synthetic', mode: 'LIVE', status: 'STOPPED', items }
  const html = await renderToString(createSSRApp(Results, { run: stopped }))
  assert.match(html, /<progress value="16" max="18"/)
  assert.match(html, /16\/18 실행.*완료 15.*실패 1.*미실행 2/s)
  assert.equal(html.match(/평가 중단으로 건너뜀/g).length, 2)
})

test('과금 미확인과 실행 도중 중단을 미실행이나 성공으로 합치지 않는다', async () => {
  const items = ['UNCERTAIN', 'STOPPED', 'STOPPED'].map((status, index) => ({
    status, scenarioId: String(index), repeat: 1, metrics: {}, traceId: index < 2 ? 'example' : null,
  }))
  const stopped = { runId: 'synthetic', mode: 'LIVE', status: 'STOPPED', items }
  const html = await renderToString(createSSRApp(Results, { run: stopped }))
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
  const request = { requestId: 'same', mode: 'LIVE', promptVersion: 2, repeats: 2, scenarioIds: ['dev01'] }
  await api.startRun(request)
  assert.equal(calls[3][0], '/api/v1/auth/csrf')
  assert.deepEqual(calls[4], ['/api/v1/benchmarks/runs', 'POST', JSON.stringify(request)])
})
