import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Lock, Sparkles } from 'lucide-react'
import { api } from '../api.js'
import { useApp } from '../context.js'
import { URGENCY, firstName, initials, shortTime } from '../format.js'
import Composer from './Composer.jsx'
import TicketCard from './TicketCard.jsx'
import { Alert, Screenshot, Select } from './ui.jsx'

const REASONS = ['It’s still missing or broken', 'It came back, then broke again', 'Something else']

function Message({ message, mine }) {
  if (mine && !message.internal) {
    return <div className="bubble">{message.body}<Screenshot id={message.attachment_id} /></div>
  }
  return (
    <article className={`reply ${message.internal ? 'internal' : ''}`}>
      <span className={`avatar ${message.from_support ? 'teal' : 'purple'}`}>{initials(message.author)}</span>
      <div>
        <strong>{message.author}</strong> <time className="muted" dateTime={message.created_at}>{shortTime(message.created_at)}</time>
        {message.internal && <span className="badge grey"><Lock size={11} aria-hidden /> Internal note</span>}
        <p>{message.body}</p>
        <Screenshot id={message.attachment_id} />
      </div>
    </article>
  )
}

function ReopenForm({ onReopen, onCancel, busy }) {
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onReopen({ reason, note }) }}>
      <p id="reopen-label">What is still wrong?</p>
      <div className="actions" role="group" aria-labelledby="reopen-label">
        {REASONS.map((r) => (
          <button type="button" key={r} className="btn choice" aria-pressed={r === reason} onClick={() => setReason(r === reason ? '' : r)}>{r}</button>
        ))}
      </div>
      <textarea className="input" rows={3} maxLength={4000} aria-label="Tell us what you see now" placeholder="Tell us what you see now" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="actions">
        <button className="btn primary" disabled={busy || !(note.trim() || (reason && reason !== REASONS[2]))}>Reopen ticket</button>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

export default function TicketThread({ id, withHeader }) {
  const { user, consultant, refresh } = useApp()
  const [ticket, setTicket] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reopening, setReopening] = useState(false)
  const [text, setText] = useState('')
  const [internal, setInternal] = useState(false)
  const [afterSending, setAfterSending] = useState('in_progress')
  const url = `/tickets/${id}`

  const show = useCallback(async (next) => {
    setTicket(next)
    if (next.unread) {
      await api.post(`/tickets/${next.id}/read`)
      refresh()
    }
  }, [refresh])

  useEffect(() => {
    let current = true
    const load = () => api.get(url)
      .then((next) => current && show(next))
      .catch((e) => current && setError(e.message))
    load()
    const timer = setInterval(load, 15_000)
    return () => { current = false; clearInterval(timer) }
  }, [url, show])

  async function act(request) {
    setBusy(true)
    setError('')
    try {
      setTicket(await request())
      setReopening(false)
      refresh()
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }
  const post = (action, body) => act(() => api.post(`${url}/${action}`, body))

  async function send(body, attachment_id) {
    const extra = consultant ? { internal, ...(internal ? {} : { status: afterSending }) } : {}
    const sent = await post('messages', { body, attachment_id, ...extra })
    if (sent) { setText(''); setInternal(false); setAfterSending('in_progress') }
    return sent
  }
  async function suggest() {
    setBusy(true)
    setError('')
    try {
      setText((await api.post(`${url}/suggest-reply`)).reply)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (!ticket) return <div className="column thread">{error ? <Alert>{error}</Alert> : <p className="muted">Loading…</p>}</div>

  const own = !consultant && !ticket.following
  const closed = ticket.status === 'closed'
  const answered = ticket.messages.some((m) => m.from_support && !m.internal)
  const replyTo = consultant ? firstName(ticket.requester) : ticket.assignee ? firstName(ticket.assignee) : 'the team'

  let next = null
  if (reopening) {
    next = <ReopenForm busy={busy} onReopen={(body) => post('reopen', body)} onCancel={() => setReopening(false)} />
  } else if (own && closed) {
    next = (
      <>
        <p>Your ticket is closed. If the problem comes back, open it from My tickets under Closed and select Reopen ticket.</p>
        <div className="actions">
          <button className="chip red" onClick={() => setReopening(true)}>Reopen ticket</button>
          <Link className="btn" to="/tickets">See my tickets</Link>
          <Link className="btn" to="/">Report another problem</Link>
        </div>
      </>
    )
  } else if (own && ticket.status === 'check_fix') {
    next = (
      <>
        <strong>Is this fixed?</strong>
        <div className="actions">
          <button className="chip green" disabled={busy} onClick={() => post('close')}>Yes, close it</button>
          <button className="chip red" onClick={() => setReopening(true)}>No, reopen it</button>
        </div>
      </>
    )
  } else if (own && ticket.urgency !== 'high') {
    next = <div className="actions"><button className="chip red" disabled={busy} onClick={() => post('urgent')}>Mark as urgent</button></div>
  } else if (ticket.following) {
    next = <div className="actions"><Link className="chip teal" to="/create">Create my own ticket</Link></div>
  }

  return (
    <div className="page">
      {withHeader && <header className="page-title"><h1>{ticket.title}</h1></header>}
      <div className="scroll">
        <div className="column thread">
          <TicketCard ticket={ticket} />
          {consultant && !closed && (
            <div className="toolbar">
              {ticket.assignee_id !== user.id && <button className="btn primary" disabled={busy} onClick={() => post('assign')}>Assign to me</button>}
              <label>Urgency
                <Select value={ticket.urgency} disabled={busy} onChange={(e) => act(() => api.patch(url, { urgency: e.target.value }))}>
                  {Object.entries(URGENCY).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
                </Select>
              </label>
            </div>
          )}
          {ticket.following && <p>You’re following this ticket. Updates will appear here and under Unread messages.</p>}
          {ticket.messages.map((m) => <Message key={m.id} message={m} mine={m.author_id === user.id} />)}
          {own && !answered && !closed && <p>Your ticket is created. The team will reply here and under Unread messages.</p>}
          <Alert>{error}</Alert>
          {next}
        </div>
      </div>
      {!closed && !reopening && (
        <div className="column dock">
          <Composer placeholder={internal ? 'Write an internal note' : `Reply to ${replyTo}`} onSend={send} busy={busy} text={text} setText={setText}>
            {consultant && (
              <>
                <button type="button" className="text-btn" disabled={busy} onClick={suggest}><Sparkles size={16} aria-hidden /> {busy ? 'Working…' : 'Suggest reply'}</button>
                <label className="check"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note</label>
                {!internal && (
                  <Select aria-label="After sending" value={afterSending} onChange={(e) => setAfterSending(e.target.value)}>
                    <option value="in_progress">Keep in progress</option>
                    <option value="waiting_for_user">Wait for the user</option>
                    <option value="check_fix">Ask them to check the fix</option>
                  </Select>
                )}
              </>
            )}
          </Composer>
        </div>
      )}
    </div>
  )
}
