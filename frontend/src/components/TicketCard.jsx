import { AFFECTED, URGENCY, longTime, nextReply, statusOf } from '../format.js'
import { useApp } from '../context.js'
import { StatusBadge } from './ui.jsx'

const STAGES = ['Submitted', 'Assigned', 'In progress', 'Resolved']

export default function TicketCard({ ticket }) {
  const { consultant } = useApp()
  const { stage } = statusOf(ticket, consultant)
  const rows = [
    consultant && ['Requested by', [ticket.requester, ticket.requester_department].filter(Boolean).join(', ')],
    consultant && ['Assigned to', ticket.assignee ?? 'Nobody yet'],
    ['Team', ticket.team],
    ['Urgency', URGENCY[ticket.urgency]],
    consultant && ['Affected', AFFECTED[ticket.affected]],
    ticket.status === 'closed'
      ? ['Last update', longTime(ticket.updated_at)]
      : ['Next reply', nextReply(ticket, consultant)],
    ticket.screen && ['Screen', ticket.screen],
    ticket.error_message && ['Error message', ticket.error_message],
  ].filter(Boolean)

  return (
    <section className="card" aria-label="Ticket details">
      <div className="spread">
        <span className="muted">{ticket.number}, {ticket.system}</span>
        <StatusBadge ticket={ticket} />
      </div>
      <h2>{ticket.title}</h2>
      <ol className="stages">
        {STAGES.map((name, i) => (
          <li key={name} className={i <= stage ? 'done' : ''} aria-current={i === stage ? 'step' : undefined}>{name}</li>
        ))}
      </ol>
      <dl>{rows.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}</dl>
    </section>
  )
}
