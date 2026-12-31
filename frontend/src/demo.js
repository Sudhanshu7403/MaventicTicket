/**
 * Demo mode: stands in for the backend with built-in logins and sample data.
 * Everything here ends up in the public website, so keep it free of real people, data and keys.
 * Changes are saved in the visitor's own browser. Chat answers are scripted, not from Claude.
 */
import { ApiError } from './errors.js'

const PASSWORD = 'Demo-1234'
const STORE = 'support-demo-v1'
const HOUR = 3_600_000
const DAY = 24 * HOUR
const REPLY_HOURS = { high: 1, medium: 4, low: 24 }
const TEAMS = {
  Inventory: 'Inventory management', Purchasing: 'Purchasing', Finance: 'Accounts payable',
  'Access and login': 'Access and roles', 'Printing and documents': 'Documents and printing',
}
const USERS = [
  [1, 'Shoumik Chatterjee', 'end_user', 'Warehouse'],
  [2, 'Priya Nair', 'end_user', 'Warehouse'],
  [3, 'Jonas Weber', 'end_user', 'Warehouse'],
  [4, 'Elena Rossi', 'end_user', 'Warehouse'],
  [5, 'Ravi Menon', 'consultant', 'Accounts payable'],
  [6, 'Lena Fischer', 'consultant', 'Access and roles'],
  [7, 'Omar Haddad', 'consultant', 'Access and roles'],
  [8, 'Mei Tan', 'consultant', 'Documents and printing'],
  [9, 'Anika Rao', 'consultant', 'Inventory management'],
].map(([id, name, role, department]) => ({
  id, name, role, department, email: `${name.toLowerCase().replace(' ', '.')}@company.com`,
}))

const ago = (ms) => new Date(Date.now() - ms).toISOString()
const now = () => ago(0)
const userOf = (id) => USERS.find((u) => u.id === id)
const fail = (status, message) => { throw new ApiError(status, message) }

function sampleData() {
  const ticket = (id, title, system, area, urgency, status, consultant, asked, question, answered, reply, extra = {}) => {
    const { requester = 1, read = false, followers = [], error_message = '' } = extra
    return {
      id, title, system, area, urgency, status, error_message, description: question, screen: '',
      affected: 'only_me', team: userOf(consultant).department, requester_id: requester, assignee_id: consultant,
      reply_due_at: ago(-DAY), created_at: ago(asked),
      messages: [
        { id: id * 10, author_id: requester, body: question, internal: false, attachment_id: null, created_at: ago(asked) },
        { id: id * 10 + 1, author_id: consultant, body: reply, internal: false, attachment_id: null, created_at: ago(answered) },
      ],
      // Who follows the conversation, and when each of them last read it.
      readers: { [requester]: read ? now() : ago(asked), [consultant]: now(), ...Object.fromEntries(followers.map((f) => [f, now()])) },
    }
  }
  return {
    nextId: 1, chats: [], outages: [], files: {}, nextTicket: 20440,
    tickets: [
      ticket(20418, 'Supplier invoice on hold', 'SAP S/4HANA', 'Finance', 'high', 'waiting_for_user', 5, 2 * DAY,
        'Invoice 60742 has been on hold since Monday and the supplier is asking for payment.', HOUR,
        'The invoice is waiting for approval. Which approver is shown on the invoice? A screenshot of the approval page would help.'),
      ticket(20431, 'Menu option missing', 'Microsoft Dynamics 365', 'Access and login', 'medium', 'check_fix', 6, DAY,
        'The Receive goods option has disappeared from my home page.', 2 * HOUR,
        'The option is back in your Warehouse menu. Please log in again and check.'),
      ticket(20402, 'Access to create POs', 'NetSuite', 'Access and login', 'medium', 'in_progress', 7, 3 * DAY,
        'I need access to create purchase orders for our branch.', DAY,
        'Your manager approved the request. Access is active from tomorrow morning.'),
      ticket(20389, 'Purchase order print layout', 'Odoo', 'Printing and documents', 'low', 'in_progress', 8, 6 * DAY,
        'The supplier address is cut off when I print a purchase order.', 3 * DAY,
        'I can see the problem in the print template and I’m correcting it.', { read: true }),
      ticket(20377, 'Locked out of my account', 'Oracle Fusion', 'Access and login', 'high', 'closed', 7, 8 * DAY,
        'My account is locked after too many password attempts.', 7 * DAY,
        'Your account is unlocked. You can log in again.', { read: true }),
      ticket(20433, 'Goods receipts blocked, period closed', 'Oracle Fusion', 'Inventory', 'medium', 'in_progress', 9, 3 * HOUR,
        'Goods receipts fail with “The accounting period is closed”.', HOUR,
        'Finance is reviewing the request to reopen the month.',
        { requester: 2, followers: [3, 4], error_message: 'The accounting period is closed' }),
    ],
  }
}

