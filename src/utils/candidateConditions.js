// 일정 계산기의 추가 조건을 후보별 확인 행과 충돌 요약에서 같은 문구로 표시합니다.
const MEALS = { BREAKFAST: '아침 07:00–10:00', LUNCH: '점심 11:00–14:00', DINNER: '저녁 17:00–21:00' }
const WEATHER = { CLEAR: '맑은 날만', RAIN: '비 오는 날만' }

export function describeCondition({ type, params }, cards) {
  switch (type) {
    case 'TIME_WINDOW': return `방문 시간대 ${params.start}–${params.end}`
    case 'DAY_PIN': return `방문 날짜 ${params.day}일차`
    case 'DURATION': return `체류 시간 ${params.minutes}분`
    case 'MUST_VISIT': return '필수 방문'
    case 'WEATHER': return `날씨 조건 · ${WEATHER[params.weather]}`
    case 'ORDER': {
      // afterCardId는 현재 카드보다 나중에 방문해야 하는 대상입니다.
      const target = cards.find(card => card.cardId === params.afterCardId)
      return `방문 순서 · ${target?.placeName || target?.nameDesc || '상대 후보'}보다 먼저`
    }
    case 'MEAL_SLOT': return `식사 시간 · ${MEALS[params.slot]}`
    case 'NICE_TO_HAVE': return '선호 · 가능하면 방문'
    case 'AVOID': return '기피 · 가능하면 제외'
    default: return ''
  }
}
