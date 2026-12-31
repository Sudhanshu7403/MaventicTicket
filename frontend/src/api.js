export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function request(method, path, body) {
  const isFile = body instanceof FormData
  let response
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && !isFile ? { 'Content-Type': 'application/json' } : undefined,
      body: isFile ? body : body && JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'Can’t reach the server. Check your connection and try again.')
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401 && path !== '/auth/login') {
      window.dispatchEvent(new Event('session-ended'))
    }
    const message = typeof data?.detail === 'string' ? data.detail : 'Something went wrong. Try again.'
    throw new ApiError(response.status, message)
  }
  return data
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  patch: (path, body) => request('PATCH', path, body),
  delete: (path) => request('DELETE', path),
}

export async function uploadScreenshot(file) {
  const form = new FormData()
  form.append('file', file)
  return (await request('POST', '/files', form)).id
}
