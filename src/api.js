// 백엔드 요청, CSRF 토큰, 공통 오류 처리를 맡습니다.
export class ApiError extends Error {
  constructor(status, body) {
    super(body.message ?? '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.')
    this.status = status
    this.body = body
  }
}

// 같은 출처의 세션 쿠키를 보내고 실패 응답은 ApiError로 전달합니다.
async function fetchApi(path, options) {
  const response = await fetch(`/api/v1${path}`, { ...options, credentials: 'same-origin' })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new ApiError(response.status, body)
  }
  return response
}

// JSON 응답을 받는 조회 요청에 사용합니다.
export async function request(path, options) {
  const response = await fetchApi(path, options)
  return response.json()
}

// HTTP 변경 요청과 STOMP 연결에서 현재 세션의 CSRF 값을 사용합니다.
export function requestCsrf(signal) {
  return request('/auth/csrf', { cache: 'no-store', signal })
}

// 변경 요청마다 CSRF 토큰을 받아 헤더에 붙입니다.
async function change(method, path, body) {
  const { headerName, token } = await requestCsrf()
  const headers = new Headers({ [headerName]: token })
  // 폼 데이터의 Content-Type과 multipart 경계는 브라우저가 지정합니다.
  if (body instanceof URLSearchParams || body instanceof FormData) {
    return fetchApi(path, { method, headers, body })
  }
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  return fetchApi(path, { method, headers, body: JSON.stringify(body) })
}

// 응답 본문을 사용하지 않는 POST 요청입니다.
export async function post(path, body) {
  await change('POST', path, body)
}

// POST 성공 응답의 JSON이 필요할 때 사용합니다.
export async function postJson(path, body) {
  const response = await change('POST', path, body)
  return response.json()
}

// PATCH 요청으로 갱신한 데이터를 JSON으로 반환합니다.
export async function patch(path, body) {
  const response = await change('PATCH', path, body)
  return response.json()
}

// 회원 탈퇴처럼 응답 본문이 없는 DELETE 요청에 사용합니다.
export async function remove(path, body) {
  await change('DELETE', path, body)
}

// 서버가 보낸 사용자용 문구를 우선하고, 서버 장애에는 공통 안내를 표시합니다.
export function requestMessage(error) {
  if (error instanceof ApiError && error.status < 500) return error.message
  return '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'
}
