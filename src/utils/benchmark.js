// 개발자 평가의 비용, 버전, 실행 상태와 측정값을 표시합니다.
export const MODES = { FIXED: '고정 응답', LIVE: '실모델', REPLAY: '저장 응답 재생' }
export const STATUS = {
  PENDING: '대기', RUNNING: '진행 중', COMPLETED: '완료', FAILED: '실패', STOPPED: '중단', UNCERTAIN: '과금 미확인',
}
const REASONS = {
  AI_DISABLED: '유료 호출이 꺼져 있거나 제공자 키가 없어요.',
  BUDGET_BLOCKED: '남은 예산이 부족해요.',
  MODEL_FAILED: '모델 호출에 실패했어요.',
  INVALID_OUTPUT: '모델 응답이 형식에 맞지 않아요.',
  CONFLICT: '함께 적용할 수 없는 조건이 있어요.',
  EVIDENCE_LIMIT: '원문 근거가 없는 조건이 제안의 5%를 넘었어요.',
  SCORING_FAILED: '채점에 실패했어요.',
  UNKNOWN_USAGE: '모델 사용량이 확인되지 않았어요.',
  MISSING_INTERPRETATION: '저장된 해석 결과가 없어요.',
  INTERRUPTED: '실행이 완료되기 전에 중단됐어요.',
  PROMPT_UNAVAILABLE: '지정한 버전을 확인하지 못했어요. Langfuse 등록 상태를 확인하세요.',
  PROMPT_CONTAINS_EXAMPLE: '프롬프트에 개발용 예시 ID가 들어 있어요. 지시문을 확인하세요.',
}

export function reasonText(code) {
  return REASONS[code] ?? code
}

export function isRunning(run) {
  return run?.status === 'RUNNING' || run?.status === 'PENDING'
}

// 전체 번호 목록이 없는 이전 서버에서도 확인된 운영·후보 번호를 선택할 수 있습니다.
export function promptVersionOptions({ promptVersions, productionVersion, candidateVersion }) {
  const versions = new Set([...(promptVersions ?? []), productionVersion, candidateVersion])
  return [...versions]
    .filter(id => Number.isSafeInteger(id) && id > 0)
    .sort((a, b) => b - a)
    .map(id => {
      const labels = []
      if (id === productionVersion) labels.push('운영')
      if (id === candidateVersion) labels.push('후보')
      return { id, label: labels.length ? `${labels.join(' · ')} v${id}` : `v${id}` }
    })
}

// 서버도 선택한 제공자와 예상 금액을 다시 검사합니다.
export function estimate({ estimates }, mode, scenarioCount, repeats) {
  if (mode === 'FIXED') return 0
  return Number((estimates.INTERPRET * scenarioCount * repeats).toFixed(8))
}

export function amount(value, unit) {
  if (!Number.isFinite(value)) return '확인 불가'
  const digits = value.toLocaleString('ko-KR', { maximumFractionDigits: 8 })
  return `${digits} ${unit === 'CREDITS' ? '크레딧' : unit}`
}

export function ratio(value) {
  return Number.isFinite(value) ? `${Number((value * 100).toFixed(2))}%` : '—'
}

// 비율만 남은 과거 이력에서는 분모를 추정하지 않습니다.
export function fraction(numerator, denominator, archived) {
  if (denominator == null && Number.isFinite(archived)) return ratio(archived)
  if (!Number.isFinite(numerator) || !(denominator > 0)) return '측정 불가'
  return `${ratio(numerator / denominator)} (${numerator}/${denominator})`
}

export function duration(value) {
  return Number.isFinite(value) ? `${Number((value / 1000).toFixed(3))}초` : '—'
}

export function version(run) {
  return run.promptVersion ? `v${run.promptVersion}` : '버전 기록 없음'
}

export function runName(run) {
  const date = run.createdAt && new Date(run.createdAt).toLocaleString('ko-KR', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  })
  const id = run.legacyId && run.legacyId !== run.runId ? run.legacyId : run.runId.slice(0, 8)
  return [version(run), MODES[run.mode], STATUS[run.status], date, id].filter(Boolean).join(' · ')
}

export function traceLink(url) {
  if (!url || !URL.canParse(url)) return null
  const { protocol, hostname } = new URL(url)
  if (protocol === 'https:' && (hostname === 'cloud.langfuse.com' || hostname.endsWith('.cloud.langfuse.com'))) {
    return url
  }
  return null
}

// 중단 전에 호출을 시작한 항목은 같은 상태라도 추적 ID가 있습니다.
export function isSkipped(item) {
  return item.status === 'STOPPED' && !item.traceId
}

export function progress(items) {
  const counts = { COMPLETED: 0, FAILED: 0, UNCERTAIN: 0, STOPPED: 0, RUNNING: 0, PENDING: 0, skipped: 0 }
  for (const item of items) {
    if (isSkipped(item)) counts.skipped++
    else counts[item.status]++
  }
  return { ...counts, executed: items.length - counts.skipped - counts.PENDING }
}
