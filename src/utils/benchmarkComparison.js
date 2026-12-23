// 같은 개발용 입력의 같은 반복을 짝짓고 채점 분자·분모를 합산합니다.
import { isRunning } from './benchmark.js'

const CONTROLS = {
  provider: '제공자', unit: '비용 단위', settingsHash: '호출 설정',
  validatorHash: '검증기', solverHash: '솔버 설정', scorerHash: '채점 코드', standardsHash: '채점 기준',
  methodHash: '평가 코드', promptName: '프롬프트 이름',
}

// 같은 프롬프트를 서로 다른 모델로 실행할 때만 함께 바뀐 설정과 코드를 알려 주고 관측값을 비교합니다.
const MODEL_COMPARISON_WARNINGS = new Set(['settingsHash', 'validatorHash', 'scorerHash', 'methodHash'])
const scenarioOrder = new Intl.Collator('en', { numeric: true })

export function itemKey(item) {
  return `${item.scenarioId}/${item.repeat}`
}

// 표에는 양쪽의 모든 회차를 놓고, 없는 쪽은 실제 미실행 기록과 구별해 null로 둡니다.
function alignRows(runs) {
  const rows = new Map()
  for (const [i, run] of runs.entries()) {
    for (const item of run.items) {
      const key = itemKey(item)
      if (!rows.has(key)) rows.set(key, [null, null])
      const row = rows.get(key)
      if (row[i]) return null
      row[i] = item
    }
  }
  return [...rows.values()].sort((a, b) => {
    const left = a[0] ?? a[1]
    const right = b[0] ?? b[1]
    return scenarioOrder.compare(left.scenarioId, right.scenarioId) || left.repeat - right.repeat
  })
}

// 닫힌 선택란에 현재 값을 표시하려면 해당 option이 필요합니다. 펼친 목록에서는 양쪽 선택을 숨깁니다.
export function comparisonOptions(runs, baseId, candidateId) {
  const options = (current, other) => runs
    .filter(run => run.runId !== other)
    .map(run => ({ run, hidden: run.runId === current }))
  return {
    base: options(baseId, candidateId),
    candidate: options(candidateId, baseId),
    hideClear: !candidateId,
  }
}

// 진행 중이거나 버전·비교 기준을 확인할 수 없는 이력에서 개선 폭을 계산하지 않습니다.
export function compareRuns(base, candidate) {
  const reasons = new Set()
  const differences = []
  const pairs = []
  const blocked = () => ({ reasons: [...reasons], pairs: [], differences, rows: [], commonCount: 0 })
  const runs = [base, candidate]
  const sameVersion = base.promptVersion === candidate.promptVersion
  const comparingModels = sameVersion && base.model !== candidate.model
  if (runs.some(run => !run.runId)) reasons.add('실행 ID 기록 없음')
  else if (base.runId === candidate.runId) reasons.add('같은 실행 ID')
  if (runs.some(isRunning)) reasons.add('실행 중')
  if (runs.some(run => run.mode !== 'LIVE')) reasons.add('실제 모델 실행이 아님(고정 응답 또는 저장 응답 재생)')
  if (runs.some(run => !run.promptVersion)) reasons.add('버전 기록 없음')
  if (runs.some(run => run.promptSource !== 'LANGFUSE' || !run.promptHash)) {
    reasons.add('Langfuse 버전 확인 불가')
  } else if (sameVersion && base.promptHash !== candidate.promptHash) {
    reasons.add('같은 버전의 프롬프트 해시 다름')
  }
  if (runs.some(run => !run.model)) reasons.add('모델 기록 없음')
  else if (!sameVersion && base.model !== candidate.model) reasons.add('모델 다름')
  if (reasons.size) return blocked()
  if (runs.some(run => run.items.some(item => item.status === 'COMPLETED' && item.model !== run.model))) {
    reasons.add('실행 모델 다름')
  }
  if (runs.some(run => run.items.some(item => item.status === 'COMPLETED' && !item.promptHash))) {
    reasons.add('완료한 호출의 프롬프트 해시 누락')
  }
  if (runs.some(run => run.items.some(item => item.promptHash && item.promptHash !== run.promptHash))) {
    reasons.add('실행과 호출의 프롬프트 해시 다름')
  }
  for (const [field, label] of Object.entries(CONTROLS)) {
    if (!base[field] || !candidate[field]) reasons.add(`${label} 기록 없음`)
    else if (base[field] !== candidate[field]) {
      if (comparingModels && MODEL_COMPARISON_WARNINGS.has(field)) differences.push(label)
      else reasons.add(`${label} 다름`)
    }
  }

  const rows = alignRows(runs)
  if (!rows) {
    reasons.add('중복된 예시·반복')
    return blocked()
  }
  let commonCount = 0
  for (const [left, right] of rows) {
    if (!left || !right) continue
    commonCount++
    if (!left.inputHash || !right.inputHash || left.inputHash !== right.inputHash) reasons.add('입력 다름 또는 누락')
    if (!left.answerHash || !right.answerHash || left.answerHash !== right.answerHash) reasons.add('정답 다름 또는 누락')
    if ([left, right].every(item => item.status === 'COMPLETED')) {
      if (Boolean(left.detail?.reconstructed) !== Boolean(right.detail?.reconstructed)) {
        reasons.add('한쪽만 현재 기준으로 재채점됨')
      }
      pairs.push([left, right])
    }
  }
  if (reasons.size) return blocked()
  if (!commonCount) reasons.add('공통 예시·회차 없음')
  else if (!pairs.length) reasons.add('양쪽 모두 완료한 항목 없음')
  return { reasons: [...reasons], pairs, differences, rows, commonCount }
}

