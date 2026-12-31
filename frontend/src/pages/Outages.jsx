import { useState } from 'react'
import { api } from '../api.js'
import { useApp } from '../context.js'
import { SYSTEMS } from '../format.js'
import { Alert } from '../components/ui.jsx'

export default function Outages() {
  const { overview, refresh } = useApp()
  const [error, setError] = useState('')
  const down = new Set(overview.outages.map((o) => o.system))

  async function toggle(system) {
    setError('')
    try {
      if (down.has(system)) await api.delete(`/outages?system=${encodeURIComponent(system)}`)
      else await api.put('/outages', { system })
      await refresh()
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div className="page">
      <header className="page-title"><h1>System outages</h1></header>
      <div className="scroll">
        <div className="column thread">
          <p className="muted">When you report an outage, everyone sees a banner on their home page.</p>
          <Alert>{error}</Alert>
          {SYSTEMS.filter((s) => s.name !== 'Not sure').map((s) => (
            <div className="result" key={s.name}>
              <span>{s.name}<small>{down.has(s.name) ? 'Outage shown to everyone' : 'Working normally'}</small></span>
              <button className={down.has(s.name) ? 'chip green' : 'chip red'} onClick={() => toggle(s.name)}>
                {down.has(s.name) ? 'Mark as working' : 'Report outage'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
