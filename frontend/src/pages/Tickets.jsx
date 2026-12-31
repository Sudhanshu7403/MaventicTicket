import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api.js'
import { useApp } from '../context.js'
import { SYSTEMS, URGENCY, longTime, needsUser, nextReply } from '../format.js'
import { Alert, Select, StatusBadge } from '../components/ui.jsx'

const isOpen = (t) => t.status !== 'closed'
const USER_FILTERS = {
  Open: isOpen,
  'Needs you': (t) => needsUser(t) && !t.following,
  Closed: (t) => !isOpen(t),
}
const CONSULTANT_FILTERS = {
  Unassigned: (t) => isOpen(t) && !t.assignee_id,
  Mine: (t, user) => isOpen(t) && t.assignee_id === user.id,
  'All open': isOpen,
  Closed: (t) => !isOpen(t),
}

export default function Tickets() {
  const { user, consultant } = useApp()
  const filters = consultant ? CONSULTANT_FILTERS : USER_FILTERS
  const [filter, setFilter] = useState(consultant ? 'All open' : 'Open')
  const [system, setSystem] = useState('')
  const [tickets, setTickets] = useState(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    let current = true
    const load = () => api.get('/tickets')
      .then((list) => { if (current) { setTickets(list); setError('') } })
      .catch((e) => current && setError(e.message))
    load()
    const timer = setInterval(load, 20_000)
    return () => { current = false; clearInterval(timer) }
  }, [])

  const all = tickets ?? []
  const shown = all.filter((t) => filters[filter](t, user) && (!system || t.system === system))
  const systems = SYSTEMS.map((s) => s.name).filter((name) => all.some((t) => t.system === name))

  return (
    <div className="page">
      <header className="page-title"><h1>{consultant ? 'Ticket queue' : 'My tickets'}</h1></header>
      <div className="scroll wide-page">
        <div className="filters">
          {Object.entries(filters).map(([name, test]) => (
            <button key={name} className="btn small" aria-pressed={name === filter} onClick={() => setFilter(name)}>
              {name} {all.filter((t) => test(t, user)).length}
            </button>
          ))}
          <Select aria-label="System" value={system} onChange={(e) => setSystem(e.target.value)}>
            <option value="">{consultant ? 'All systems' : 'All my systems'}</option>
            {systems.map((name) => <option key={name}>{name}</option>)}
          </Select>
          {!consultant && <Link className="btn primary push" to="/create">Create ticket</Link>}
        </div>
        <Alert>{error}</Alert>
        {tickets && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Ticket</th>{consultant && <><th>Requested by</th><th>Urgency</th></>}<th>Status</th><th>Last update</th><th>Next reply</th></tr>
              </thead>
              <tbody>
                {shown.map((t) => (
                  <tr key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}>
                    <td><Link to={`/tickets/${t.id}`} onClick={(e) => e.stopPropagation()}>{t.title}</Link><small>{t.number}, {t.system}{t.following && ', following'}</small></td>
                    {consultant && <><td>{t.requester}</td><td>{URGENCY[t.urgency]}</td></>}
                    <td><StatusBadge ticket={t} /></td>
                    <td className="muted">{t.last_author ? `${t.last_author}, ` : ''}{longTime(t.updated_at)}</td>
                    <td>{nextReply(t, consultant)}</td>
                  </tr>
                ))}
                {!shown.length && <tr className="none"><td colSpan={6}>No tickets here.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
