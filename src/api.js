export class ApiError extends Error {
  constructor(status, body) {
    super(body.message ?? '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.')
    this.status = status
    this.body = body
  }
}

async function fetchApi(path, options) {
  const response = await fetch(`/api/v1${path}`, { ...options, credentials: 'same-origin' })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new ApiError(response.status, body)
  }
  return response
}

export async function request(path, options) {
  const response = await fetchApi(path, options)
  return response.json()
}

async function change(method, path, body) {
  const { headerName, token } = await request('/auth/csrf')
  const headers = new Headers({ [headerName]: token })
  if (body instanceof URLSearchParams) {
    return fetchApi(path, { method, headers, body })
  }
  if (body !== undefined) headers.set('Content-Type', 'application/json')
  return fetchApi(path, { method, headers, body: JSON.stringify(body) })
}

export async function post(path, body) {
  await change('POST', path, body)
}

export async function postJson(path, body) {
  const response = await change('POST', path, body)
  return response.json()
}

export async function patch(path, body) {
  const response = await change('PATCH', path, body)
  return response.json()
}

export async function remove(path, body) {
  await change('DELETE', path, body)
}

export function requestMessage(error) {
  if (error instanceof ApiError && error.status < 500) return error.message
  return '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'
}
