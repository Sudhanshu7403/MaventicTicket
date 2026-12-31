import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Check } from 'lucide-react'
import { api } from '../api.js'
import { useApp } from '../context.js'
import { shortTime } from '../format.js'
import TicketThread from '../components/TicketThread.jsx'
import { Alert } from '../components/ui.jsx'

export default function Inbox() {
  const { overview, refresh } = useApp()
  const [items, setItems] = useState(null)
  const [all, setAll] = useState(false)
  const [selected, setSelected] = useState(null)
  const [error, setError] = useState('')

  const load = useCallback(() => api.get('/inbox').then((list) => {
    setItems(list)
    // Open the newest unread message on arrival.
    setSelected((now) => now ?? list.find((i) => i.unread)?.ticket_id ?? null)
  }).catch((e) => setError(e.message)), [])
  // Reloads whenever the unread count changes, for example after a message is read.
  useEffect(() => { load() }, [load, overview.unread])

  async function readAll() {
    try {
      await api.post('/inbox/read-all')
      setSelected(null)
      await Promise.all([refresh(), load()])
    } catch (e) {
      setError(e.message)
    }
  }

  const header = <header className="page-title line"><h1>Unread messages</h1></header>
  if (!items) return <div className="page">{header}<Alert>{error}</Alert></div>

  const unread = items.filter((i) => i.unread).length
  const shown = all ? items : items.filter((i) => i.unread || i.ticket_id === selected)

  if (!shown.length && !all) {
    return (
      <div className="page">
        <header className="page-title"><h1>Unread messages</h1></header>
        <div className="empty">
          <span className="round green"><Check size={22} aria-hidden /></span>
          <h2>You’re up to date</h2>
          <p className="muted">New replies to your tickets will appear here.</p>
          <div className="actions center">
            <Link className="btn" to="/tickets">See my tickets</Link>
            <button className="btn" onClick={() => setAll(true)}>Show all messages</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="page">
      {header}
      <div className="inbox">
        <div className="inbox-list">
          <div className="filters">
            <button className="btn small" aria-pressed={!all} onClick={() => setAll(false)}>Unread {unread}</button>
            <button className="btn small" aria-pressed={all} onClick={() => setAll(true)}>All</button>
            <button className="link push" onClick={readAll}>Mark all as read</button>
          </div>
          <Alert>{error}</Alert>
          {shown.map((i) => (
            <button key={i.ticket_id} className={`inbox-item ${i.unread ? 'unread' : ''}`} aria-current={i.ticket_id === selected} onClick={() => setSelected(i.ticket_id)}>
              {i.unread && <i className="dot" role="img" aria-label="Unread" />}
              <span className="spread"><span className="author">{i.author}</span><time className="muted">{shortTime(i.created_at)}</time></span>
              <span>{i.number} {i.title}</span>
              <span className="muted clamp">{i.body}</span>
            </button>
          ))}
          {!shown.length && <p className="muted pad">No messages yet.</p>}
        </div>
        <div className="inbox-thread">
          {selected ? <TicketThread key={selected} id={selected} /> : <div className="empty muted">Choose a message to read it.</div>}
        </div>
      </div>
    </div>
  )
}
