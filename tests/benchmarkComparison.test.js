// 비교 가능성, 분모 합산, 같은 예시·반복에서 고쳐진 조건과 새 오류를 검증합니다.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  comparablePartners, compareRuns, comparisonOptions, resolveAutoPair, summarize, summarizeAchievable,
} from '../src/utils/benchmarkComparison.js'
import { collectChanges, conditionRows, rowKind } from '../src/utils/benchmarkConditions.js'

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
const rerun = { ...run, runId: 'rerun' }
const otherModel = {
  ...run, runId: 'other-model', model: 'other',
  items: run.items.toReversed().map(item => ({ ...item, model: 'other' })),
}

test('기준과 후보를 펼치면 고른 실행은 빠지고 같은 모델의 다른 실행은 남는다', () => {
  const runs = [run, candidate, rerun, otherModel]
  const visible = options => options.filter(option => !option.hidden).map(option => option.run)
  const initial = comparisonOptions(runs, run.runId, '')
  assert.deepEqual(visible(initial.base), [candidate, rerun, otherModel])
  assert.deepEqual(visible(initial.candidate), [candidate, rerun, otherModel])
  assert.equal(initial.hideClear, true)
  for (const [left, right] of [[run, candidate], [candidate, run]]) {
    const choices = comparisonOptions(runs, left.runId, right.runId)
    assert.deepEqual(visible(choices.base), [rerun, otherModel])
    assert.deepEqual(visible(choices.candidate), [rerun, otherModel])
    assert.equal(choices.base.find(option => option.hidden).run, left)
    assert.equal(choices.candidate.find(option => option.hidden).run, right)
    assert.equal(choices.hideClear, false)
  }
})

test('남는 실행이 없어도 두 선택값은 유지하고 후보를 해제할 수 있다', () => {
  const single = comparisonOptions([run], run.runId, '')
  assert.deepEqual(single.base, [{ run, hidden: true }])
  assert.deepEqual(single.candidate, [])
  const pair = comparisonOptions([run, candidate], run.runId, candidate.runId)
  assert.deepEqual(pair.base, single.base)
  assert.deepEqual(pair.candidate, [{ run: candidate, hidden: true }])
  assert.equal(pair.hideClear, false)
})

test('입력과 해시가 같아도 한쪽만 시간대 통합 기준으로 재채점됐으면 합산하지 않는다', () => {
  const reviewed = source => ({ ...source, items: source.items.map(item => ({ ...item, detail: { reconstructed: true } })) })
  assert.deepEqual(compareRuns(run, reviewed(otherModel)).reasons, ['한쪽만 현재 기준으로 재채점됨'])
  assert.equal(compareRuns(reviewed(run), reviewed(otherModel)).pairs.length, run.items.length)
})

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

test('예시와 반복 횟수가 달라도 양쪽의 모든 회차를 정렬하고 공통 완료 쌍만 집계한다', () => {
  const extraRepeat = { ...candidate.items[0], repeat: 10 }
  const failed = { ...candidate.items[0], status: 'FAILED' }
  const left = { ...run, items: run.items.toReversed() }
  const right = { ...candidate, items: [extraRepeat, failed, candidate.items[1]] }
  const rows = [
    [run.items[0], null], [run.items[1], null],
    [run.items[2], candidate.items[1]], [run.items[3], failed], [null, extraRepeat],
  ]
  for (const [a, b, expected] of [[left, right, rows], [right, left, rows.map(([x, y]) => [y, x])]]) {
    const result = compareRuns(a, b)
    assert.deepEqual(result.reasons, [])
    assert.deepEqual(result.rows, expected)
    assert.equal(result.commonCount, 2)
    assert.deepEqual(result.pairs, [expected[2]])
  }
})

test('같은 예시라도 공통 회차가 없으면 빈칸으로 표시하고 집계와 자동 연결에서 제외한다', () => {
  const left = { ...run, items: [run.items[0]] }
  const right = { ...candidate, items: [candidate.items[2]] }
  const result = compareRuns(left, right)
  assert.deepEqual(result.rows, [[left.items[0], null], [null, right.items[0]]])
  assert.equal(result.commonCount, 0)
  assert.deepEqual(result.pairs, [])
  assert.ok(result.reasons.length)
  assert.deepEqual(comparablePartners(left, [right]), [])
  assert.equal(resolveAutoPair({ runId: right.runId, baseId: left.runId }, [left, right],
    { selectedId: right.runId, comparisonId: '' }).status, 'drop')
})

