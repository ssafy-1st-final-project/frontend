// DEV 전용 실행의 비용 경계와 이력·상세·비교 화면의 표시 및 요청을 검증합니다.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import {
  activeRuns, availableModels, estimate, initialRun, modelOptions, promptVersionOptions, ratio, runName, runSettings,
  traceLink,
} from '../src/utils/benchmark.js'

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
const { default: Metrics } = await vite.ssrLoadModule('/src/components/benchmark/MetricTable.vue')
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

test('실행 모델의 단가로 견적을 다시 계산하고 없는 모델에 기본 단가를 쓰지 않는다', () => {
  const models = [
    { model: 'gpt-6-luna', estimatedCost: 17 },
    { model: 'gpt-6.1-sol', estimatedCost: 60.64 },
  ]
  const gms = { ...catalog, model: 'gpt-6-luna', models }
  assert.deepEqual(modelOptions(gms), models)
  assert.equal(estimate(gms, 'LIVE', 3, 2), 102)
  assert.equal(estimate(gms, 'LIVE', 3, 2, 'gpt-6.1-sol'), 363.84)
  assert.equal(estimate(gms, 'LIVE', 20, 1, 'gpt-6.1-sol'), 1212.8)
  assert.equal(estimate(gms, 'FIXED', 3, 2, 'gpt-6.1-sol'), 0)
  assert.ok(Number.isNaN(estimate(gms, 'LIVE', 1, 1, 'gpt-4o-mini')))
  assert.ok(Number.isNaN(estimate({ ...gms, models: [] }, 'LIVE', 1, 1)))
  assert.deepEqual(modelOptions(catalog), [{ model: 'test', estimatedCost: 22.5 }])
  assert.ok(Number.isNaN(estimate(catalog, 'LIVE', 1, 1, 'gpt-6.1-sol')))
})

test('GMS 실평가에서 다른 모델만 선택할 수 있고 완료한 모델은 다시 열린다', async () => {
  const luna = { ...run, model: 'gpt-6-luna', status: 'RUNNING' }
  const sol = { ...run, model: 'gpt-6.1-sol', status: 'RUNNING', runId: 'sol' }
  const models = [{ model: luna.model, estimatedCost: 17 }, { model: sol.model, estimatedCost: 60.64 }]
  const gms = { ...catalog, model: luna.model, models }
  const active = activeRuns([luna, run, { ...run, status: 'RUNNING', settingsHash: null }, sol])
  assert.deepEqual(active, [luna, sol])
  assert.deepEqual(availableModels(gms, active), [])
  assert.deepEqual(availableModels(gms, [luna]), [models[1]])
  assert.deepEqual(availableModels(gms, [sol]), [models[0]])
  assert.deepEqual(availableModels(gms, activeRuns([{ ...sol, status: 'STOPPED' }])), models)
  for (const other of [{ mode: 'FIXED' }, { mode: 'REPLAY' }, { provider: 'OPENAI' }, { model: 'old' }]) {
    assert.deepEqual(availableModels(gms, [{ ...luna, ...other }]), [])
  }
  const render = running => renderToString(createSSRApp(Setup, {
    catalog: gms, active: running, open: true, busy: false, submitting: false,
  }))
  const one = await render([luna])
  assert.match(one, /gpt-6.1-sol도 함께 실행/)
  assert.match(one, /<input(?=[^>]*value="FIXED")[^>]*disabled/)
  assert.match(one, /<button type="submit"[^>]*disabled/)
  const both = await render(active)
  assert.match(both, /<fieldset[^>]*disabled/)
  assert.match(both, /진행 중인 평가가 끝나면/)
})

test('접수 중에는 제출할 수 없고 고정 응답이 기본이다', async () => {
  const html = await renderToString(createSSRApp(Setup, { catalog, busy: true, submitting: false }))
  assert.match(html, /<input(?=[^>]+checked)(?=[^>]+value="FIXED")[^>]*>/)
  assert.match(html, /<button type="submit"[^>]*disabled/)
  assert.match(html, /무료 점검.*실제 모델/s)
  assert.doesNotMatch(html, /id="benchmark-model"/)
})

