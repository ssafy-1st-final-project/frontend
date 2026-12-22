// 카드·유형·매개변수가 모두 같은 조건의 해석 및 실제 일정 반영 변화를 찾습니다.
import { describeCondition } from './candidateConditions.js'

function ruleKey({ cardId, type, params }) {
  return JSON.stringify([cardId, type, Object.entries(params).sort(([a], [b]) => a.localeCompare(b))])
}

function indexRules(rules) {
  return new Map(rules.map(rule => [ruleKey(rule), rule]))
}

// 한 조건이 다른 반복에서 누락·추가되거나 일정 반영 여부가 달라지는지 확인합니다.
function varyingRules(run, scenarioId) {
  const attempts = run.items.filter(item => item.scenarioId === scenarioId && item.status === 'COMPLETED' && item.detail)
    .map(({ detail }) => {
      const extracted = indexRules(detail.extracted)
      const all = new Map([...extracted, ...indexRules(detail.expected)])
      return new Map([...all].map(([key, rule]) => [key, `${extracted.has(key)}/${rule.satisfied}`]))
    })
  const keys = new Set(attempts.flatMap(attempt => [...attempt.keys()]))
  return new Set([...keys].filter(key => attempts.some(attempt => attempt.get(key) !== attempts[0].get(key))))
}

// 정답이 없는 잘못된 추가도 보존합니다. 실패한 응답을 조건 누락으로 세지 않습니다.
export function conditionRows(runs, items) {
  const { cards } = items[0].detail
  const answers = items.map(item => indexRules(item.detail.expected))
  const truth = answers[0]
  const outputs = items.map(item => indexRules(item.detail.extracted))
  const rules = new Map([...truth, ...outputs.flatMap(output => [...output])])
  const varying = runs.map(run => varyingRules(run, items[0].scenarioId))
  return [...rules].map(([key, rule]) => {
    const card = cards.find(card => card.cardId === rule.cardId)
    const required = truth.has(key)
    const results = outputs.map((output, i) => {
      const found = output.has(key)
      const satisfied = (required ? answers[i] : output).get(key)?.satisfied
      return {
        label: required ? (found ? '추출' : '누락') : (found ? '잘못 추가' : '추가 안 함'),
        correct: found === required,
        satisfied,
        varies: varying[i].has(key),
      }
    })
    const changed = results.length === 2 && results[0].correct !== results[1].correct
    return {
      key, card, required, results,
      label: describeCondition(rule, cards) || rule.type,
      change: changed ? (results[1].correct ? '개선' : '새 오류') : '',
    }
  })
}

// 새 오류를 먼저 보여 줘 이전에 맞힌 조건을 놓친 사례부터 검토하게 합니다.
const KIND_ORDER = { '새 오류': 0, '개선': 1, schedule: 2, varies: 3 }

/**
 * 한 쌍의 조건 행이 두 버전에서 어떻게 달랐는지 돌려줍니다.
 * '새 오류'·'개선'은 추출의 정오가 달라진 경우, 'schedule'은 정오는 같지만 최종 일정의 반영 여부만 다른 경우,
 * 'varies'는 두 버전의 차이는 없지만 같은 버전의 반복끼리 결과가 달라진 경우입니다.
 */
export function rowKind(row) {
  if (row.change) return row.change
  if (row.results.length === 2) {
    const [base, candidate] = row.results.map(result => result.satisfied)
    if (typeof base === 'boolean' && typeof candidate === 'boolean' && base !== candidate) return 'schedule'
  }
  return row.results.some(result => result.varies) ? 'varies' : ''
}

/**
 * 비교 가능한 쌍에서 결과가 달라진 조건을 예시·조건(카드·유형·매개변수)마다 한 번만 모읍니다.
 * 같은 버전 안에서 회차별 추출 또는 일정 반영이 달라지거나 회차마다 차이의 종류가 다르면 'varies' 하나로만 셉니다.
 * 반복 차이는 여기 넘겨받은 쌍(양쪽 완료·상세 있음)만으로 판정해 한쪽 실패를 변동으로 세지 않습니다.
 * 회차별 개선·새 오류 판정(rowKind)은 바꾸지 않고, 각 회차 상세는 repeats로 연결합니다.
 */
export function collectChanges(runs, pairs) {
  const used = pairs.filter(pair => pair.every(item => item?.detail))
  const repeatsOf = new Map()
  for (const [item] of used) {
    repeatsOf.set(item.scenarioId, [...(repeatsOf.get(item.scenarioId) ?? []), item.repeat])
  }
  const groups = new Map()
  for (const pair of used) {
    const { scenarioId, repeat } = pair[0]
    for (const row of conditionRows(runs, pair)) {
      const id = `${scenarioId}|${row.key}`
      if (!groups.has(id)) groups.set(id, { id, scenarioId, row, seen: new Map() })
      groups.get(id).seen.set(repeat, { kind: row.change || scheduleKind(row), results: row.results })
    }
  }
  const changes = []
  for (const group of groups.values()) {
    const all = repeatsOf.get(group.scenarioId)
    // 이 회차에 나오지 않은 조건은 정답이 아니고 어느 쪽도 추출하지 않은 상태입니다.
    const absent = group.row.results.map(() => ({ label: '추가 안 함', satisfied: undefined }))
    const per = all.map(repeat => group.seen.get(repeat) ?? { kind: '', results: absent })
    const sideVaries = group.row.results.map((_, i) => new Set(per
      .map(entry => `${entry.results[i].label}/${entry.results[i].satisfied}`)).size > 1)
    const kinds = new Set(per.map(entry => entry.kind))
    const varies = sideVaries.some(Boolean) || kinds.size > 1
    const kind = varies ? 'varies' : per[0].kind
    if (!kind) continue
    const results = group.row.results.map((result, i) => ({ ...result, varies: sideVaries[i] }))
    changes.push({
      id: group.id, kind, scenarioId: group.scenarioId,
      row: { ...group.row, results },
      // 반복 차이는 해당 예시의 모든 회차, 안정된 차이는 그 차이가 난 회차를 엽니다.
      repeats: all.filter(repeat => varies || group.seen.has(repeat)).toSorted((a, b) => a - b),
      satisfied: results.map((_, i) => varies && sideVaries[i] ? 'varies' : per[0].results[i].satisfied),
      total: all.length,
    })
  }
  return changes.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
}

function scheduleKind(row) {
  const kind = rowKind({ ...row, results: row.results.map(result => ({ ...result, varies: false })) })
  return kind === 'schedule' ? kind : ''
}