function divide(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : null
}

// 실현 가능한 조건 수는 여행과 정답으로 정해집니다. 두 실행의 분모가 다르면 같은 사례로 세지 않습니다.
export function summarizeAchievable(pairs) {
  const sample = pairs.filter(pair => pair.every(({ status, metrics }) => {
    const possible = metrics?.achievable_conditions
    const reflected = metrics?.achievable_reflected
    return status === 'COMPLETED' && Number.isInteger(possible) && possible > 0
      && possible === pair[0].metrics.achievable_conditions
      && Number.isInteger(reflected) && reflected >= 0 && reflected <= possible
  }))
  const possible = sample.reduce((sum, pair) => sum + pair[0].metrics.achievable_conditions, 0)
  return (pairs[0] ?? []).map((_, i) => {
    const reflected = sample.reduce((sum, pair) => sum + pair[i].metrics.achievable_reflected, 0)
    const reconstructed = sample.some(pair => pair[i].detail?.reconstructed)
    return { measured: sample.length, reflected, possible, rate: divide(reflected, possible), reconstructed }
  })
}

// 실행별 총비용·충돌 건수와 쌍으로 비교한 비용·조건 지표를 분리합니다.
export function summarize(items) {
  const sum = name => items.reduce((total, item) => total + item.metrics[name], 0)
  const matched = sum('matched_conditions')
  const expected = sum('expected_conditions')
  const delivered = sum('delivered')
  const extracted = sum('conditions')
  const satisfied = sum('satisfied')
  const reflected = sum('reflected')
  const cost = items.reduce((total, item) => total + item.cost, 0)
  const elapsed = items.map(item => item.latencyMs).sort((a, b) => a - b)
  const middle = Math.floor(elapsed.length / 2)
  return {
    missing: sum('missing'), extra: sum('extra'), violations: sum('violation_count'),
    f1: divide(2 * matched, expected + extracted),
    evidence: divide(sum('rejected_evidence'), sum('proposed')),
    delivered, satisfied, fulfillment: divide(satisfied, delivered),
    expected, reflected, preference: divide(reflected, expected),
    cost, average: divide(cost, items.length),
    median: elapsed.length % 2 ? elapsed[middle] : (elapsed[middle - 1] + elapsed[middle]) / 2,
    p95: elapsed[Math.ceil(elapsed.length * 0.95) - 1],
  }
}

// 기준 실행과 바로 비교할 수 있는 다른 실행을 이력 순서대로 돌려줍니다.
export function comparablePartners(base, runs) {
  if (!base) return []
  return runs.filter(run => run.runId !== base.runId && compareRuns(base, run).pairs.length > 0)
}


/**
 * 새로 접수한 실행(pick.runId)을 접수 당시의 기준(pick.baseId)과 자동으로 짝지을지 정합니다.
 * wait: 아직 목록에 없거나 실행 중이라 판정을 미룹니다.
 * drop: 사용자가 다른 조합을 골랐거나 비교할 수 없어 자동 선택을 그만둡니다.
 * pair: 기준을 유지하고 새 실행을 후보로 고릅니다.
 */
export function resolveAutoPair(pick, runs, { selectedId, comparisonId }) {
  const run = runs.find(item => item.runId === pick.runId)
  if (!run) return { status: 'wait' }
  if (selectedId !== run.runId || comparisonId) return { status: 'drop' }
  if (isRunning(run)) return { status: 'wait' }
  const base = pick.baseId && runs.find(item => item.runId === pick.baseId)
  if (base?.settingsHash && isRunning(base)) return { status: 'wait' }
  if (base && compareRuns(base, run).pairs.length) return { status: 'pair', baseId: base.runId, runId: run.runId }
  return { status: 'drop' }
}
