// 이 탭에서 접수가 확인된 실행을 끝날 때까지 기억해 새로고침 뒤에도 기준과 자동으로 짝짓게 합니다.
// 접수 여부 불명 상태(benchmark.pending)와는 다른 키를 씁니다.
export const AUTO_PAIR_KEY = 'benchmark.autoPair'

export function saveAutoPair(storage, value) {
  if (value) storage.setItem(AUTO_PAIR_KEY, JSON.stringify({ runId: value.runId, baseId: value.baseId ?? null }))
  else storage.removeItem(AUTO_PAIR_KEY)
}

// 손상되거나 형식이 다른 값은 지우고 null을 돌려줍니다.
export function loadAutoPair(storage) {
  try {
    const value = JSON.parse(storage.getItem(AUTO_PAIR_KEY))
    if (typeof value?.runId === 'string' && value.runId) {
      return { runId: value.runId, baseId: typeof value.baseId === 'string' ? value.baseId : null }
    }
  } catch {
    // 아래에서 지웁니다.
  }
  storage.removeItem(AUTO_PAIR_KEY)
  return null
}
