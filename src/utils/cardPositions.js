// 기존 카드 좌표를 읽고, 새 카드를 놓을 빈 자리를 찾습니다.
const COLUMNS = 3
const COLUMN_STEP = 248
const ROW_STEP = 292

function gridPosition(index) {
  return { x: (index % COLUMNS) * COLUMN_STEP, y: Math.floor(index / COLUMNS) * ROW_STEP }
}

function emptyPosition(positions) {
  const occupied = [...positions]
  for (let index = 0; ; index++) {
    const grid = gridPosition(index)
    const x = grid.x + 16
    const y = grid.y + 16
    if (!occupied.some(position => Math.abs(position.x - x) < COLUMN_STEP
      && Math.abs(position.y - y) < ROW_STEP)) return { x, y }
  }
}

// 위치 지정 기능 전에 원점에 생성된 카드는 전체 목록 순서대로 표시합니다.
export function cardPosition(card, index) {
  const { posX: x, posY: y, version } = card
  return version === 0 && x === 0 && y === 0 ? gridPosition(index) : { x, y }
}

export function nextCardPosition(cards) {
  const { x, y } = emptyPosition(cards.map(cardPosition))
  return { posX: x, posY: y }
}