test('실행에 들어간 예시와 반복 횟수를 되돌리고, 기준 실행과 다르면 같게 맞추는 버튼만 보여 준다', async () => {
  assert.deepEqual(runSettings({ items: [
    { scenarioId: 'dev02', repeat: 1 }, { scenarioId: 'dev01', repeat: 2 }, { scenarioId: 'dev02', repeat: 2 },
  ] }), { scenarioIds: ['dev02', 'dev01'], repeats: 2 })
  assert.deepEqual(runSettings(null), { scenarioIds: [], repeats: 0 })
  assert.match(runName({ ...run, items: [row, { ...row, repeat: 2 }] }), /v1 · test · syntheti · 실제 모델 · 완료 · 예시 1개×2회/)

  const twice = { ...run, items: [row, { ...row, repeat: 2 }] }
  const differs = await renderToString(createSSRApp(Setup, { catalog, busy: false, submitting: false, reference: twice }))
  assert.match(differs, /기준 실행\(v1\): 예시 1개 × 2회/)
  assert.match(differs, /같은 예시·반복으로 맞추기/)
  const same = await renderToString(createSSRApp(Setup, { catalog, busy: false, submitting: false, reference: run }))
  assert.match(same, /기준 실행\(v1\)과 같은 예시·반복입니다/)
  assert.doesNotMatch(same, /맞추기/)
  // 패널을 열면 기준의 예시·반복을 불러와 건수가 맞고, 응답 방식은 무료 점검 그대로입니다.
  const seeded = await renderToString(createSSRApp(Setup, { catalog, busy: false, submitting: false, reference: twice, open: true }))
  assert.match(seeded, /기준 실행\(v1\)과 같은 예시·반복입니다/)
  assert.match(seeded, /2건 무료 점검 실행/)
  assert.match(seeded, /<input(?=[^>]+checked)(?=[^>]+value="FIXED")[^>]*>/)
  // 불러올 수 없는 기준(범위 밖 반복, 사라진 예시)은 기본값 1건입니다.
  const tooMany = { ...run, items: [{ ...row, repeat: 11 }] }
  for (const reference of [tooMany, { ...run, items: [{ ...row, scenarioId: 'dev99' }] }]) {
    const html = await renderToString(createSSRApp(Setup, { catalog, busy: false, submitting: false, reference, open: true }))
    assert.match(html, /1건 무료 점검 실행/)
  }
  const unknown = { ...run, items: [{ ...row, scenarioId: 'dev99' }] }
  const hidden = await renderToString(createSSRApp(Setup, { catalog, busy: false, submitting: false, reference: unknown }))
  assert.doesNotMatch(hidden, /기준 실행\(/)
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
  assert.match(html, /조건별 기록이 없는 실행이라 달라진 조건을 계산할 수 없습니다/)
  assert.equal(ratio(null), '—')
  assert.equal(ratio(0), '0%')
})

test('두 버전에서 달라진 조건을 메모 원문, 각 버전의 추출 여부, 일정 반영 차이와 함께 먼저 보여 준다', async () => {
  const card = { cardId: 3, placeName: '관덕정', nameDesc: '둘째 날에 가자' }
  const day = { type: 'DAY_PIN', cardId: 3, params: { day: 2 }, satisfied: false }
  const answer = { ...day, satisfied: true }
  const visits = [{ cardId: 3, date: '2027-04-05', arriveAt: '09:10:00', departAt: '10:10:00' }]
  const base = { ...run, items: [{ ...row, detail: { cards: [card], expected: [day], extracted: [], visits } }] }
  const candidate = {
    ...comparison,
    items: [{ ...comparison.items[0], detail: { cards: [card], expected: [answer], extracted: [answer], visits } }],
  }
  const html = await renderToString(createSSRApp(Results, {
    run: base, comparison: candidate, titles: { dev01: '제주시 유적' },
  }))
  assert.match(html, /달라진 조건.*새 오류 <b[^>]*>0<\/b>건.*개선 <b[^>]*>1<\/b>건/s)
  assert.match(html, /dev01<\/b> 제주시 유적.*둘째 날에 가자.*관덕정.*정답 조건.*방문 날짜 2일차/s)
  assert.match(html, /기준 v1.*누락.*일정 미반영.*후보 v2.*추출.*일정 반영/s)
  assert.doesNotMatch(html, /이 차이로|우연히/)
  assert.match(html, /1회 중 1회.*1회차 상세/s)
  assert.match(html, /dev01<\/b> 1회차.*개선 1/s)
})

test('추출 결과는 같고 최종 일정의 반영만 다른 조건과 방문 일정 차이를 따로 보여 준다', async () => {
  const card = { cardId: 3, placeName: '관덕정', nameDesc: '둘째 날에 가자' }
  const day = { type: 'DAY_PIN', cardId: 3, params: { day: 2 } }
  const detail = kept => ({ cards: [card], expected: [{ ...day, satisfied: kept }], extracted: [{ ...day, satisfied: kept }], visits: [] })
  const base = { ...run, items: [{ ...row, scheduleHash: 'first', detail: detail(false) }] }
  const candidate = { ...comparison, items: [{ ...comparison.items[0], scheduleHash: 'second', detail: detail(true) }] }
  const html = await renderToString(createSSRApp(Results, { run: base, comparison: candidate }))
  assert.match(html, /새 오류 <b[^>]*>0<\/b>건.*개선 <b[^>]*>0<\/b>건.*일정 반영만 다름 <b[^>]*>1<\/b>건/s)
  assert.match(html, /방문 일정이 다른 쌍 <b[^>]*>1<\/b>\/1/)
  assert.match(html, /둘째 날에 가자.*기준 v1.*추출.*일정 미반영.*후보 v2.*추출.*일정 반영/s)
  assert.match(html, /dev01<\/b> 1회차.*일정 반영만 다름 1.*방문 일정 다름/s)
  assert.doesNotMatch(html, /결과 같음/)
})

test('한쪽이 끝나지 않은 쌍은 집계에서 빼고 실행별 상태를 맨 위에 요약한다', async () => {
  const base = { ...run, items: [row, { ...row, repeat: 2 }] }
  const candidate = {
    ...comparison,
    items: [comparison.items[0], { ...comparison.items[0], repeat: 2, status: 'FAILED', reason: 'MODEL_FAILED' }],
  }
  const html = await renderToString(createSSRApp(Results, { run: base, comparison: candidate }))
  assert.match(html, /비교 가능 1\/2쌍/)
  assert.match(html, /공통 회차 중 미완료 1쌍/)
  assert.match(html, /후보 v2: 완료 1, 실패 1 \/ 2/)
  assert.match(html, /모델 호출에 실패했어요/)
})

test('예시와 반복이 다른 두 실행은 공통 회차로 집계하고 한쪽에만 있는 행의 반대 칸을 비운다', async () => {
  const base = { ...run, items: [row, { ...row, scenarioId: 'dev02' }] }
  const other = { ...comparison, items: [...comparison.items, { ...comparison.items[0], repeat: 2 }] }
  const html = await renderToString(createSSRApp(Results, { run: base, comparison: other }))
  assert.match(html, /비교 가능 1\/1쌍/)
  assert.match(html, /기준에만 1회 · 후보에만 1회/)
  assert.doesNotMatch(html, /비교 불가|공통 회차 중 미완료/)
  assert.deepEqual([...html.matchAll(/id="case-(dev\d+\/\d+)"/g)].map(match => match[1]),
    ['dev01/1', 'dev01/2', 'dev02/1'])
  const [, repeat, scenario] = html.split(/id="case-(?:dev01\/2|dev02\/1)"/)
  assert.match(repeat, /기준에 해당 회차 없음.*후보.*집계 제외/s)
  assert.match(scenario, /기준.*후보에 해당 회차 없음.*집계 제외/s)
})

test('공통 회차가 없으면 빈칸을 유지하고 비교 점수는 표시하지 않는다', async () => {
  const other = { ...comparison, items: [{ ...comparison.items[0], scenarioId: 'dev03' }] }
  const html = await renderToString(createSSRApp(Results, { run, comparison: other }))
  assert.match(html, /공통 예시·회차 없음/)
  assert.match(html, /후보에 해당 회차 없음.*기준에 해당 회차 없음/s)
  assert.doesNotMatch(html, /비교 가능|결과 같음|class="figures"/)
})

test('단일 실행의 지표는 완료한 건만 집계했다고 안내하고 차이 열을 두지 않는다', async () => {
  const html = await renderToString(createSSRApp(Metrics, { runs: [run], pairs: [[row]] }))
  assert.match(html, /완료한 1건만 집계합니다/)
  assert.match(html, /완료한 건만 더했습니다/)
  assert.doesNotMatch(html, /비교한 쌍|후보 − 기준|%p/)
})

test('실행 패널은 정답 검토를 완료로 안내하지 않고, 하나의 동의 체크에서 검토 확인과 비용 동의를 함께 받는다', async () => {
  const source = await readFile(new URL('../src/components/benchmark/BenchmarkSetup.vue', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /정답을 검토했으며|정답을 확인한 개발용/)
  assert.match(source, /검토 여부는 이 화면에 표시되지 않습니다/)
  assert.equal(source.match(/v-model="confirmed"/g).length, 1)
  assert.match(source, /class="consent">[\s\S]*?정답을 두 사람이 검토했음을 확인했습니다[\s\S]*?예상 비용[\s\S]*?비용 발생에 동의합니다[\s\S]*?<\/label>/)
})

test('첫 요약은 기준과 후보를 라벨로 구분하고 같은 값이면 변동 없음으로 표시한다', async () => {
  const html = await renderToString(createSSRApp(Results, { run, comparison }))
  assert.match(html, /누락한 정답 조건.*기준 2건.*후보 2건.*\(변동 없음\)/s)
  assert.match(html, /해석 F1.*기준 66.67%.*후보 66.67%.*\(변동 없음\)/s)
})

test('같은 프롬프트로 실행한 두 모델의 설정 차이와 회차별 누락·잘못 추가를 나란히 표시한다', async () => {
  const day = { type: 'DAY_PIN', cardId: 1, params: { day: 2 }, satisfied: true }
  const detail = { cards: [{ cardId: 1, nameDesc: '둘째 날' }], expected: [day], extracted: [], visits: [] }
  const first = { ...row, detail, metrics: { ...row.metrics, missing: 1 } }
  const second = { ...first, repeat: 2 }
  const base = { ...run, items: [first, second] }
  const other = {
    ...run, runId: 'another', model: 'other', settingsHash: 'new', validatorHash: 'new',
    methodHash: 'new', scorerHash: 'new',
    items: [
      { ...second, model: 'other' },
      { ...first, model: 'other', detail: { ...detail, extracted: [day, { ...day, params: { day: 1 } }] },
        metrics: { ...row.metrics, missing: 0, extra: 1 } },
    ],
  }
  const runs = [base, other]
  const html = await renderToString(createSSRApp(Results, { run: base, comparison: other }))
  assert.match(html, /비교 가능 2\/2쌍.*같은 프롬프트 v1.*기준 test → 후보 other/s)
  assert.match(html, /호출 설정·검증기·채점 코드·평가 코드/)
  assert.doesNotMatch(html, /모델·설정·입력·정답·채점 기준이 같습니다|비교 불가/)
  const cases = html.slice(html.indexOf('id="cases-title"'))
  assert.match(cases, /기준 v1 · test.*후보 v1 · other/s)
  assert.equal(cases.match(/class="case-toggle"/g).length, 2)
  assert.match(cases, /dev01<\/b> 1회차.*기준.*누락 1 · 잘못 추가 0.*후보.*누락 0 · 잘못 추가 1.*dev01<\/b> 2회차/s)
  const opened = await renderToString(createSSRApp(Detail, { runs, items: [first, other.items[1]] }))
  assert.match(opened, /기준 v1 · test.*후보 v1 · other.*둘째 날.*누락.*추출.*추가 안 함.*잘못 추가/s)
})

test('조건이 다른 실행은 집계를 막고 기준과 후보의 예시 목록을 분리한다', async () => {
  const changed = { ...comparison, solverHash: 'different' }
  const html = await renderToString(createSSRApp(Results, { run, comparison: changed }))
  assert.match(html, /비교 불가.*솔버 설정 다름/s)
  assert.doesNotMatch(html, /%p/)
  assert.doesNotMatch(html, /달라진 조건/)
  assert.match(html, /aria-label="기준 실행 결과".*case-body-synthetic\/0.*aria-label="후보 실행 결과".*case-body-candidate\/0/s)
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
  assert.match(html, /실제 사용 비용.*12\.5 크레딧/s)
  assert.match(html, /무료 점검 결과라 버전 성능 비교에서 제외됩니다/)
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
  assert.match(html, /둘째 날에 가자.*방문 날짜 2일차.*개선.*누락.*일정 미반영.*추출.*일정 반영/s)
  assert.match(html, /2027-04-06.*방문 없음.*09:10–10:10.*관덕정.*조건 해석이 달라진 카드/s)
  assert.match(html, /전달된 조건 충족률<\/dt><dd[^>]*>100% \(2\/2\)<\/dd>.*정답 기준 일정 반영률<\/dt><dd[^>]*>75% \(3\/4\)<\/dd>/s)
  assert.match(html, /traces\/example.*추적 ID<\/dt><dd[^>]*>example<.*hash1.*traces\/second.*추적 ID<\/dt><dd[^>]*>second<.*hash2/s)
  assert.equal(traceLink('javascript:alert(1)'), null)
  assert.equal(traceLink('https://cloud.langfuse.com.example.org/'), null)
})

test('전체 지표에는 같은 쌍의 실현 가능한 조건 수와 실제 반영 수, 표본 범위와 차이를 표시한다', async () => {
  const measured = reflected => ({
    ...row, metrics: { ...row.metrics, achievable_reflected: reflected, achievable_conditions: 2 },
  })
  const html = await renderToString(createSSRApp(Metrics, {
    runs: [run, comparison], pairs: [[measured(2), measured(0)], [row, measured(2)]],
  }))
  assert.match(html, /정답 기준 일정 반영률.*75% \(6\/8\).*실현 가능한 조건 기준 반영률.*2쌍 중 1쌍 집계.*100% \(2\/2\).*0% \(0\/2\).*100%p/s)
  const missing = await renderToString(createSSRApp(Metrics, { runs: [run], pairs: [[row]] }))
  assert.match(missing, /실현 가능한 조건 기준 반영률.*측정 불가/s)
})

test('장소별로 제외 사유와 상대편 방문 시각을 맞추고 저장 일정에서 복원한 반영률을 표시한다', async () => {
  const cards = [{ cardId: 2, placeName: '골막식당' }, { cardId: 6, nameDesc: '제주시청 근처 국밥' }]
  const detail = { cards, expected: [], extracted: [], visits: [] }
  const closed = { cardId: 2, reasonCode: 'WINDOW_CONFLICT', reasonText: '영업시간과 겹치는 시간은 60분입니다.' }
  const unlocated = { cardId: 6, reasonCode: 'NO_LOCATION', reasonText: '위치 미지정' }
  const visit = { cardId: 2, date: '2027-04-06', arriveAt: '09:10:00', departAt: '11:10:00' }
  const metrics = { ...row.metrics, reflected: 2, expected_conditions: 6, achievable_reflected: 2, achievable_conditions: 2 }
  const left = { ...row, metrics, detail: { ...detail, exclusions: [closed, unlocated], reconstructed: true,
    originalMetrics: { interpretation_f1: 5 / 6 } } }
  const right = { ...row, detail: { ...detail, exclusions: [unlocated], visits: [visit] } }
  const html = await renderToString(createSSRApp(Detail, { runs: [run, comparison], items: [left, right] }))
  assert.match(html, /장소별 제외 사유.*기준 v1 · test.*후보 v2 · test.*골막식당.*60분입니다.*방문.*2027-04-06 09:10–11:10.*제주시청 근처 국밥.*위치 미지정.*위치 미지정/s)
  assert.match(html, /정답 기준 일정 반영률.*33.33% \(2\/6\).*실현 가능한 조건 기준 반영률.*100% \(2\/2\).*저장된 일정으로 재산출/s)
  assert.match(html, /실행 당시 해석 F1은 83.33%/)
  const failed = await renderToString(createSSRApp(Detail, {
    runs: [run, comparison], items: [left, { ...right, status: 'FAILED', reason: 'CONFLICT' }],
  }))
  assert.match(failed, /장소별 제외 사유.*실패 · 일정 없음/s)
  assert.doesNotMatch(failed, /09:10–11:10/)
})

test('제외된 장소가 없는 경우와 저장된 제외 사유가 없는 과거 이력을 구분한다', async () => {
  const detail = { cards: [], expected: [], extracted: [], visits: [] }
  const empty = { ...row, detail: { ...detail, exclusions: [] } }
  const html = await renderToString(createSSRApp(Detail, { runs: [run, comparison], items: [empty, { ...row, detail }] }))
  assert.match(html, /기준 · .*제외된 장소가 없습니다.*후보 · .*제외 사유 기록이 없습니다/s)
  assert.match(html, /실현 가능한 조건 기준 반영률.*측정 불가/s)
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
  assert.doesNotMatch(html, /개선|새 오류|조건이 없는 카드/)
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

test('근거 검사 때문에 같은 예시만 건너뛴 경우에 다음 예시의 완료 결과를 함께 표시한다', async () => {
  const items = [
    { scenarioId: 'dev06', repeat: 1, status: 'FAILED', reason: 'EVIDENCE_LIMIT', metrics: {} },
    { scenarioId: 'dev06', repeat: 2, status: 'STOPPED', reason: 'SCENARIO_EVIDENCE_LIMIT', metrics: {} },
    { scenarioId: 'dev07', repeat: 1, status: 'COMPLETED', metrics: {} },
  ]
  const run = { runId: 'synthetic', mode: 'LIVE', status: 'FAILED', items }
  const html = await renderToString(createSSRApp(Results, { run }))
  assert.match(runName(run), /일부 실패/)
  assert.match(html, /일부 실패.*2\/3 실행.*완료 1.*실패 1.*미실행 1/s)
  assert.match(html, /미실행 · 같은 예시의 앞선 회차.*dev07.*완료/s)
  assert.doesNotMatch(html, /평가 중단으로 건너뜀|SCENARIO_EVIDENCE_LIMIT/)
  const detail = await renderToString(createSSRApp(Detail, { runs: [run], items: [items[1]] }))
  assert.equal(detail.match(/같은 예시의 앞선 회차/g).length, 1)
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
  const request = {
    requestId: 'same', mode: 'LIVE', promptVersion: 2, model: 'gpt-6.1-sol', estimatedCost: 121.28,
    provider: 'GMS', repeats: 2, scenarioIds: ['dev01'],
  }
  await api.startRun(request)
  assert.equal(calls[3][0], '/api/v1/auth/csrf')
  assert.deepEqual(calls[4], ['/api/v1/benchmarks/runs', 'POST', JSON.stringify(request)])
})

test('처음 기준은 최신순 목록의 첫 실제 모델 실행이고, 없으면 가장 최근 기록, 빈 목록이면 없음이다', () => {
  const fixed = { runId: 'fixed', mode: 'FIXED' }
  const newer = { runId: 'live-new', mode: 'LIVE' }
  const older = { runId: 'live-old', mode: 'LIVE' }
  assert.equal(initialRun([fixed, newer, older]).runId, 'live-new')
  assert.equal(initialRun([fixed, { runId: 'replay', mode: 'REPLAY' }]).runId, 'fixed')
  assert.equal(initialRun([]), null)
})
