import { useEffect, useRef } from 'react'
import { StatusBadge } from './ui.jsx'

export default function SimilarTicket({ ticket, busy, onFollow, onCreate, onBack }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog ref={dialog} className="modal" aria-labelledby="similar-title" onCancel={(e) => { e.preventDefault(); onBack() }}>
      <h2 id="similar-title">
        {ticket.people === 1 ? 'Someone reported this today' : `${ticket.people} people reported this today`}
      </h2>
      <p className="muted">Follow their ticket and you’ll get every update without creating a new one.</p>
      <div className="modal-ticket">
        <div className="spread"><strong>{ticket.title}</strong><StatusBadge ticket={ticket} /></div>
        <p className="muted">{ticket.number}, {ticket.system}</p>
        {ticket.latest_update && <p>Latest update: {ticket.latest_update}</p>}
      </div>
      <div className="actions">
        <button type="button" className="btn primary" disabled={busy} onClick={onFollow}>Follow this ticket</button>
        <button type="button" className="btn" disabled={busy} onClick={onCreate}>Create my own ticket</button>
        <button type="button" className="btn" disabled={busy} onClick={onBack}>Back to form</button>
      </div>
    </dialog>
  )
}