// ---- Storage. Read for every request, so two tabs stay in step. ----

let memory = null // used when the browser blocks or fills up its storage
function load() {
  if (memory) return memory
  try {
    const saved = JSON.parse(localStorage.getItem(STORE))
    if (saved) return saved
  } catch { /* unreadable: start again from the sample data */ }
  const data = sampleData()
  save(data)
  return data
}
function save(data) {
  try {
    localStorage.setItem(STORE, JSON.stringify(data))
    memory = null
  } catch {
    memory = data
  }
}
// The login is per tab, so an end user and a consultant can be open side by side.
const session = {
  get: () => userOf(Number(sessionStorage.getItem(STORE))),
  set: (id) => sessionStorage.setItem(STORE, id),
  clear: () => sessionStorage.removeItem(STORE),
}

// ---- Who can see what: the same rules as the backend ----

const isConsultant = (user) => user.role === 'consultant'
const fromSupport = (message) => isConsultant(userOf(message.author_id))
const canSee = (ticket, message, user) => isConsultant(user) || (!message.internal
  && (ticket.requester_id === user.id || message.author_id === user.id || fromSupport(message)))
const visibleMessages = (ticket, user) => ticket.messages.filter((m) => canSee(ticket, m, user))
const incoming = (ticket, user) => visibleMessages(ticket, user)
  .filter((m) => m.author_id !== user.id && fromSupport(m) !== isConsultant(user))
const isUnread = (ticket, user) => user.id in ticket.readers
  && incoming(ticket, user).some((m) => m.created_at > ticket.readers[user.id])
const number = (ticket) => `INC-${ticket.id}`

function ticketOut(ticket, user, detail) {
  const messages = visibleMessages(ticket, user)
  const last = messages.at(-1)
  const full = isConsultant(user) || ticket.requester_id === user.id
  const requester = userOf(ticket.requester_id)
  const { id, title, system, status, team, urgency, assignee_id, reply_due_at, created_at } = ticket
  return {
    id, title, system, status, team, urgency, assignee_id, reply_due_at, created_at, number: number(ticket),
    assignee: assignee_id ? userOf(assignee_id).name : null, updated_at: last?.created_at ?? created_at,
    last_author: last ? userOf(last.author_id).name : null, unread: isUnread(ticket, user),
    following: !full, requester: full ? requester.name : null,
    ...(detail && {
      messages: messages.map((m) => ({ ...m, author: userOf(m.author_id).name, from_support: fromSupport(m) })),
      ...(full && {
        area: ticket.area, screen: ticket.screen, error_message: ticket.error_message,
        affected: ticket.affected, requester_department: requester.department,
      }),
    }),
  }
}
const byNewest = (list, key = 'updated_at') => list.sort((a, b) => b[key].localeCompare(a[key]))
const visibleTickets = (data, user) => data.tickets.filter((t) => isConsultant(user) || user.id in t.readers)

function addMessage(data, ticket, user, body, extra = {}) {
  ticket.messages.push({ id: data.nextId++, author_id: user.id, body, internal: false, attachment_id: null, created_at: now(), ...extra })
  if (user.id in ticket.readers) ticket.readers[user.id] = now()
}
const expectReply = (ticket) => { ticket.reply_due_at = ago(-REPLY_HOURS[ticket.urgency] * HOUR) }
function assign(ticket, user) {
  ticket.assignee_id = user.id
  ticket.readers[user.id] ??= now()
}

const STOP_WORDS = new Set('a an and are can cannot cant for from i in is it my not of on or says t that the this to was with won'.split(' '))
const words = (...texts) => new Set((texts.join(' ').toLowerCase().match(/\p{L}+/gu) ?? []).filter((w) => !STOP_WORDS.has(w)))
function similar(data, draft, user) {
  const mine = words(draft.title, draft.error_message ?? '')
  let best = null
  let bestScore = 0.5
  for (const ticket of data.tickets) {
    if (ticket.system !== draft.system || ticket.status === 'closed' || user.id in ticket.readers || ticket.created_at < ago(DAY)) continue
    const theirs = words(ticket.title, ticket.error_message)
    const shared = [...mine].filter((w) => theirs.has(w)).length
    const score = shared / Math.max(1, Math.min(mine.size, theirs.size))
    if (shared >= 2 && score >= bestScore) [best, bestScore] = [ticket, score]
  }
  return best
}