test('공통 회차를 모두 실패하거나 중단했어도 기록과 빈칸을 구분한다', () => {
  const failed = { ...candidate.items[1], status: 'FAILED' }
  const stopped = { ...candidate.items[0], status: 'STOPPED' }
  const result = compareRuns(run, { ...candidate, items: [stopped, failed] })
  assert.equal(result.commonCount, 2)
  assert.deepEqual(result.pairs, [])
  assert.deepEqual(result.rows.map(([, right]) => right), [null, null, failed, stopped])
  assert.ok(result.reasons.some(message => message.includes('완료한 항목 없음')))
})

test('일부만 겹쳐도 중복 회차나 공통 입력·정답 불일치를 무시하지 않는다', () => {
  const common = candidate.items[0]
  for (const [items, reason] of [
    [[common, common], '중복'],
    [[common, { ...candidate.items[1], inputHash: 'other' }], '입력'],
    [[common, { ...candidate.items[1], answerHash: null }], '정답'],
  ]) {
    const result = compareRuns(run, { ...candidate, items })
    assert.deepEqual(result.pairs, [])
    assert.ok(result.reasons.some(message => message.includes(reason)), reason)
  }
})

test('같은 버전의 재실행과 모델별 실행을 모두 예시·회차에 맞춰 비교한다', () => {
  for (const right of [rerun, otherModel]) {
    const { pairs, reasons, differences } = compareRuns(run, right)
    assert.deepEqual(reasons, [])
    assert.deepEqual(differences, [])
    assert.deepEqual(pairs.map(([a, b]) => [a.scenarioId, a.repeat, b.scenarioId, b.repeat, a.model, b.model]),
      run.items.map(item => [item.scenarioId, item.repeat, item.scenarioId, item.repeat, run.model, right.model]))
  }
})

test('모델과 함께 달라진 호출 설정·검증기·채점 및 평가 코드를 알리고 같은 모델에서는 차이를 차단한다', () => {
  const changes = { settingsHash: 's2', validatorHash: 'v2', scorerHash: 'c2', methodHash: 'm2' }
  const right = { ...otherModel, ...changes }
  const result = compareRuns(run, right)
  assert.deepEqual(result.reasons, [])
  assert.deepEqual(result.differences, ['호출 설정', '검증기', '채점 코드', '평가 코드'])
  assert.equal(result.pairs.length, run.items.length)
  assert.deepEqual(compareRuns(right, run).differences, result.differences)
  const blocked = compareRuns(run, { ...rerun, ...changes })
  assert.deepEqual(blocked.pairs, [])
  assert.deepEqual(blocked.reasons, result.differences.map(label => `${label} 다름`))
})

test('같은 버전의 모델 비교에서도 필수 기록이 빠지거나 비교 조건이 어긋나면 집계하지 않는다', () => {
  const changedItem = fields => ({ items: [{ ...otherModel.items[0], ...fields }, ...otherModel.items.slice(1)] })
  const cases = [
    [{ runId: run.runId }, '같은 실행 ID'], [{ runId: null }, '실행 ID 기록 없음'],
    [{ promptName: 'other' }, '프롬프트 이름'], [{ promptHash: 'other' }, '같은 버전의 프롬프트 해시'],
    [{ promptSource: 'FIXED' }, 'Langfuse'], [{ mode: 'REPLAY' }, '재생'], [{ status: 'PENDING' }, '실행 중'],
    [{ model: null }, '모델 기록 없음'], [{ provider: 'OPENAI' }, '제공자'], [{ unit: 'USD' }, '비용 단위'],
    [{ settingsHash: null }, '호출 설정'], [{ validatorHash: null }, '검증기'],
    [{ scorerHash: null }, '채점 코드'], [{ methodHash: null }, '평가 코드'],
    [{ solverHash: 'other' }, '솔버 설정'], [{ standardsHash: 'other' }, '채점 기준'],
    [changedItem({ model: run.model }), '실행 모델'], [changedItem({ promptHash: null }), '해시 누락'],
    [changedItem({ inputHash: 'other' }), '입력'], [changedItem({ answerHash: 'other' }), '정답'],
    [changedItem({ repeat: 1 }), '중복'],
  ]
  for (const [fields, reason] of cases) {
    const result = compareRuns(run, { ...otherModel, ...fields })
    assert.deepEqual(result.pairs, [])
    assert.ok(result.reasons.some(message => message.includes(reason)), reason)
  }
})

