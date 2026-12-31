export const SYSTEMS = [
  { name: 'SAP S/4HANA', about: 'Finance and purchasing', tone: 'blue' },
  { name: 'Oracle Fusion', about: 'Inventory and receiving', tone: 'red' },
  { name: 'Microsoft Dynamics 365', about: 'Warehouse', tone: 'purple', letter: 'D' },
  { name: 'NetSuite', about: 'Purchasing for branches', tone: 'teal' },
  { name: 'Odoo', about: 'Printing and documents', tone: 'amber' },
  { name: 'Not sure', about: 'We’ll work it out from your message', tone: 'green', letter: '?' },
]
export const AREAS = [
  'Inventory', 'Purchasing', 'Finance', 'Access and login', 'Printing and documents', 'Other',
]
export const AFFECTED = { only_me: 'Only me', my_team: 'My team', whole_site: 'Whole site' }
export const URGENCY = { low: 'Low', medium: 'Medium', high: 'High' }

const STATUS = {
  submitted: { label: 'Submitted', tone: 'green', stage: 0 },
  assigned: { label: 'Assigned', tone: 'blue', stage: 1 },
  in_progress: { label: 'In progress', tone: 'blue', stage: 2 },
  waiting_for_user: { label: 'Waiting for you', consultant: 'Waiting for user', tone: 'amber', stage: 2 },
  check_fix: { label: 'Check the fix', consultant: 'Fix to confirm', tone: 'purple', stage: 2 },
  closed: { label: 'Closed', tone: 'grey', stage: 3 },
}
export function statusOf(ticket, isConsultant) {
  const status = STATUS[ticket.status]
  return { ...status, label: (isConsultant && status.consultant) || status.label }
}
export const needsUser = (ticket) => ['waiting_for_user', 'check_fix'].includes(ticket.status)

const DAY = 86_400_000
function daysFromToday(date) {
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((midnight(date) - midnight(new Date())) / DAY)
}
const clock = (date) => date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

/** "10:42" today, then "Yesterday", "Monday", "4 Mar". */
export function shortTime(iso) {
  const date = new Date(iso)
  const days = daysFromToday(date)
  if (days === 0) return clock(date)
  if (days === -1) return 'Yesterday'
  if (days > -7) return date.toLocaleDateString('en-GB', { weekday: 'long' })
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
export function longTime(iso) {
  const time = shortTime(iso)
  if (time.includes(':')) return `today, ${time}`
  return time === 'Yesterday' ? 'yesterday' : time
}

export function nextReply(ticket, isConsultant) {
  if (ticket.status === 'closed') return isConsultant ? 'None' : 'Open to reopen'
  if (needsUser(ticket)) return isConsultant ? 'Waiting for user' : 'Waiting for you'
  const due = new Date(ticket.reply_due_at)
  const hours = Math.ceil((due - new Date()) / 3_600_000)
  if (hours <= 0) return isConsultant ? 'Overdue' : 'Soon'
  if (hours <= 4) return `Within ${hours} hour${hours === 1 ? '' : 's'}`
  const days = daysFromToday(due)
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : shortTime(ticket.reply_due_at)
}

export const initials = (name) => name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
export const firstName = (name) => name.split(/\s+/)[0]