// ---- Scripted chat ----

const SYSTEMS = ['SAP S/4HANA', 'Oracle Fusion', 'Microsoft Dynamics 365', 'NetSuite', 'Odoo']
function scriptedTurn(chat, text) {
  const draft = { ...chat.draft }
  const goodsReceipt = /goods receipt/i.test(text)
  if (!draft.description) {
    const summary = text.split(/\s+/).slice(0, 9).join(' ').replace(/[.,;:]$/, '')
    draft.title = goodsReceipt ? `Goods receipt blocked${/period/i.test(text) ? ', period closed' : ''}` : summary
    draft.description = text
    draft.error_message = text.match(/[“"]([^”"]+)[”"]/)?.[1] ?? ''
    if (goodsReceipt) Object.assign(draft, { area: 'Inventory', screen: 'Goods receipt' })
    else if (/log ?in|password|access|locked/i.test(text)) draft.area = 'Access and login'
    else if (/invoice|payment/i.test(text)) draft.area = 'Finance'
    else if (/print/i.test(text)) draft.area = 'Printing and documents'
    else if (/purchase|\bPO\b/i.test(text)) draft.area = 'Purchasing'
  } else if (!SYSTEMS.includes(text) && !/not sure which system|^(only me|my whole team)/i.test(text)) {
    draft.description += `\n${text}`
  }
  draft.system ??= SYSTEMS.find((s) => text.toLowerCase().includes(s.toLowerCase()))
    ?? (/not sure which system/i.test(text) ? 'Not sure' : null)
  if (/whole team/i.test(text)) Object.assign(draft, { affected: 'my_team', urgency: 'high' })
  else if (/only me/i.test(text)) Object.assign(draft, { affected: 'only_me', urgency: /blocked/i.test(text) ? 'high' : 'medium' })

  if (!draft.system) return { draft, next_step: 'ask_system', text: 'Which system were you using?' }
  if (!draft.affected) {
    const tip = /period/i.test(draft.description)
      ? 'If the message says the period is closed, your receipt date falls in a month that is already closed. If the delivery can be booked in an open month, change the date and save it again.'
      : 'Log out, log in again and repeat the step once. That clears up many temporary problems.'
    return { draft, next_step: 'ask_impact', text: `${tip}\n\nIf that doesn’t help, I’ll fill in a ticket for you. Who is affected, and can you keep working?` }
  }
  return { draft, next_step: 'show_ticket', text: 'I’ve filled in the ticket from our chat. Is everything correct? Nothing is sent until you select Create ticket.' }
}

// ---- Requests ----

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

export async function demoRequest(method, fullPath, body = {}) {
  const url = new URL(fullPath, 'http://demo')
  const [area, id, action] = url.pathname.slice(1).split('/')
  const route = `${method} ${area}`

  if (area === 'auth') {
    if (id === 'login') {
      const user = USERS.find((u) => u.email === body.email.trim().toLowerCase())
      if (!user || body.password !== PASSWORD) fail(401, 'That email and password don’t match. Try again or reset your password.')
      session.set(user.id)
      return user
    }
    if (id === 'logout') return session.clear()
    if (id === 'me') return session.get() ?? fail(401, 'Log in to continue.')
    fail(400, `Password reset isn’t available in the demo. Every demo account uses ${PASSWORD}.`)
  }

  const user = session.get() ?? fail(401, 'Log in to continue.')
  if (route === 'POST chats' && action !== 'resolve') await pause(900)
  const data = load()
  const result = handle(data, user, { method, route, area, id, action, body, query: url.searchParams })
  if (method !== 'GET') save(data)
  return result
}

function handle(data, user, { method, route, area, id, action, body, query }) {
  const consultant = isConsultant(user)
  const consultantOnly = () => consultant || fail(403, 'Only consultants can do this.')

  if (area === 'overview') {
    const tickets = visibleTickets(data, user)
    const unread = tickets.filter((t) => isUnread(t, user))
    const listed = consultant ? tickets.filter((t) => t.assignee_id === user.id && t.status !== 'closed') : tickets
    const latest = byNewest(unread.map((t) => ({ number: number(t), ...incoming(t, user).at(-1) })), 'created_at')[0]
    return {
      unread: unread.length,
      latest_unread: latest ? { author: userOf(latest.author_id).name, number: latest.number } : null,
      recent: byNewest([
        ...listed.map((t) => ticketOut(t, user)).map((t) => ({ kind: 'ticket', id: t.id, title: t.title, unread: t.unread, updated_at: t.updated_at })),
        ...data.chats.filter((c) => c.user_id === user.id && !c.ticket_id && !c.resolved)
          .map((c) => ({ kind: 'chat', id: c.id, title: c.title, unread: false, updated_at: c.updated_at })),
      ]).slice(0, 8),
      outages: data.outages,
    }
  }

  if (area === 'inbox') {
    const mine = data.tickets.filter((t) => user.id in t.readers)
    if (method === 'POST') return mine.forEach((t) => { t.readers[user.id] = now() })
    return byNewest(mine.filter((t) => incoming(t, user).length).map((t) => {
      const last = incoming(t, user).at(-1)
      return { ticket_id: t.id, number: number(t), title: t.title, author: userOf(last.author_id).name, body: last.body, created_at: last.created_at, unread: isUnread(t, user) }
    }), 'created_at')
  }

  if (area === 'search') {
    const q = query.get('q').trim().toLowerCase()
    const has = (...texts) => texts.some((text) => text.toLowerCase().includes(q))
    return byNewest([
      ...visibleTickets(data, user)
        .filter((t) => has(`${number(t)} ${t.title}`, ...visibleMessages(t, user).map((m) => m.body)))
        .map((t) => ({ kind: 'ticket', id: t.id, title: t.title, detail: `${number(t)}, ${t.system}`, updated_at: ticketOut(t, user).updated_at })),
      ...data.chats.filter((c) => c.user_id === user.id && !c.ticket_id && has(c.title, ...c.messages.map((m) => m.text)))
        .map((c) => ({ kind: 'chat', id: c.id, title: c.title, detail: c.resolved ? 'Solved in chat' : 'Draft, not sent', updated_at: c.updated_at })),
    ])
  }

  if (area === 'outages') {
    consultantOnly()
    const system = body.system ?? query.get('system')
    data.outages = data.outages.filter((o) => o.system !== system)
    if (method === 'PUT') data.outages.push({ system, message: 'The support team is working on it. You can still report a different problem.' })
    return null
  }

  if (area === 'files') {
    const fileId = data.nextId++
    data.files[fileId] = body.dataUrl
    return { id: fileId }
  }

  const findChat = (chatId) => data.chats.find((c) => c.id === Number(chatId) && c.user_id === user.id) ?? fail(404, 'Chat not found.')

  if (area === 'chats') {
    if (route === 'GET chats') return findChat(id)
    let chat = id && findChat(id)
    if (chat?.ticket_id || chat?.resolved) fail(409, 'This chat is finished. Start a new one.')
    if (action === 'draft') { chat.draft = body; return null }
    if (!chat) {
      chat = { id: data.nextId++, user_id: user.id, title: '', draft: {}, resolved: false, ticket_id: null, messages: [] }
      data.chats.push(chat)
    }
    const say = (role, text, extra) => chat.messages.push({ id: data.nextId++, role, text, next_step: null, attachment_id: null, ...extra })
    chat.updated_at = now()
    if (action === 'resolve') {
      chat.resolved = true
      say('user', 'That fixed it')
      say('assistant', 'Great, glad it’s working again. No ticket was created.')
      return chat
    }
    const turn = scriptedTurn(chat, body.text)
    chat.draft = { screen: '', error_message: '', area: null, affected: null, urgency: null, ...turn.draft, attachment_id: body.attachment_id ?? chat.draft.attachment_id ?? null }
    chat.title = chat.draft.title
    say('user', body.text, { attachment_id: body.attachment_id })
    say('assistant', turn.text, { next_step: turn.next_step })
    return chat
  }

  if (route === 'GET tickets' && !id) return byNewest(visibleTickets(data, user).map((t) => ticketOut(t, user)))

  if (id === 'similar') {
    const match = similar(data, body, user)
    if (!match) return null
    return {
      id: match.id, number: number(match), title: match.title, system: match.system, status: match.status,
      people: Object.keys(match.readers).filter((r) => Number(r) !== match.assignee_id).length,
      latest_update: match.messages.findLast((m) => fromSupport(m) && !m.internal)?.body ?? null,
    }
  }

  if (route === 'POST tickets' && !id) {
    const urgency = body.urgency ?? 'medium'
    const ticket = {
      id: data.nextTicket++, title: body.title, description: body.description, system: body.system, area: body.area ?? null,
      screen: body.screen ?? '', error_message: body.error_message ?? '', affected: body.affected ?? 'only_me', urgency,
      status: 'submitted', team: TEAMS[body.area] ?? 'Service desk', requester_id: user.id, assignee_id: null,
      reply_due_at: '', created_at: now(), messages: [], readers: { [user.id]: now() },
    }
    expectReply(ticket)
    addMessage(data, ticket, user, body.description, { attachment_id: body.attachment_id ?? null })
    if (body.chat_id) findChat(body.chat_id).ticket_id = ticket.id
    data.tickets.push(ticket)
    return ticketOut(ticket, user, true)
  }

  const ticket = data.tickets.find((t) => t.id === Number(id))
  if (action === 'follow') {
    if (!ticket || similar(data, body, user) !== ticket) fail(404, 'That ticket is no longer available to follow.')
    if (body.chat_id) findChat(body.chat_id).ticket_id = ticket.id
    ticket.readers[user.id] = now()
    return ticketOut(ticket, user, true)
  }
  if (!ticket || !(consultant || user.id in ticket.readers)) fail(404, 'Ticket not found.')
  const closed = ticket.status === 'closed'
  const own = ticket.requester_id === user.id

  if (action === 'read') { if (user.id in ticket.readers) ticket.readers[user.id] = now(); return null }
  if (action === 'suggest-reply') {
    consultantOnly()
    const name = userOf(ticket.requester_id).name.split(' ')[0]
    return { reply: `Thanks for the details, ${name}. I’m looking into this now. Could you send a screenshot of the ${ticket.system} page where it happens?` }
  }
  if (closed && ['messages', 'assign', 'urgent'].includes(action)) fail(409, 'This ticket is closed. Reopen it to reply.')

  if (action === 'messages') {
    if (consultant && !body.internal) {
      if (!ticket.assignee_id) assign(ticket, user)
      ticket.status = body.status ?? 'in_progress'
      ticket.reply_due_at = ago(-DAY)
    } else if (own) {
      if (['waiting_for_user', 'check_fix'].includes(ticket.status)) ticket.status = 'in_progress'
      expectReply(ticket)
    }
    addMessage(data, ticket, user, body.body, { internal: consultant && !!body.internal, attachment_id: body.attachment_id ?? null })
  } else if (action === 'assign') {
    consultantOnly()
    assign(ticket, user)
    if (ticket.status === 'submitted') ticket.status = 'assigned'
  } else if (method === 'PATCH') {
    consultantOnly()
    if (body.urgency) ticket.urgency = body.urgency
  } else if (action) {
    if (!own) fail(403, 'Only the person who created this ticket can do this.')
    if (action === 'urgent' && ticket.urgency !== 'high') {
      ticket.urgency = 'high'
      expectReply(ticket)
      addMessage(data, ticket, user, 'This is urgent for me.')
    } else if (action === 'close' && !closed) {
      ticket.status = 'closed'
      addMessage(data, ticket, user, 'Yes, it’s fixed. Close it.')
    } else if (action === 'reopen') {
      ticket.status = ticket.assignee_id ? 'in_progress' : 'submitted'
      expectReply(ticket)
      addMessage(data, ticket, user, [body.reason, body.note].filter(Boolean).join('\n'))
    }
  }
  return ticketOut(ticket, user, true)
}

// ---- Screenshots, shrunk so they fit in the browser's storage ----

export async function demoUpload(file) {
  const image = await createImageBitmap(file).catch(() => fail(415, 'Choose a PNG, JPEG or WebP image.'))
  const scale = Math.min(1, 1200 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, image.width * scale)
  canvas.height = Math.max(1, image.height * scale)
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  const { id } = await demoRequest('POST', '/files', { dataUrl: canvas.toDataURL('image/jpeg', 0.8) })
  return id
}
// Browsers refuse to open data: links in a new tab, so hand out blob: links instead.
const fileUrls = new Map()
export function demoFileUrl(id) {
  if (!fileUrls.has(id)) {
    const data = load().files[id]
    if (!data) return ''
    const bytes = Uint8Array.from(atob(data.split(',')[1]), (c) => c.charCodeAt(0))
    fileUrls.set(id, URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })))
  }
  return fileUrls.get(id)
}
