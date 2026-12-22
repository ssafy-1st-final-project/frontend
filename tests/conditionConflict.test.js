// 조건의 표시 순서, 서버 충돌 응답과 재계산 흐름을 합성 입력으로 확인합니다.
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createSSRApp, nextTick, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { describeCondition } from '../src/utils/candidateConditions.js'

const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false } })
after(() => vite.close())
const { useBoardCandidates } = await vite.ssrLoadModule('/src/composables/useBoardCandidates.js')
const { default: Panel } = await vite.ssrLoadModule('/src/components/BoardCandidatesPanel.vue')
const { default: Result } = await vite.ssrLoadModule('/src/components/CandidateItineraryResult.vue')
const cards = [
  { cardId: 1, placeId: 11, placeName: '용두암', category: '관광지' },
  { cardId: 2, placeId: 12, placeName: '관덕정', category: '관광지' },
]
const order = {
  constraintId: 4, cardId: 1, type: 'ORDER', params: { afterCardId: 2 }, enabled: true, sourceSpan: '관덕정 가기 전',
}

test('고정 네 항목 아래에 추가 조건과 해석 불가 설명을 구분하고 대상 장소를 나중 방문으로 표시한다', async () => {
  const constraints = [order, { ...order, constraintId: 5, type: 'UNSUPPORTED', sourceSpan: '멋진 사진' }]
  const html = await renderToString(createSSRApp(Panel, {
    cards, interpretation: { constraints }, conflictIds: [4], tripStart: '2027-04-05', tripEnd: '2027-04-06',
  }))
  const rows = html.slice(html.indexOf('class="condition-list"'))
  assert.match(rows, /방문 시간대.*체류 시간.*필수 방문.*방문 날짜.*관덕정보다 먼저.*관덕정 가기 전.*반영하지 못한 설명.*멋진 사진/s)
  assert.match(html, /용두암 · 방문 순서 · 관덕정보다 먼저/)
  assert.match(describeCondition({ type: 'MEAL_SLOT', params: { slot: 'DINNER' } }), /17:00–21:00/)
  assert.match(describeCondition({ type: 'WEATHER', params: { weather: 'RAIN' } }), /비 오는 날/)
})

test('422와 오류 코드가 모두 맞을 때만 충돌을 보여주고 끈 뒤 재분석 없이 다시 계산한다', async t => {
  const panel = useBoardCandidates(ref({ boardId: 1, cards }), { redirectForBoardAccess: () => false })
  panel.open()
  panel.toggle(1)
  panel.toggle(2)
  await nextTick()
  panel.interpretation.value = { candidateSetId: 3, constraints: [order] }
  let status = 409
  t.mock.method(globalThis, 'fetch', async (path, { body }) => {
    if (path.endsWith('/csrf')) return Response.json({ headerName: 'X-CSRF', token: 'test' })
    if (path.endsWith('/constraints/4')) return Response.json({ ...order, ...JSON.parse(body), origin: 'USER' })
    assert.ok(path.endsWith('/3/itineraries'))
    if (status === 201) return Response.json({ itineraryId: 1 }, { status })
    return Response.json({ code: 'ERR_NO_FEASIBLE_PLAN', constraintIds: [4] }, { status })
  })
  await panel.calculate()
  assert.equal(panel.conflictIds.value, null)
  status = 422
  await panel.calculate()
  assert.deepEqual(panel.conflictIds.value, [4])
  await panel.saveCondition(order, { enabled: false })
  assert.equal(panel.interpretation.value.constraints[0].enabled, false)
  assert.equal(panel.conflictIds.value, null)
  status = 201
  await panel.calculate()
  assert.equal(panel.itinerary.value.itineraryId, 1)
})

test('강한 제약을 지킨 결과만 0건으로 표시하고 점수 크기를 위반 횟수로 쓰지 않는다', async () => {
  for (const hard of [0, -2, null]) {
    const itinerary = { days: [], exclusions: [], score: { hard } }
    const html = await renderToString(createSSRApp(Result, { itinerary }))
    assert.match(html, hard === 0 ? /0건/ : /확인 불가/)
  }
})
