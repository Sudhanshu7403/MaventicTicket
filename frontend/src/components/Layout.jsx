import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { Activity, ChevronUp, Inbox, ListChecks, LogOut, Menu, PencilLine, Search, TicketPlus } from 'lucide-react'
import { DEMO, api } from '../api.js'
import { useApp } from '../context.js'
import { initials } from '../format.js'
import logo from '../assets/maventic-logo.png'

export default function Layout() {
  const { user, setUser, overview, consultant } = useApp()
  const [open, setOpen] = useState(false)
  const [account, setAccount] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const links = consultant
    ? [
        ['/tickets', 'Ticket queue', ListChecks, 'amber'],
        ['/messages', 'Unread messages', Inbox, 'red'],
        ['/search', 'Search tickets', Search, 'purple'],
        ['/outages', 'System outages', Activity, 'teal'],
      ]
    : [
        ['/', 'New chat', PencilLine, 'blue'],
        ['/create', 'Create ticket manually', TicketPlus, 'teal'],
        ['/tickets', 'My tickets', ListChecks, 'amber'],
        ['/messages', 'Unread messages', Inbox, 'red'],
        ['/search', 'Search chats', Search, 'purple'],
      ]

  async function logout() {
    await api.post('/auth/logout').catch(() => {})
    setUser(null)
    navigate('/')
  }

  return (
    <div className="shell">
      <button className="menu-button" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Menu size={20} />
      </button>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <aside className={`sidebar ${open ? 'open' : ''}`} onClick={(e) => e.target.closest('a') && setOpen(false)}>
        <img className="logo" src={logo} alt="Maventic" />
        <strong className="product">Support Team</strong>
        <nav aria-label="Main">
          {links.map(([to, label, Icon, tone]) => (
            <NavLink key={to} to={to} end className="nav-link">
              <Icon size={17} strokeWidth={1.75} className={`ink-${tone}`} aria-hidden />
              <span>{label}</span>
              {to === '/messages' && overview.unread > 0 && <b className="count">{overview.unread}</b>}
            </NavLink>
          ))}
        </nav>
        {overview.recent.length > 0 && <h2 className="recent-title">{consultant ? 'Assigned to me' : 'Recent'}</h2>}
        <nav className="recent" aria-label="Recent">
          {overview.recent.map((item) => {
            const to = `/${item.kind === 'chat' ? 'chat' : 'tickets'}/${item.id}`
            return (
              <Link key={to} to={to} className={`nav-link ${pathname === to ? 'active' : ''}`}>
                <span>{item.title}</span>
                {item.kind === 'chat' && <small>Draft</small>}
                {item.unread && <i className="dot" role="img" aria-label="Unread" />}
              </Link>
            )
          })}
        </nav>
        {DEMO && <p className="demo-note">Demo: sample data, saved only in this browser. Chat answers are scripted.</p>}
        <div className="account">
          {account && <div className="account-details"><small>Logged in as</small>{user.email}</div>}
          <span className="avatar purple">{initials(user.name)}</span>
          <div className="account-name">{user.name}<small>{user.department}</small></div>
          <button className="icon-btn" aria-label="Account details" aria-expanded={account} onClick={() => setAccount(!account)}>
            <ChevronUp size={16} />
          </button>
          <button className="icon-btn" aria-label="Log out" onClick={logout}><LogOut size={16} /></button>
        </div>
      </aside>
      <main><Outlet /></main>
    </div>
  )
}
