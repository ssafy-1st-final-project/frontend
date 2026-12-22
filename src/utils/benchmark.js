// 실행 및 결과 화면에서 함께 쓰는 단위, 상태와 측정값 표시 규칙입니다.
export const MODES = { FIXED: '고정 응답', LIVE: '실모델', REPLAY: '저장 응답 재생' }
export const STATUS = {
  PENDING: '대기', RUNNING: '진행 중', COMPLETED: '완료', FAILED: '실패', STOPPED: '중단', UNCERTAIN: '과금 미확인',
}
export const METHODS = {
  G0: '규칙 정리', G1: '규칙 + AI 정리', A0: '기본값 + 솔버', A1: 'AI 한 번에 계획',
  A4: 'AI 해석 + AI 계획', A2: 'AI 해석 + 솔버',
}
const REASONS = {
  AI_DISABLED: '유료 호출이 꺼져 있거나 제공자 키가 없어요.',
  BUDGET_BLOCKED: '남은 예산이 부족해요.',
  MODEL_FAILED: '모델 호출에 실패했어요.',
  INVALID_OUTPUT: '모델 응답이 형식에 맞지 않아요.',
  CONFLICT: '함께 적용할 수 없는 조건이 있어요.',
  EVIDENCE_LIMIT: '근거 없는 응답이 허용 기준을 넘었어요.',
  SCORING_FAILED: '채점에 실패했어요.',
  UNKNOWN_USAGE: '모델 사용량이 확인되지 않았어요.',
  MISSING_INTERPRETATION: '공유할 해석 결과가 없어요.',
  INTERRUPTED: '실행이 완료되기 전에 중단됐어요.',
}

export function reasonText(code) {
  return REASONS[code] ?? code
}

export function isRunning(run) {
  return run?.status === 'RUNNING' || run?.status === 'PENDING'
}

// A4와 A2가 함께 쓰는 해석은 시나리오마다 한 번만 산정합니다.
export function estimate({ estimates }, mode, scenarioCount, methods) {
  if (mode === 'FIXED') return 0
  const keys = methods.some(key => key === 'A4' || key === 'A2') ? [...methods, 'INTERPRET'] : methods
  const total = keys.reduce((sum, key) => sum + estimates[key], 0)
  return Number((total * scenarioCount).toFixed(8))
}

export function amount(value, unit) {
  if (!Number.isFinite(value)) return '확인 불가'
  const digits = value.toLocaleString('ko-KR', { maximumFractionDigits: 8 })
  return `${digits} ${unit === 'CREDITS' ? '크레딧' : unit}`
}

export function ratio(value) {
  return Number.isFinite(value) ? `${Number((value * 100).toFixed(2))}%` : '—'
}

export function duration(value) {
  return Number.isFinite(value) ? `${Number((value / 1000).toFixed(3))}초` : '—'
}

export function runName(run) {
  const date = new Date(run.createdAt).toLocaleString('ko-KR', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  })
  return `${date} · ${MODES[run.mode]} · ${STATUS[run.status]} · ${run.runId.slice(0, 8)}`
}

export function traceLink(url) {
  if (!url || !URL.canParse(url)) return null
  const { protocol, hostname } = new URL(url)
  if (protocol === 'https:' && (hostname === 'cloud.langfuse.com' || hostname.endsWith('.cloud.langfuse.com'))) {
    return url
  }
  return null
}
