// 보드의 숙소 선택에 필요한 장소 검색 결과를 조회합니다.
import { request } from '../api'

// 장소 데이터에서 숙박 시설을 나타내는 TourAPI 분류입니다.
const LODGING_CONTENT_TYPE_ID = '32'

export async function requestLodgings(keyword, signal) {
  const query = new URLSearchParams({ keyword, contentTypeId: LODGING_CONTENT_TYPE_ID })
  const { items } = await request(`/places?${query}`, { cache: 'no-store', signal })
  return items
}
