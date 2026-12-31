import { useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router'
import { api } from './api.js'
import { AppContext } from './context.js'
import Layout from './components/Layout.jsx'
import TicketThread from './components/TicketThread.jsx'
import ChatPage from './pages/ChatPage.jsx'
import CreateTicket from './pages/CreateTicket.jsx'
import Inbox from './pages/Inbox.jsx'
import Login from './pages/Login.jsx'
import Outages from './pages/Outages.jsx'
import ResetPassword from './pages/ResetPassword.jsx'
import SearchPage from './pages/SearchPage.jsx'
import Tickets from './pages/Tickets.jsx'

const NOTHING_YET = { unread: 0, latest_unread: null, recent: [], outages: [] }

function TicketPage() {
  const { id } = useParams()
  return <TicketThread key={id} id={id} withHeader />
}
function ExistingChat() {
  const { id } = useParams()
  return <ChatPage key={id} id={id} />
}

export default function App() {
  const [user, setUser] = useState(undefined) // undefined while we check for a session
  const [overview, setOverview] = useState(NOTHING_YET)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const ended = () => { setUser(null); setOverview(NOTHING_YET) }
    window.addEventListener('session-ended', ended)
    api.get('/auth/me').then(setUser).catch((error) => { if (error.status !== 401) setFailed(true) })
    return () => window.removeEventListener('session-ended', ended)
  }, [])

  const refresh = useCallback(() => api.get('/overview').then(setOverview).catch(() => {}), [])
  const userId = user?.id
  useEffect(() => {
    if (!userId) return
    refresh()
    const timer = setInterval(refresh, 20_000)
    return () => clearInterval(timer)
  }, [userId, refresh])

  if (failed) {
    return (
      <div className="empty">
        <h2>Can’t reach the server</h2>
        <p className="muted">Check that the API and database are running.</p>
        <button className="btn" onClick={() => window.location.reload()}>Try again</button>
      </div>
    )
  }
  if (user === undefined) return null

  if (!user) {
    return (
      <Routes>
        <Route path="/forgot-password" element={<ResetPassword />} />
        <Route path="/reset-password" element={<ResetPassword choose />} />
        <Route path="*" element={<Login onLogin={setUser} />} />
      </Routes>
    )
  }

  const consultant = user.role === 'consultant'
  return (
    <AppContext value={{ user, setUser, overview, refresh, consultant }}>
      <Routes>
        <Route path="/reset-password" element={<ResetPassword choose />} />
        <Route element={<Layout />}>
          <Route path="/tickets" element={<Tickets />} />
          <Route path="/tickets/:id" element={<TicketPage />} />
          <Route path="/messages" element={<Inbox />} />
          <Route path="/search" element={<SearchPage />} />
          {consultant ? (
            <Route path="/outages" element={<Outages />} />
          ) : (
            <>
              <Route path="/" element={<ChatPage />} />
              <Route path="/chat/:id" element={<ExistingChat />} />
              <Route path="/create" element={<CreateTicket />} />
            </>
          )}
          <Route path="*" element={<Navigate to={consultant ? '/tickets' : '/'} replace />} />
        </Route>
      </Routes>
    </AppContext>
  )
}
