// 비교 가능성, 분모 합산, 같은 예시·반복에서 고쳐진 조건과 새 오류를 검증합니다.
import assert from 'node:assert/strict'
import test from 'node:test'
import { compareRuns, summarize } from '../src/utils/benchmarkComparison.js'
import { conditionRows } from '../src/utils/benchmarkConditions.js'

const run = {
  mode: 'LIVE', status: 'COMPLETED', provider: 'GMS', unit: 'CREDITS', model: 'mock',
  settingsHash: 'settings', validatorHash: 'validator', solverHash: 'solver', scorerHash: 'scorer',
  methodHash: 'method', standardsHash: 'standards', promptName: 'itinerary-conditions',
  promptHash: 'hash1', promptSource: 'LANGFUSE', promptVersion: 1, runId: 'base',
  items: ['dev01', 'dev02'].flatMap(scenarioId => [1, 2].map(repeat => ({
    scenarioId, repeat, promptHash: 'hash1', inputHash: scenarioId, answerHash: 'answer', status: 'COMPLETED', model: 'mock',
  }))),
}
const candidate = {
  ...run, runId: 'candidate', promptVersion: 2, promptHash: 'hash2',
  items: run.items.toReversed().map(item => ({ ...item, promptHash: 'hash2' })),
}

test('응답 순서에 상관없이 같은 예시 ID와 반복 번호를 연결하고 한쪽이 실패한 쌍만 제외한다', () => {
  const right = structuredClone(candidate)
  right.items[0].status = 'FAILED'
  right.items[1].status = 'STOPPED'
  const { pairs, reasons } = compareRuns(run, right)
  assert.deepEqual(reasons, [])
  assert.equal(pairs.length, 2)
  assert.deepEqual(pairs[0], [run.items[0], right.items[3]])
  assert.deepEqual(pairs[1], [run.items[1], right.items[2]])
})

test('버전·출처·모델 설정·입력·정답·검증기·솔버·채점 기준과 반복 집합이 맞지 않으면 비교하지 않는다', () => {
  const changed = (fields) => ({ ...candidate, ...fields })
  const alteredItem = fields => changed({ items: [{ ...candidate.items[0], ...fields }, ...candidate.items.slice(1)] })
  const cases = [
    [changed({ runId: 'base' }), '같은 실행 ID'],
    [changed({ promptVersion: null }), '버전 기록 없음'], [changed({ promptVersion: 1 }), '같은 버전'],
    [changed({ promptSource: 'BUILTIN' }), 'Langfuse'], [changed({ promptHash: '' }), 'Langfuse'],
    [changed({ mode: 'REPLAY' }), '재생'], [changed({ mode: 'FIXED' }), '고정'],
    [changed({ status: 'RUNNING' }), '실행 중'], [changed({ provider: 'OPENAI' }), '제공자'],
    [changed({ unit: 'USD' }), '비용 단위'], [changed({ model: 'other' }), '모델'],
    [changed({ settingsHash: 'different' }), '호출 설정'], [changed({ solverHash: 'other' }), '솔버'],
    [changed({ validatorHash: 'different' }), '검증기'], [changed({ standardsHash: 'different' }), '채점 기준'],
    [changed({ methodHash: null }), '평가 코드'], [changed({ scorerHash: 'different' }), '채점 코드'],
    [changed({ items: candidate.items.slice(1) }), '반복 횟수'], [alteredItem({ scenarioId: 'dev03' }), '예시'],
    [alteredItem({ model: 'other' }), '실행 모델'], [alteredItem({ repeat: 1 }), '중복'],
    [alteredItem({ promptHash: 'different' }), '프롬프트 해시'],
    [alteredItem({ promptHash: null }), '프롬프트 해시 누락'],
    [alteredItem({ inputHash: 'other' }), '입력'], [alteredItem({ answerHash: null }), '정답'],
    [changed({ items: candidate.items.map(item => ({ ...item, status: 'FAILED' })) }), '완료한 항목 없음'],
  ]
  for (const [right, reason] of cases) {
    const result = compareRuns(run, right)
    assert.deepEqual(result.pairs, [])
    assert.ok(result.reasons.some(message => message.includes(reason)), reason)
  }
})

test('행별 비율의 평균 대신 분자와 분모를 각각 합산하고 비용과 응답 시간도 선택한 쌍만 집계한다', () => {
  const items = [
    { cost: 1, latencyMs: 1000, metrics: {
      proposed: 3, rejected_evidence: 1, delivered: 2, satisfied: 2, expected_conditions: 4, reflected: 3,
      conditions: 2, matched_conditions: 2, missing: 2, extra: 0, violation_count: 0,
    } },
    { cost: 3, latencyMs: 3000, metrics: {
      proposed: 1, rejected_evidence: 0, delivered: 1, satisfied: 0, expected_conditions: 1, reflected: 0,
      conditions: 1, matched_conditions: 0, missing: 1, extra: 1, violation_count: 1,
    } },
  ]
  assert.deepEqual(summarize(items), {
    f1: 4 / 8, fulfillment: 2 / 3, preference: 3 / 5, evidence: 1 / 4,
    delivered: 3, satisfied: 2, reflected: 3, expected: 5, missing: 3, extra: 1,
    violations: 1, cost: 4, average: 2, median: 2000, p95: 3000,
  })
  const empty = summarize([{ cost: 0, latencyMs: 0, metrics: { delivered: 0, proposed: 0, expected_conditions: 0 } }])
  assert.equal(empty.fulfillment, null)
  assert.equal(empty.preference, null)
  assert.equal(empty.evidence, null)
})

test('모델이 맞힌 조건과 일정 반영을 구분하고 새로 틀린 날짜·잘못 추가한 조건·반복 차이를 함께 찾는다', () => {
  const date = { type: 'DAY_PIN', cardId: 1, params: { day: 2 }, satisfied: true }
  const wrongDate = { ...date, params: { day: 1 }, satisfied: false }
  const stay = { type: 'DURATION', cardId: 2, params: { minutes: 75 }, satisfied: true }
  const time = { type: 'TIME_WINDOW', cardId: 3, params: { start: '09:00', end: '12:00' }, satisfied: true }
  const item = (extracted, repeat = 1) => ({
    scenarioId: 'dev01', repeat, status: 'COMPLETED', detail: { cards: [], expected: [date, stay, time], extracted },
  })
  const left = item([date, time])
  const right = item([wrongDate, stay, { ...time, params: { end: '12:00', start: '09:00' } }])
  const rows = conditionRows([{ items: [left] }, { items: [right, item([date, stay, time], 2)] }], [left, right])
  assert.deepEqual(rows.map(row => row.change), ['새 오류', '개선', '', '새 오류'])
  assert.deepEqual(rows[1].results.map(result => result.label), ['누락', '추출'])
  assert.equal(rows[1].results[0].satisfied, true)
  assert.equal(rows[0].results[1].varies, true)
  assert.equal(rows[2].results[1].varies, false)
  assert.equal(rows[3].results[1].label, '잘못 추가')
})
