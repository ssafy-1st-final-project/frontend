// 실제 후보 상태와 요청 경로를 사용하고 HTTP 응답만 교체합니다.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { nextTick, ref } from 'vue'

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const { useBoardCandidates } = await vite.ssrLoadModule('/src/composables/useBoardCandidates.js')

test('위치 지정 후 새 묶음을 쓰고 같은 입력을 다시 고르면 회원 수정을 유지한다', async t => {
  const board = ref({ boardId: 1, cards: [{ cardId: 3, category: '관광지', nameDesc: '용두암', placeId: null }] })
  const sets = []
  const analyzed = []
  const edits = []
  t.mock.method(globalThis, 'fetch', async (path, { body }) => {
    const input = body && JSON.parse(body)
    if (path.endsWith('/csrf')) return Response.json({ headerName: 'X-CSRF', token: 'test' })
    if (path.endsWith('/cards/3')) return Response.json({ ...board.value.cards[0], ...input })
    if (path.endsWith('/candidate-sets')) {
      const candidates = JSON.parse(JSON.stringify(board.value.cards))
      sets.push(candidates)
      return Response.json({ ...input, candidates, candidateSetId: sets.length })
    }
    if (path.endsWith('/constraints')) {
      const id = Number(path.split('/').at(-2))
      analyzed.push(id)
      return Response.json({ candidateSetId: id, constraints: id === 2 ? edits : [] })
    }
    if (path.endsWith('/constraints/10') || path.endsWith('/required-visit')) {
      const type = input.enabled ? 'MUST_VISIT' : 'DURATION'
      const edit = { ...input, cardId: 3, constraintId: 10 + edits.length, type }
      edits.push(edit)
      return Response.json(edit)
    }
    if (path.endsWith('/2/itineraries')) return Response.json({ placeId: sets[1][0].placeId })
    throw new Error(path)
  })
  const panel = useBoardCandidates(board, {
    applySavedCard: (current, card) => { current.cards[0] = card },
    redirectForBoardAccess: () => false,
  })
  panel.open()
  panel.toggle(3)
  await panel.review()
  panel.startLocation(board.value.cards[0])
  await panel.saveLocation(20)
  await panel.review()
  await panel.saveCondition({ constraintId: 10 }, { params: { minutes: 75 } })
  await panel.saveRequiredVisit(3, true)
  Object.assign(board.value.cards[0], { x: 120, version: 3 })
  await nextTick()
  assert.ok(panel.canCalculate.value)
  panel.toggle(3)
  panel.toggle(3)
  await panel.review()
  assert.deepEqual(analyzed, [1, 2, 2])
  assert.equal(panel.interpretation.value.constraints[0].params.minutes, 75)
  assert.equal(panel.interpretation.value.constraints[1].enabled, true)
  await panel.calculate()
  assert.equal(panel.itinerary.value.placeId, 20)
  assert.equal(sets[0][0].placeId, null)
  board.value.cards[0].nameDesc = '새 메모'
  await nextTick()
  await panel.review()
  assert.deepEqual(analyzed, [1, 2, 2, 3])
})
