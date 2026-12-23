// 개발자 평가의 비용, 버전, 실행 상태와 측정값을 표시합니다.
export const MODES = { FIXED: '무료 점검', LIVE: '실제 모델', REPLAY: '저장 응답 재생' }
export const STATUS = {
  PENDING: '대기', RUNNING: '진행 중', COMPLETED: '완료', FAILED: '실패', STOPPED: '중단', UNCERTAIN: '과금 미확인',
}
const REASONS = {
  AI_DISABLED: '유료 호출이 꺼져 있거나 제공자 키가 없어요.',
  BUDGET_BLOCKED: '남은 예산이 부족해요.',
  MODEL_FAILED: '모델 호출에 실패했어요.',
  INVALID_OUTPUT: '모델 응답이 형식에 맞지 않아요.',
  CONFLICT: '함께 적용할 수 없는 조건이 있어요.',
  EVIDENCE_LIMIT: '원문 근거 검사에서 탈락한 제안이 5%를 넘었어요.',
  SCENARIO_EVIDENCE_LIMIT: '같은 예시의 앞선 회차에서 근거 검사 탈락률 5% 초과',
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

export function runStatus(run) {
  if (run.status === 'FAILED' && run.items?.some(item => item.status === 'COMPLETED')) return '일부 실패'
  return STATUS[run.status] ?? run.status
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

// 이전 서버는 기본 모델 한 개의 단가만 제공합니다. 다른 모델에 기본 단가를 적용하지 않습니다.
export function modelOptions(catalog) {
  return catalog.models ?? [{ model: catalog.model, estimatedCost: catalog.estimates?.INTERPRET }]
}

// 웹과 CLI가 남긴 실행 중 현재 실행기의 기록만 추적합니다.
export function activeRuns(runs) {
  return runs.filter(run => run.settingsHash && isRunning(run))
}

// GMS 실모델만 다른 모델과 함께 실행할 수 있습니다. 무료 점검과 재생은 단독 실행입니다.
export function availableModels(catalog, active) {
  const models = modelOptions(catalog)
  if (!active.length) return models
  if (catalog.provider !== 'GMS' || active.some(run => run.provider !== 'GMS' || run.mode !== 'LIVE'
    || !models.some(option => option.model === run.model))) return []
  return models.filter(option => !active.some(run => run.model === option.model))
}

export function estimate(catalog, mode, scenarioCount, repeats, model = catalog.model) {
  if (mode === 'FIXED') return 0
  const price = modelOptions(catalog).find(option => option.model === model)?.estimatedCost
  if (!Number.isFinite(price) || price <= 0) return NaN
  return Number((price * scenarioCount * repeats).toFixed(8))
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

export function versionAndModel(run) {
  return [version(run), run.model].filter(Boolean).join(' · ')
}

// 실행에 들어간 예시 ID(첫 등장 순서)와 가장 큰 반복 번호를 돌려줍니다.
export function runSettings(run) {
  const items = run?.items ?? []
  const scenarioIds = [...new Set(items.map(item => item.scenarioId))]
  const repeats = Math.max(0, ...items.map(item => item.repeat).filter(Number.isSafeInteger))
  return { scenarioIds, repeats }
}

export function runTime(run) {
  if (!run?.createdAt) return ''
  return new Date(run.createdAt).toLocaleString('ko-KR', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

export function runShortId(run) {
  return run.legacyId && run.legacyId !== run.runId ? run.legacyId : run.runId.slice(0, 8)
}

export function runScope(run) {
  const { scenarioIds, repeats } = runSettings(run)
  return scenarioIds.length && repeats ? `예시 ${scenarioIds.length}개×${repeats}회` : ''
}

// 같은 버전·모델을 다시 실행한 경우에도 시각과 ID로 구분합니다.
export function shortRunName(run) {
  return [versionAndModel(run), runTime(run), runShortId(run)].filter(Boolean).join(' · ')
}

export function runName(run) {
  return [shortRunName(run), MODES[run.mode], runStatus(run), runScope(run)]
    .filter(Boolean).join(' · ')
}

function sign(value) {
  if (value > 0) return '+'
  return value < 0 ? '−' : ''
}

// 후보에서 기준을 뺀 차이입니다. 한쪽이라도 측정하지 못했으면 차이도 측정하지 않습니다.
export function formatDifference(kind, previous, current, unit) {
  if (!Number.isFinite(previous) || !Number.isFinite(current)) return '측정 불가'
  if (kind === 'points') {
    const value = Number(((current - previous) * 100).toFixed(2))
    return `${sign(value)}${Math.abs(value)}%p`
  }
  if (kind === 'amount') {
    const value = Number((current - previous).toFixed(8))
    return `${sign(value)}${amount(Math.abs(value), unit)}`
  }
  if (kind === 'duration') {
    const value = current - previous
    return `${sign(value)}${duration(Math.abs(value))}`
  }
  const value = Number((current - previous).toFixed(4))
  return `${sign(value)}${Math.abs(value)}`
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

export function skipReason(item) {
  return item.reason === 'SCENARIO_EVIDENCE_LIMIT' ? reasonText(item.reason) : '평가 중단으로 건너뜀'
}

export function progress(items) {
  const counts = { COMPLETED: 0, FAILED: 0, UNCERTAIN: 0, STOPPED: 0, RUNNING: 0, PENDING: 0, skipped: 0 }
  for (const item of items) {
    if (isSkipped(item)) counts.skipped++
    else counts[item.status]++
  }
  return { ...counts, executed: items.length - counts.skipped - counts.PENDING }
}

// 처음 고를 기준 실행입니다. 서버의 최신순을 그대로 믿고 첫 실제 모델 실행을, 없으면 가장 최근 기록을 고릅니다.
export function initialRun(runs) {
  return runs.find(run => run.mode === 'LIVE') ?? runs[0] ?? null
}
