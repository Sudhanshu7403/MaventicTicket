import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api.js'
import { useApp } from '../context.js'
import { AFFECTED, AREAS, SYSTEMS, URGENCY } from '../format.js'
import SimilarTicket from './SimilarTicket.jsx'
import { Alert, Field, ScreenshotPicker, Segmented, Select } from './ui.jsx'

const REQUIRED = {
  title: 'Add a title so the team knows what the ticket is about.',
  description: 'Describe what happened.',
  system: 'Choose the system you were using.',
}

/** Used for the manual form and for checking the draft that came out of a chat. */
export default function TicketForm({ draft, onChange, chatId, secondary }) {
  const { refresh } = useApp()
  const navigate = useNavigate()
  const [checked, setChecked] = useState(false)
  const [similar, setSimilar] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const set = (field) => (value) => onChange({ ...draft, [field]: value })
  const input = (field) => ({ value: draft[field] ?? '', onChange: (e) => set(field)(e.target.value) })
  const missing = (field) => (checked && !draft[field]?.trim() ? REQUIRED[field] : '')

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      setSimilar(null)
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function open(ticket) {
    await refresh()
    navigate(`/tickets/${ticket.id}`)
  }
  const create = () => run(async () => open(await api.post('/tickets', { ...draft, chat_id: chatId })))
  const follow = () => run(async () => {
    await open(await api.post(`/tickets/${similar.id}/follow`, { ...draft, chat_id: chatId }))
  })
  function submit(event) {
    event.preventDefault()
    setChecked(true)
    if (Object.keys(REQUIRED).some((field) => !draft[field]?.trim())) return
    run(async () => {
      const match = await api.post('/tickets/similar', draft)
      if (match) setSimilar(match)
      else await open(await api.post('/tickets', { ...draft, chat_id: chatId }))
    })
  }

  return (
    <form className="ticket-form" onSubmit={submit} noValidate>
      <Field label="Title" error={missing('title')}>
        {(p) => <input {...p} {...input('title')} maxLength={200} placeholder="Short summary of the problem" />}
      </Field>
      <Field label="What happened?" error={missing('description')}>
        {(p) => <textarea {...p} {...input('description')} rows={3} maxLength={8000} placeholder="What were you doing, and what did the system show?" />}
      </Field>
      <div className="pair">
        <Field label="System" error={missing('system')}>
          {(p) => (
            <Select {...p} empty={!draft.system} value={draft.system ?? ''} onChange={(e) => set('system')(e.target.value || null)}>
              <option value="">Choose your system</option>
              {SYSTEMS.map((s) => <option key={s.name}>{s.name}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Area">
          {(p) => (
            <Select {...p} empty={!draft.area} value={draft.area ?? ''} onChange={(e) => set('area')(e.target.value || null)}>
              <option value="">Choose an area</option>
              {AREAS.map((a) => <option key={a}>{a}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Screen or module">
          {(p) => <input {...p} {...input('screen')} maxLength={200} placeholder="For example Goods receipt" />}
        </Field>
        <Field label="Error message">
          {(p) => <input {...p} {...input('error_message')} maxLength={2000} placeholder="Paste the message here" />}
        </Field>
        <Segmented label="Who is affected?" options={AFFECTED} value={draft.affected} onChange={set('affected')} />
        <Segmented label="How urgent is it?" options={URGENCY} value={draft.urgency} onChange={set('urgency')} />
      </div>
      <ScreenshotPicker value={draft.attachment_id} onChange={set('attachment_id')} className="dropzone" label="Add a screenshot" />
      <Alert>{error}</Alert>
      <div className="actions">
        <button className="btn primary" disabled={busy}>Create ticket</button>
        {secondary}
      </div>
      {similar && (
        <SimilarTicket ticket={similar} busy={busy} onFollow={follow} onCreate={create} onBack={() => setSimilar(null)} />
      )}
    </form>
  )
}
