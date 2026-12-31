import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { Moon, Sun, Sunrise } from 'lucide-react'
import { api } from '../api.js'
import { useApp } from '../context.js'
import { SYSTEMS, firstName } from '../format.js'
import Composer from '../components/Composer.jsx'
import TicketForm from '../components/TicketForm.jsx'
import { Alert, Screenshot } from '../components/ui.jsx'

function partOfDay() {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return ['morning', Sunrise, 'amber']
  if (hour >= 12 && hour < 18) return ['afternoon', Sun, 'teal']
  return ['evening', Moon, 'purple']
}

const IMPACT = [
  ['Only me, I can keep working', 'green'],
  ['Only me, I’m blocked', 'amber'],
  ['My whole team is blocked', 'red'],
]

function Greeting({ children, onQuick, error }) {
  const { user, overview } = useApp()
  const [time, Icon, tone] = partOfDay()
  return (
    <div className={`home ${time}`}>
      <header className="page-title"><h1>New chat</h1></header>
      <div className="column home-body">
        {overview.outages.map((o) => (
          <div className="outage" role="status" key={o.system}><strong>{o.system} isn’t responding</strong>{o.message}</div>
        ))}
        <h2 className="greeting"><span className={`round ${tone}`}><Icon size={22} aria-hidden /></span>Good {time}, {firstName(user.name)}</h2>
        <p className="muted lead">What’s not working today?</p>
        <Alert>{error}</Alert>
        {children}
        <div className="actions center">
          <button className="chip red" onClick={() => onQuick('I got an error message')}>I got an error message</button>
          <button className="chip amber" onClick={() => onQuick('I can’t log in')}>I can’t log in</button>
          <button className="chip purple" onClick={() => onQuick('I need access')}>I need access</button>
          <Link className="chip teal" to="/create">Create ticket manually</Link>
        </div>
        {overview.unread > 0 && (
          <div className="unread-banner">
            <i className="dot" />
            <div>
              {overview.unread} unread message{overview.unread === 1 ? '' : 's'} about your tickets
              <span className="muted">{overview.latest_unread.author} replied on {overview.latest_unread.number}</span>
            </div>
            <Link className="btn" to="/messages">Read messages</Link>
          </div>
        )}
      </div>
    </div>
  )
}

export default function ChatPage({ id }) {
  const { refresh } = useApp()
  const navigate = useNavigate()
  const location = useLocation()
  const [chat, setChat] = useState(location.state?.chat ?? null)
  const [draft, setDraft] = useState(chat?.draft ?? null)
  const [panel, setPanel] = useState(chat?.messages.at(-1)?.next_step === 'show_ticket')
  const [text, setText] = useState('')
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  const end = useRef(null)

  function show(next) {
    setChat(next)
    setDraft(next.draft)
    setPanel(!next.resolved && next.messages.at(-1)?.next_step === 'show_ticket')
  }

  const loaded = !id || !!chat
  useEffect(() => {
    if (loaded) return
    let current = true
    api.get(`/chats/${id}`).then((c) => current && show(c)).catch((e) => current && setError(e.message))
    return () => { current = false }
  }, [id, loaded])

  const count = chat?.messages.length
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [count, pending])

  async function send(message, attachment_id = null) {
    setPending({ text: message, attachment_id })
    setText('')
    setError('')
    try {
      const body = { text: message, attachment_id }
      if (id) {
        if (panel) await api.put(`/chats/${id}/draft`, draft)
        show(await api.post(`/chats/${id}/messages`, body))
        refresh()
      } else {
        const started = await api.post('/chats', body)
        refresh()
        navigate(`/chat/${started.id}`, { state: { chat: started } })
      }
      return true
    } catch (e) {
      setError(e.message)
      setText(message)
      return false
    } finally {
      setPending(null)
    }
  }

  async function run(request) {
    setError('')
    try {
      await request()
    } catch (e) {
      setError(e.message)
    }
  }
  const resolve = () => run(async () => { show(await api.post(`/chats/${id}/resolve`)); refresh() })
  const keepChatting = () => run(async () => { await api.put(`/chats/${id}/draft`, draft); setPanel(false) })

  if (chat?.ticket_id) return <Navigate to={`/tickets/${chat.ticket_id}`} replace />

  const composer = (
    <Composer busy={!!pending} text={text} setText={setText} onSend={send}
      placeholder={id || pending ? 'Reply, or add more detail' : 'Describe the problem, or paste the error message'} />
  )
  if (!id && !pending) return <Greeting onQuick={send} error={error}>{composer}</Greeting>

  const messages = chat?.messages ?? []
  const step = pending || chat?.resolved ? null : messages.at(-1)?.next_step
  return (
    <div className="page">
      <header className="page-title"><h1>{chat?.title ?? 'New chat'}</h1></header>
      <div className={`chat ${panel ? 'with-panel' : ''}`}>
        <div className="chat-main">
          <div className="scroll">
            <div className="column thread" aria-live="polite">
              {messages.map((m) => m.role === 'user'
                ? <div className="bubble" key={m.id}>{m.text}<Screenshot id={m.attachment_id} /></div>
                : <p className="assistant" key={m.id}>{m.text}</p>)}
              {pending && <div className="bubble">{pending.text}<Screenshot id={pending.attachment_id} /></div>}
              {pending && <p className="typing" role="status"><span className="sr-only">Working on an answer</span><i /><i /><i /></p>}
              {step === 'ask_system' && (
                <div className="systems">
                  {SYSTEMS.map((s) => (
                    <button key={s.name} onClick={() => send(s.name === 'Not sure' ? 'I’m not sure which system' : s.name)}>
                      <span className={`tile ${s.tone}`} aria-hidden>{s.letter ?? s.name[0]}</span>
                      <span>{s.name}<small>{s.about}</small></span>
                    </button>
                  ))}
                </div>
              )}
              {step === 'ask_impact' && (
                <div className="actions">
                  {IMPACT.map(([label, tone]) => <button key={label} className={`chip ${tone}`} onClick={() => send(label)}>{label}</button>)}
                  <button className="btn" onClick={resolve}>That fixed it</button>
                </div>
              )}
              {!panel && draft?.title && !chat.resolved && !pending && step !== 'ask_impact' && step !== 'ask_system' && (
                <div className="actions"><button className="btn" onClick={() => setPanel(true)}>Check your ticket</button></div>
              )}
              {chat?.resolved && <div className="actions"><Link className="btn" to="/">Report another problem</Link></div>}
              {error && <><Alert>{error}</Alert><div className="actions"><Link className="chip teal" to="/create">Create ticket manually</Link></div></>}
              <div ref={end} />
            </div>
          </div>
          {!chat?.resolved && <div className="column dock">{composer}</div>}
        </div>
        {panel && draft && (
          <aside className="panel" aria-label="Check your ticket">
            <div className="spread"><h2>Check your ticket</h2><span className="badge amber">Draft, not sent</span></div>
            <p className="muted">Filled in from your chat. You can edit every field.</p>
            <TicketForm draft={draft} onChange={setDraft} chatId={Number(id)}
              secondary={<button type="button" className="btn" onClick={keepChatting}>Keep chatting</button>} />
          </aside>
        )}
      </div>
    </div>
  )
}
