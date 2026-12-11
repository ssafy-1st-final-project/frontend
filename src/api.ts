interface ErrorResponse {
  code?: string
  message?: string
  field?: string
}

interface CsrfToken {
  headerName: string
  token: string
}

export class ApiError extends Error {
  constructor(readonly status: number, readonly body: ErrorResponse) {
    super(body.message ?? '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.')
  }
}

async function fetchApi(path: string, options?: RequestInit): Promise<Response> {
  const response = await fetch(`/api/v1${path}`, { ...options, credentials: 'same-origin' })
  if (!response.ok) {
    const body: ErrorResponse = await response.json().catch(() => ({}))
    throw new ApiError(response.status, body)
  }
  return response
}

export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetchApi(path, options)
  return response.json()
}

export async function post(path: string, body?: object | URLSearchParams): Promise<void> {
  const { headerName, token } = await request<CsrfToken>('/auth/csrf')
  const headers = new Headers({ [headerName]: token })
  if (body instanceof URLSearchParams) {
    await fetchApi(path, { method: 'POST', headers, body })
    return
  }
  if (body) headers.set('Content-Type', 'application/json')
  await fetchApi(path, { method: 'POST', headers, body: JSON.stringify(body) })
}

export function requestMessage(error: unknown): string {
  if (error instanceof ApiError && error.status < 500) return error.message
  return '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'
}
