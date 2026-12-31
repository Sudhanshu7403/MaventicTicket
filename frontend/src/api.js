import { ApiError } from './errors.js'

/** Set in .env.production. Demo code is left out of the build when this is off. */
export const DEMO = import.meta.env.VITE_DEMO === 'true'
let demo = null
const loadDemo = async () => { demo ??= await import('./demo.js'); return demo }

async function request(method, path, body) {
  try {
    return await (DEMO ? (await loadDemo()).demoRequest(method, path, body) : send(method, path, body))
  } catch (error) {
    if (error.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('session-ended'))
    throw error
  }
}

async function send(method, path, body) {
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

// Only used to show files that came from a request, so the demo code is loaded by then.
export const fileUrl = (id) => (DEMO ? demo.demoFileUrl(id) : `/api/files/${id}`)

export async function uploadScreenshot(file) {
  if (DEMO) return (await loadDemo()).demoUpload(file)
  const form = new FormData()
  form.append('file', file)
  return (await request('POST', '/files', form)).id
}
