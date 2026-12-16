// 보드나 카드에서 선택할 장소 검색 결과를 조회합니다.
import { request } from '../api'

// 장소 데이터에서 숙박 시설을 나타내는 TourAPI 분류입니다.
const LODGING_CONTENT_TYPE_ID = '32'

// 검색어로 활성 장소를 찾고, 유형을 지정하면 해당 장소만 가져옵니다.
export async function requestPlaces(keyword, signal, contentTypeId) {
  const query = new URLSearchParams({ keyword })
  if (contentTypeId) query.set('contentTypeId', contentTypeId)
  const { items } = await request(`/places?${query}`, { cache: 'no-store', signal })
  return items
}

export function requestLodgings(keyword, signal) {
  return requestPlaces(keyword, signal, LODGING_CONTENT_TYPE_ID)
}
