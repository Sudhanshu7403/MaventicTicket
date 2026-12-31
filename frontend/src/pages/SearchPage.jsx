import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api.js'
import { useApp } from '../context.js'
import { longTime } from '../format.js'
import { Alert } from '../components/ui.jsx'

export default function SearchPage() {
  const { consultant } = useApp()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [error, setError] = useState('')
  const title = consultant ? 'Search tickets' : 'Search chats'

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      if (!query.trim()) { setResults(null); return }
      api.get(`/search?q=${encodeURIComponent(query)}`)
        .then((found) => { if (current) { setResults(found); setError('') } })
        .catch((e) => current && setError(e.message))
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [query])

  return (
    <div className="page">
      <header className="page-title"><h1>{title}</h1></header>
      <div className="scroll">
        <div className="column thread">
          <input className="input" type="search" autoFocus aria-label={title} placeholder="Search by title, ticket number or message" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Alert>{error}</Alert>
          {results?.length === 0 && <p className="muted">Nothing matches “{query}”.</p>}
          {results?.map((r) => (
            <Link key={r.kind + r.id} className="result" to={`/${r.kind === 'chat' ? 'chat' : 'tickets'}/${r.id}`}>
              <span>{r.title}<small>{r.detail}</small></span>
              <time className="muted">{longTime(r.updated_at)}</time>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
