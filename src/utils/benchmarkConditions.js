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
