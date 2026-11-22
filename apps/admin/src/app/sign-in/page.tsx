'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { db } from '../../lib/db'
import { useSession } from '../../lib/session'
import { Icon } from '../../components/Icon'
import { toE164 } from '../../lib/phone'

type Mode = 'phone' | 'email'
type Step = 'phone' | 'code' | 'activate'

export default function SignIn() {
  const { session, loading } = useSession()
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('phone')
  const [step, setStep] = useState<Step>('phone')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!loading && session) router.replace('/')
  }, [loading, session, router])

  const botUsername = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME

  /** The code goes to Telegram, so the number has to have been linked to the bot first. */
  const sendCode = async (event?: React.FormEvent) => {
    event?.preventDefault()
    setBusy(true)
    setError(null)

    const full = toE164(phone)
    const { data: linked, error: linkError } = await db.rpc('is_telegram_linked', { p_phone: full })
    if (linkError) {
      setBusy(false)
      setError(linkError.message)
      return
    }
    if (!linked) {
      setBusy(false)
      setStep('activate')
      return
    }

    const { error: otpError } = await db.auth.signInWithOtp({ phone: full })
    setBusy(false)
    if (otpError) {
      setError(otpError.message)
      return
    }
    setStep('code')
  }

  const verify = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error: verifyError } = await db.auth.verifyOtp({
      phone: toE164(phone),
      token: code.trim(),
      type: 'sms',
    })
    setBusy(false)
    // Wrong, expired and already-used all come back as the same refusal, so say all three.
    if (verifyError) setError('That code didn’t work. It may be wrong, expired or already used — ask for a new one.')
  }

  const submitEmail = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const { error: signInError } = await db.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (signInError) {
      setError(
        signInError.message.toLowerCase().includes('invalid login')
          ? 'No account matches that email and password.'
          : signInError.message,
      )
    }
  }

  const alert = error && (
    <p className="signin-error" role="alert">
      <span style={{ display: 'flex', flex: 'none', marginTop: 1 }}>
        <Icon name="alert" size={14} strokeWidth={1.8} />
      </span>
      {error}
    </p>
  )

  return (
    // Centred on the viewport: this page has no navigation, so there is no content
    // column for it to sit inside.
    <div className="signin">
      <div className="signin-inner">
        <div className="signin-brand">
          <div className="mark">
            {/* eslint-disable-next-line @next/next/no-img-element -- the favicon itself, at its own public route */}
            <img src="/icon.png" alt="" />
          </div>
          <h1>Elfegn Admin</h1>
          <p>Studies, schedule and people for the ministry.</p>
        </div>

        {mode === 'phone' && step === 'phone' && (
          <form className="signin-card" onSubmit={sendCode}>
            <label>
              Your phone number
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                placeholder="0911 234 567"
                required
              />
            </label>
            <p className="muted" style={{ margin: 0, fontSize: '.8rem' }}>
              The same number you use in the app. We send a sign-in code to your Telegram.
            </p>
            {alert}
            <button className="primary" type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Send me a code'}
            </button>
          </form>
        )}

        {mode === 'phone' && step === 'activate' && (
          <div className="signin-card">
            <strong>Open Telegram first</strong>
            <p className="muted" style={{ margin: 0 }}>
              We can only send your code once this number is connected to our Telegram bot. Open
              the bot, tap <strong>Start</strong>, and share your contact. Then come back here.
            </p>
            {botUsername && (
              <a className="button" href={`https://t.me/${botUsername}?start=verify`} target="_blank" rel="noreferrer">
                Open the bot
              </a>
            )}
            {alert}
            <button className="primary" disabled={busy} onClick={() => void sendCode()}>
              {busy ? 'Checking…' : 'I’ve done that — send my code'}
            </button>
            <button type="button" onClick={() => setStep('phone')}>
              Use a different number
            </button>
          </div>
        )}

        {mode === 'phone' && step === 'code' && (
          <form className="signin-card" onSubmit={verify}>
            <p style={{ margin: 0 }}>
              We sent a code to your Telegram for <strong>{toE164(phone)}</strong>.
            </p>
            <label>
              Code
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="123456"
                required
              />
            </label>
            {alert}
            <button className="primary" type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            <button type="button" disabled={busy} onClick={() => void sendCode()}>
              Send a new code
            </button>
            <button type="button" onClick={() => { setStep('phone'); setCode(''); setError(null) }}>
              Use a different number
            </button>
          </form>
        )}

        {mode === 'email' && (
          <form className="signin-card" onSubmit={submitEmail}>
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
                placeholder="you@ministry.org"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
            </label>
            {alert}
            <button className="primary" type="submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        )}

        <p className="signin-foot">
          <button
            type="button"
            style={{ border: 'none', background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}
            onClick={() => {
              setMode(mode === 'phone' ? 'email' : 'phone')
              setStep('phone')
              setError(null)
            }}
          >
            {mode === 'phone' ? 'Sign in with email instead' : 'Sign in with my phone instead'}
          </button>
          <br />
          Only leaders can sign in. Ask an owner to make you a leader.
        </p>
      </div>
    </div>
  )
}
