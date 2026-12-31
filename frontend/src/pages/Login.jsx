import { useState } from 'react'
import { Link } from 'react-router'
import { DEMO, api } from '../api.js'
import AuthLayout from '../components/AuthLayout.jsx'
import { Alert, Field } from '../components/ui.jsx'

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onLogin(await api.post('/auth/login', { email, password }))
    } catch (e) {
      setError(e)
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <h1>Log in to Support Team</h1>
      <p className="muted">Use the same account you use at work.</p>
      <Alert>{error?.message}</Alert>
      <button className="btn primary wide" onClick={() => setError(new Error('Work account login isn’t connected yet. Use your email and password.'))}>
        Continue with work account
      </button>
      <div className="or">or use your email</div>
      <form onSubmit={submit}>
        <Field label="Email">
          {(p) => <input {...p} type="email" required autoComplete="username" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <div className={error?.status === 401 ? 'invalid' : ''}>
          <Field label="Password">
            {(p) => <input {...p} type="password" required autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
        </div>
        <Link className="forgot" to="/forgot-password">Forgot password?</Link>
        <button className="btn wide" disabled={busy}>Log in</button>
      </form>
      {DEMO && (
        <div className="demo-logins">
          <p>This is a demo with sample data. Fill in a login:</p>
          <div className="actions">
            {[['End user', 'shoumik.chatterjee'], ['Consultant', 'ravi.menon']].map(([role, name]) => (
              <button key={role} className="btn small" onClick={() => { setEmail(`${name}@company.com`); setPassword('Demo-1234') }}>{role}</button>
            ))}
          </div>
        </div>
      )}
    </AuthLayout>
  )
}
