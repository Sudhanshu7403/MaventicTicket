import { useId, useRef, useState } from 'react'
import { ChevronDown, Paperclip, X } from 'lucide-react'
import { uploadScreenshot } from '../api.js'
import { statusOf } from '../format.js'
import { useApp } from '../context.js'

export function StatusBadge({ ticket }) {
  const { label, tone } = statusOf(ticket, useApp().consultant)
  return <span className={`badge ${tone}`}>{label}</span>
}

export function Alert({ children }) {
  return children ? <div className="alert" role="alert">{children}</div> : null
}

export function Field({ label, error, children }) {
  const id = useId()
  return (
    <div className={`field ${error ? 'invalid' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': error ? `${id}-error` : undefined })}
      {error && <p className="field-error" id={`${id}-error`}>{error}</p>}
    </div>
  )
}

export function Select({ children, empty, ...props }) {
  return (
    <div className="select">
      <select {...props} className={empty ? 'placeholder' : ''}>{children}</select>
      <ChevronDown size={16} aria-hidden />
    </div>
  )
}

export function Segmented({ label, options, value, onChange }) {
  const name = useId()
  return (
    <fieldset className="field">
      <legend>{label}</legend>
      <div className="segmented">
        {Object.entries(options).map(([key, text]) => (
          <label key={key}>
            <input type="radio" name={name} checked={value === key} onChange={() => onChange(key)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** Uploads straight away and hands back the file's id. `children` draws the button. */
export function ScreenshotPicker({ value, onChange, className, icon: Icon = Paperclip, label }) {
  const input = useRef(null)
  const [state, setState] = useState({ busy: false, error: '' })

  async function pick(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setState({ busy: true, error: '' })
    try {
      onChange(await uploadScreenshot(file))
      setState({ busy: false, error: '' })
    } catch (error) {
      setState({ busy: false, error: error.message })
    }
  }

  return (
    <div className="picker">
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
      {value ? (
        <span className="picked">
          <img src={`/api/files/${value}`} alt="Your screenshot" />
          <button type="button" className="icon-btn" aria-label="Remove screenshot" onClick={() => onChange(null)}>
            <X size={16} />
          </button>
        </span>
      ) : (
        <button type="button" className={className} disabled={state.busy} onClick={() => input.current.click()}>
          <Icon size={16} aria-hidden /> {state.busy ? 'Uploading…' : label}
        </button>
      )}
      {state.error && <p className="field-error" role="alert">{state.error}</p>}
    </div>
  )
}

export function Screenshot({ id }) {
  if (!id) return null
  return (
    <a className="screenshot" href={`/api/files/${id}`} target="_blank" rel="noreferrer">
      <img src={`/api/files/${id}`} alt="Screenshot, opens full size" />
    </a>
  )
}
