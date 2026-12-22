// 조회와 다운로드는 평가를 시작하지 않습니다.
import { postJson, request } from '../api'

const RUNS = '/benchmarks/runs'

export function requestCatalog(signal) {
  return request('/benchmarks/catalog', { cache: 'no-store', signal })
}

export function requestRuns(signal) {
  return request(RUNS, { cache: 'no-store', signal })
}

export function requestRun(id, signal) {
  return request(`${RUNS}/${encodeURIComponent(id)}`, { cache: 'no-store', signal })
}

export function startRun(options) {
  return postJson(RUNS, options)
}

export function csvUrl(id) {
  return `/api/v1${RUNS}/${encodeURIComponent(id)}/csv`
}
