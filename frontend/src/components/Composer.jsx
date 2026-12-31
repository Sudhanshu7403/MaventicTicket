import { useState } from 'react'
import { ArrowUp, Plus } from 'lucide-react'
import { ScreenshotPicker } from './ui.jsx'

/** `onSend(text, attachmentId)` resolves to true when the message was accepted. */
export default function Composer({ placeholder, onSend, busy, text, setText, children }) {
  const [attachment, setAttachment] = useState(null)

  async function submit(event) {
    event?.preventDefault()
    if (busy || !text.trim()) return
    if (await onSend(text.trim(), attachment)) setAttachment(null)
  }
  function onKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event)
  }

  return (
    <form className="composer" onSubmit={submit}>
      <textarea
        rows={Math.min(8, Math.max(1, text.split('\n').length, Math.ceil(text.length / 85)))}
        placeholder={placeholder} aria-label={placeholder} maxLength={8000}
        value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKeyDown}
      />
      <div className="composer-row">
        <ScreenshotPicker value={attachment} onChange={setAttachment} className="text-btn" icon={Plus} label="Add screenshot" />
        {children}
        <button className="send" aria-label="Send" disabled={busy || !text.trim()}><ArrowUp size={18} /></button>
      </div>
    </form>
  )
}
