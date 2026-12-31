import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api.js'
import AuthLayout from '../components/AuthLayout.jsx'
import { Alert, Field } from '../components/ui.jsx'

/** Asks for the email, or with `choose` (opened from the emailed link) for the new password. */
export default function ResetPassword({ choose = false }) {
  const [value, setValue] = useState('')
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (choose) await api.post('/auth/reset-password', { token: window.location.hash.slice(1), password: value })
      else await api.post('/auth/forgot-password', { email: value })
      setDone(true)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const input = { required: true, value, onChange: (e) => setValue(e.target.value) }
  return (
    <AuthLayout>
      <h1>{choose ? 'Choose a new password' : 'Reset your password'}</h1>
      {done ? (
        <p role="status">{choose ? 'Your password is changed. Log in with the new one.' : 'If that account exists, a reset link is on its way. It works for 30 minutes.'}</p>
      ) : (
        <form onSubmit={submit}>
          <p className="muted">{choose ? 'Use at least 8 characters.' : 'Enter your work email and we’ll send you a link to choose a new password.'}</p>
          <Alert>{error}</Alert>
          <Field label={choose ? 'New password' : 'Email'}>
            {(p) => choose
              ? <input {...p} {...input} type="password" minLength={8} maxLength={72} autoComplete="new-password" />
              : <input {...p} {...input} type="email" autoComplete="username" placeholder="name@company.com" />}
          </Field>
          <button className="btn primary wide" disabled={busy}>{choose ? 'Save password' : 'Send reset link'}</button>
        </form>
      )}
      <Link className="btn wide" to="/">Back to log in</Link>
    </AuthLayout>
  )
}