test('다른 버전은 출처·모델 설정·입력·정답·검증기·솔버·채점 기준이 맞아야 비교한다', () => {
  const changed = (fields) => ({ ...candidate, ...fields })
  const alteredItem = fields => changed({ items: [{ ...candidate.items[0], ...fields }, ...candidate.items.slice(1)] })
  const cases = [
    [changed({ runId: 'base' }), '같은 실행 ID'],
    [changed({ promptVersion: null }), '버전 기록 없음'],
    [changed({ promptSource: 'BUILTIN' }), 'Langfuse'], [changed({ promptHash: '' }), 'Langfuse'],
    [changed({ mode: 'REPLAY' }), '재생'], [changed({ mode: 'FIXED' }), '고정'],
    [changed({ status: 'RUNNING' }), '실행 중'], [changed({ provider: 'OPENAI' }), '제공자'],
    [changed({ unit: 'USD' }), '비용 단위'], [{ ...otherModel, promptVersion: 2 }, '모델 다름'],
    [changed({ settingsHash: 'different' }), '호출 설정'], [changed({ solverHash: 'other' }), '솔버'],
    [changed({ validatorHash: 'different' }), '검증기'], [changed({ standardsHash: 'different' }), '채점 기준'],
    [changed({ methodHash: null }), '평가 코드'], [changed({ scorerHash: 'different' }), '채점 코드'],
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

test('실현 가능한 조건 수가 일치하고 양쪽 모두 측정한 쌍만 분자와 분모에 합산한다', () => {
  const score = (reflected, possible) => ({
    status: 'COMPLETED', metrics: { achievable_reflected: reflected, achievable_conditions: possible },
  })
  const missing = { status: 'COMPLETED', metrics: {} }
  const pairs = [
    [score(2, 2), { ...score(0, 2), detail: { reconstructed: true } }], [score(1, 3), score(2, 3)],
    [{ ...score(1, 1), detail: { reconstructed: true } }, missing], [score(0, 0), score(0, 0)],
    [score(2, 2), score(2, 3)], [{ ...score(2, 2), status: 'FAILED' }, score(2, 2)],
  ]
  assert.deepEqual(summarizeAchievable(pairs), [
    { measured: 2, reflected: 3, possible: 5, rate: 3 / 5, reconstructed: false },
    { measured: 2, reflected: 2, possible: 5, rate: 2 / 5, reconstructed: true },
  ])
  assert.equal(summarizeAchievable([[score(0, 0)], [missing]])[0].rate, null)
  assert.equal(summarizeAchievable([[score(0, 2)], [missing]])[0].rate, 0)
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

test('여러 회차의 같은 변화는 한 번만 모아 새 오류부터 보여 주고, 반복 차이만 있는 조건은 따로 남긴다', () => {
  const day = { type: 'DAY_PIN', cardId: 1, params: { day: 2 }, satisfied: true }
  const lunch = { type: 'MEAL_SLOT', cardId: 2, params: { slot: 'LUNCH' }, satisfied: true }
  const stay = { type: 'DURATION', cardId: 3, params: { minutes: 60 }, satisfied: true }
  const cards = [{ cardId: 1 }, { cardId: 2 }, { cardId: 3 }]
  const attempt = (repeat, extracted, dayKept) => ({
    scenarioId: 'dev01', repeat, status: 'COMPLETED',
    detail: { cards, expected: [{ ...day, satisfied: dayKept }, lunch, stay], extracted },
  })
  const base = [attempt(1, [lunch, stay], false), attempt(2, [lunch], false)]
  const candidate = [attempt(1, [day, stay], true), attempt(2, [day], true)]
  const runs = [{ items: base }, { items: candidate }]
  const pairs = [[base[0], candidate[0]], [base[1], candidate[1]], [{ ...base[0], detail: null }, candidate[0]]]
  const changes = collectChanges(runs, pairs)
  assert.deepEqual(changes.map(change => [change.kind, change.row.card.cardId, change.repeats, change.total]), [
    ['새 오류', 2, [1, 2], 2], ['개선', 1, [1, 2], 2], ['varies', 3, [1, 2], 2],
  ])
  assert.deepEqual(changes[1].satisfied, [false, true])
  assert.deepEqual(changes[1].row.results.map(result => result.label), ['누락', '추출'])
  assert.deepEqual(collectChanges([{ items: [base[0]] }, { items: [base[0]] }], [[base[0], base[0]]]), [])
})

test('추출 정오는 같고 일정 반영만 다르면 schedule로 구분하고, 기준과 후보를 바꾸면 개선과 새 오류가 뒤바뀐다', () => {
  const date = { type: 'DAY_PIN', cardId: 1, params: { day: 2 } }
  const item = (expectedKept, extracted) => ({
    scenarioId: 'dev01', repeat: 1, status: 'COMPLETED',
    detail: { cards: [], expected: [{ ...date, satisfied: expectedKept }], extracted },
  })
  const missed = item(false, [])
  const keptMissed = item(true, [])
  const found = item(true, [{ ...date, satisfied: true }])
  const rows = items => conditionRows(items.map(value => ({ items: [value] })), items)
  assert.equal(rowKind(rows([missed, keptMissed])[0]), 'schedule')
  assert.equal(rowKind(rows([missed, found])[0]), '개선')
  assert.equal(rowKind(rows([found, missed])[0]), '새 오류')
  assert.equal(rowKind(rows([found, found])[0]), '')
  const changes = collectChanges([{ items: [missed] }, { items: [keptMissed] }], [[missed, keptMissed]])
  assert.deepEqual(changes.map(change => [change.kind, change.satisfied]), [['schedule', [false, true]]])
})

test('같은 버전도 비교 대상으로 제안하고 자기 자신과 무료 점검은 제외한다', () => {
  const fixed = { ...candidate, runId: 'fixed', mode: 'FIXED' }
  const subset = { ...otherModel, items: otherModel.items.slice(1) }
  assert.deepEqual(comparablePartners(run, [run, subset, candidate, fixed, rerun]), [subset, candidate, rerun])
  assert.deepEqual(comparablePartners(null, [run, candidate]), [])
})

test('새 실행이 끝나 기준과 비교할 수 있을 때만 기준을 유지하고 새 실행을 후보로 고른다', () => {
  const pick = { runId: 'candidate', baseId: 'base' }
  const fresh = { selectedId: 'candidate', comparisonId: '' }
  assert.deepEqual(resolveAutoPair(pick, [candidate, run], fresh), { status: 'pair', baseId: 'base', runId: 'candidate' })
  // 실행 중이거나 아직 목록에 없으면 판정을 미룹니다.
  assert.equal(resolveAutoPair(pick, [{ ...candidate, status: 'RUNNING' }, run], fresh).status, 'wait')
  const simultaneous = { runId: otherModel.runId, baseId: run.runId }
  const viewingNew = { selectedId: otherModel.runId, comparisonId: '' }
  const pendingBase = { ...run, status: 'RUNNING' }
  assert.equal(resolveAutoPair(simultaneous, [otherModel, pendingBase], viewingNew).status, 'wait')
  assert.equal(resolveAutoPair(simultaneous, [otherModel, run], viewingNew).status, 'pair')
  assert.equal(resolveAutoPair(pick, [run], fresh).status, 'wait')
  // 사용자가 다른 기록이나 후보를 고르면 덮어쓰지 않습니다.
  assert.equal(resolveAutoPair(pick, [candidate, run], { selectedId: 'base', comparisonId: '' }).status, 'drop')
  assert.equal(resolveAutoPair(pick, [candidate, run], { selectedId: 'candidate', comparisonId: 'base' }).status, 'drop')
  for (const sameVersion of [rerun, otherModel]) {
    const next = { runId: sameVersion.runId, baseId: run.runId }
    assert.deepEqual(resolveAutoPair(next, [sameVersion, run], { selectedId: sameVersion.runId, comparisonId: '' }),
      { status: 'pair', ...next })
  }
  const subset = { ...candidate, items: candidate.items.slice(1) }
  assert.deepEqual(resolveAutoPair(pick, [subset, run], fresh), { status: 'pair', ...pick })
  // 첫 실행, 고정 응답, 프롬프트 해시 불일치는 새 실행만 보여 줍니다.
  assert.equal(resolveAutoPair({ runId: 'candidate', baseId: null }, [candidate, run], fresh).status, 'drop')
  for (const changed of [{ mode: 'FIXED' }, { promptVersion: 1, promptHash: 'hash1' }]) {
    assert.equal(resolveAutoPair(pick, [{ ...candidate, ...changed }, run], fresh).status, 'drop')
  }
})

test('접수가 확인된 자동 후보 대상은 접수 불명 키와 따로 저장되고, 지우거나 손상되면 남지 않는다', async () => {
  const { AUTO_PAIR_KEY, loadAutoPair, saveAutoPair } = await import('../src/utils/benchmarkAutoPair.js')
  const store = new Map()
  const storage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  }
  assert.notEqual(AUTO_PAIR_KEY, 'benchmark.pending')
  saveAutoPair(storage, { runId: 'candidate', baseId: 'base' })
  assert.deepEqual(loadAutoPair(storage), { runId: 'candidate', baseId: 'base' })
  assert.equal(store.has('benchmark.pending'), false)
  saveAutoPair(storage, null)
  assert.equal(loadAutoPair(storage), null)
  store.set(AUTO_PAIR_KEY, '{broken')
  assert.equal(loadAutoPair(storage), null)
  assert.equal(store.has(AUTO_PAIR_KEY), false)
})


test('회차마다 개선과 새 오류가 뒤집힌 조건은 요약에서 반복마다 달라짐 1건이고 회차별 판정은 그대로 남는다', () => {
  const day = { type: 'DAY_PIN', cardId: 3, params: { day: 2 }, satisfied: true }
  const cards = [{ cardId: 3, placeName: '관덕정', nameDesc: '둘째 날에 가자' }]
  const attempt = (repeat, found) => ({
    scenarioId: 'dev01', repeat, status: 'COMPLETED',
    detail: { cards, expected: [{ ...day, satisfied: found }], extracted: found ? [day] : [] },
  })
  const base = [attempt(1, false), attempt(2, true), attempt(3, false)]
  const candidate = [attempt(1, true), attempt(2, false), attempt(3, true)]
  const runs = [{ items: base }, { items: candidate }]
  const pairs = [[base[0], candidate[0]], [base[1], candidate[1]]]
  const changes = collectChanges(runs, pairs)
  assert.deepEqual(changes.map(change => [change.kind, change.repeats, change.total]), [['varies', [1, 2], 2]])
  assert.deepEqual(changes[0].row.results.map(result => result.varies), [true, true])
  // 회차별 상세의 판정은 덮어쓰지 않습니다.
  assert.equal(rowKind(conditionRows(runs, pairs[0])[0]), '개선')
  assert.equal(rowKind(conditionRows(runs, pairs[1])[0]), '새 오류')
  // 넘겨받은 쌍만 판정하므로 한쪽이 끝나지 않은 3회차는 세지 않고, 1회차만 남으면 안정된 개선입니다.
  assert.deepEqual(collectChanges(runs, [pairs[0], [base[2], { ...candidate[2], detail: null }]])
    .map(change => [change.kind, change.repeats, change.total]), [['개선', [1], 1]])
})

test('일부 회차에만 나타난 잘못 추가도 반복마다 달라짐으로 묶고 모든 회차 상세를 연결한다', () => {
  const extra = { type: 'MUST_VISIT', cardId: 1, params: {}, satisfied: true }
  const attempt = (repeat, extracted) => ({
    scenarioId: 'dev01', repeat, status: 'COMPLETED', detail: { cards: [], expected: [], extracted },
  })
  const base = [attempt(1, [extra]), attempt(2, [])]
  const candidate = [attempt(1, []), attempt(2, [])]
  const changes = collectChanges([{ items: base }, { items: candidate }], [[base[0], candidate[0]], [base[1], candidate[1]]])
  assert.deepEqual(changes.map(change => [change.kind, change.repeats]), [['varies', [1, 2]]])
})
