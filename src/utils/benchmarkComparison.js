// 같은 개발용 입력의 같은 반복을 짝짓고 채점 분자·분모를 합산합니다.
import { isRunning } from './benchmark.js'

const CONTROLS = {
  provider: '제공자', unit: '비용 단위', model: '모델', settingsHash: '호출 설정',
  validatorHash: '검증기', solverHash: '솔버 설정', scorerHash: '채점 코드', standardsHash: '채점 기준',
  methodHash: '평가 코드', promptName: '프롬프트 이름',
}

export function itemKey(item) {
  return `${item.scenarioId}/${item.repeat}`
}

// 진행 중이거나 버전·비교 기준을 확인할 수 없는 이력에서 개선 폭을 계산하지 않습니다.
export function compareRuns(base, candidate) {
  const reasons = new Set()
  const pairs = []
  const runs = [base, candidate]
  if (base.runId === candidate.runId) reasons.add('같은 실행 ID')
  if (runs.some(isRunning)) reasons.add('실행 중')
  if (runs.some(run => run.mode !== 'LIVE')) reasons.add('실제 모델 실행이 아님(고정 응답 또는 저장 응답 재생)')
  if (runs.some(run => !run.promptVersion)) reasons.add('버전 기록 없음')
  else if (base.promptVersion === candidate.promptVersion) reasons.add('같은 버전')
  if (runs.some(run => run.promptSource !== 'LANGFUSE' || !run.promptHash)) {
    reasons.add('Langfuse 버전 확인 불가')
  }
  if (reasons.size) return { reasons: [...reasons], pairs: [] }
  if (runs.some(run => run.items.some(item => item.status === 'COMPLETED' && !item.promptHash))) {
    reasons.add('완료한 호출의 프롬프트 해시 누락')
  }
  if (runs.some(run => run.items.some(item => item.promptHash && item.promptHash !== run.promptHash))) {
    reasons.add('실행과 호출의 프롬프트 해시 다름')
  }
  for (const [field, label] of Object.entries(CONTROLS)) {
    if (!base[field] || !candidate[field]) reasons.add(`${label} 기록 없음`)
    else if (base[field] !== candidate[field]) reasons.add(`${label} 다름`)
  }

  const lookup = new Map(candidate.items.map(item => [itemKey(item), item]))
  const unique = new Set(base.items.map(itemKey))
  if (unique.size !== base.items.length || lookup.size !== candidate.items.length) reasons.add('중복된 예시·반복')
  if (base.items.length !== candidate.items.length) reasons.add('예시 또는 반복 횟수 다름')
  for (const left of base.items) {
    const right = lookup.get(itemKey(left))
    if (!right) {
      reasons.add('예시 또는 반복 횟수 다름')
      continue
    }
    if (!left.inputHash || !right.inputHash || left.inputHash !== right.inputHash) reasons.add('입력 다름 또는 누락')
    if (!left.answerHash || !right.answerHash || left.answerHash !== right.answerHash) reasons.add('정답 다름 또는 누락')
    if ([left, right].every(item => item.status === 'COMPLETED')) {
      if (left.model !== base.model || right.model !== candidate.model) reasons.add('실행 모델 다름')
      pairs.push([left, right])
    }
  }
  if (!pairs.length) reasons.add('양쪽 모두 완료한 항목 없음')
  return { reasons: [...reasons], pairs: reasons.size ? [] : pairs }
}

function divide(numerator, denominator) {
  return denominator > 0 ? numerator / denominator : null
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
  if (base && compareRuns(base, run).pairs.length) return { status: 'pair', baseId: base.runId, runId: run.runId }
  return { status: 'drop' }
}
