'use client'
import { useState } from 'react'
import { ThankYou } from './ThankYou'

// Messages go to the team's shared inbox (HubYardz).
const SEND_TO = 'https://hubyardz.com/api/in/form/fr_pk_okU4R-7Pd9CGAYNLH5NMDF-L'

export function ContactForm() {
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const [sent, setSent] = useState({ name: '', email: '' })
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (state === 'sending') return
    const f = new FormData(e.currentTarget)
    setState('sending')
    try {
      const res = await fetch(SEND_TO, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(f), _page: window.location.href }) })
      if (res.ok) setSent({ name: String(f.get('name') ?? ''), email: String(f.get('email') ?? '') })
      setState(res.ok ? 'done' : 'error')
    } catch { setState('error') }
  }
  if (state === 'done') return <div className="panel line"><ThankYou name={sent.name} email={sent.email} onAgain={() => setState('idle')} /></div>
  return (
    <form className="tool" action={SEND_TO} method="post" onSubmit={submit} style={{ position: 'relative' }}>
      <div className="field"><label htmlFor="c-name">Your name</label><input id="c-name" name="name" type="text" required maxLength={100} autoComplete="name" /></div>
      <div className="field"><label htmlFor="c-email">Email</label><input id="c-email" name="email" type="email" required maxLength={200} autoComplete="email" /></div>
      <div className="field"><label htmlFor="c-msg">Message</label><textarea id="c-msg" name="message" required minLength={5} maxLength={5000} rows={6} /><span className="hint">Please do not include health details.</span></div>
      <input type="text" name="_gotcha" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, opacity: 0 }} />
      {state === 'error' && <p role="alert" className="error">That did not send. Please try again, or email hello@hellohattie.co.uk.</p>}
      <div><button className="btn" type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send message'}</button></div>
    </form>
  )
}
