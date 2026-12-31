import logo from '../assets/maventic-logo.png'

export default function AuthLayout({ children }) {
  return (
    <div className="auth">
      <main className="auth-form">
        <img className="logo" src={logo} alt="Maventic" />
        <div className="auth-box">{children}</div>
      </main>
      <aside className="auth-side">
        <div>
          <h2>Tell us what’s not working. We’ll fill in the ticket.</h2>
          <p>One place for help with all your business systems.</p>
          <div className="auth-demo" aria-hidden="true">
            <div className="bubble">I can’t record a goods receipt</div>
            <p>I’ve filled in a ticket for you. Is everything correct?</p>
            <div className="auth-ticket">
              <div><strong>Goods receipt blocked</strong><small>Inventory, medium urgency</small></div>
              <span className="badge amber">Draft, not sent</span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  )
}
