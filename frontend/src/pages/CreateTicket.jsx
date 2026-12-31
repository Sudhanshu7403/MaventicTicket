import { useState } from 'react'
import { Link } from 'react-router'
import TicketForm from '../components/TicketForm.jsx'

const EMPTY = {
  title: '', description: '', system: null, area: null, screen: '', error_message: '',
  affected: null, urgency: null, attachment_id: null,
}

export default function CreateTicket() {
  const [draft, setDraft] = useState(EMPTY)
  return (
    <div className="page">
      <header className="page-title"><h1>Create ticket manually</h1></header>
      <div className="scroll">
        <div className="column thread">
          <p className="muted">Add a title, what happened and your system. The rest is optional.</p>
          <TicketForm draft={draft} onChange={setDraft} secondary={<Link className="btn" to="/">Describe it in chat instead</Link>} />
        </div>
      </div>
    </div>
  )
}
