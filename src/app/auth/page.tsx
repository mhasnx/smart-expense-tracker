'use client'

import { useEffect, useState } from 'react'
import Image from 'next/image'
import { createClient } from '@/lib/supabase'
import { useLang, useStorage, writeStorage } from '@/lib/prefs'
import { checkPassword, friendlyAuthError } from '@/lib/security'
import PasswordField from '@/components/PasswordField'
import PasswordStrength from '@/components/PasswordStrength'
import { ArrowRight, ShieldCheck, Mail, Languages, Sparkles, PieChart, Smartphone, Loader2, Phone } from 'lucide-react'

type Mode = 'login' | 'signup' | 'forgot'

const MAX_ATTEMPTS = 5
const LOCK_MS = 60_000
const LOCK_KEY = 'ah-login-lock'

const T = {
  bn: {
    title: 'আমার হিসাব',
    tagline: 'আয়-ব্যয়ের সহজ ও নিরাপদ হিসাব',
    login: 'লগইন', signup: 'অ্যাকাউন্ট খুলুন',
    email: 'ইমেইল', password: 'পাসওয়ার্ড', confirm: 'পাসওয়ার্ড আবার লিখুন',
    signIn: 'লগইন করুন', create: 'ফ্রি অ্যাকাউন্ট খুলুন', sendLink: 'রিসেট লিংক পাঠান',
    forgot: 'পাসওয়ার্ড ভুলে গেছেন?', back: '← লগইনে ফিরে যান',
    forgotTitle: 'পাসওয়ার্ড রিসেট', forgotSub: 'আপনার ইমেইলে একটি রিসেট লিংক পাঠানো হবে।',
    mismatch: 'দুইটি পাসওয়ার্ড মিলছে না।', weak: 'পাসওয়ার্ড যথেষ্ট শক্তিশালী নয়।',
    created: 'অ্যাকাউন্ট তৈরি হয়েছে! এখন লগইন করুন।',
    resetSent: 'ইমেইলটি নিবন্ধিত থাকলে একটি রিসেট লিংক পাঠানো হয়েছে।',
    locked: (s: number) => `অনেকবার ভুল চেষ্টা। ${s} সেকেন্ড পর আবার চেষ্টা করুন।`,
    secure: 'ব্যাংক-গ্রেড এনক্রিপশন • শুধু আপনিই আপনার ডেটা দেখতে পারবেন',
    f1: 'এক ট্যাপে খরচ লিখুন', f2: 'চার্টে মাসিক বিশ্লেষণ', f3: 'AI সঞ্চয় পরামর্শ',
    google: 'Google দিয়ে চালিয়ে যান', or: 'অথবা', googleSoon: 'Google লগইন শীঘ্রই আসছে',
    phone: 'মোবাইল নম্বর', phoneBad: 'সঠিক মোবাইল নম্বর দিন (যেমন: 01XXXXXXXXX)।',
  },
  en: {
    title: 'Amar Hisab',
    tagline: 'Simple, secure money tracking',
    login: 'Login', signup: 'Sign up',
    email: 'Email', password: 'Password', confirm: 'Confirm password',
    signIn: 'Sign in', create: 'Create free account', sendLink: 'Send reset link',
    forgot: 'Forgot password?', back: '← Back to login',
    forgotTitle: 'Reset password', forgotSub: "We'll email you a reset link.",
    mismatch: 'Passwords do not match.', weak: 'Password is not strong enough.',
    created: 'Account created! Now log in.',
    resetSent: 'If that email is registered, a reset link has been sent.',
    locked: (s: number) => `Too many failed attempts. Try again in ${s}s.`,
    secure: 'Encrypted • Only you can see your data',
    f1: 'Log expenses in one tap', f2: 'Monthly charts', f3: 'AI saving tips',
    google: 'Continue with Google', or: 'or', googleSoon: 'Google sign-in coming soon',
    phone: 'Mobile number', phoneBad: 'Enter a valid mobile number (e.g. 01XXXXXXXXX).',
  },
}

export default function AuthPage() {
  const [mode, setMode] = useState<Mode>('login')
  const [lang, toggleLang] = useLang()
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [isError, setIsError] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const logoutReason = useStorage('ah-logout-reason', 'session')
  const lockRaw = useStorage(LOCK_KEY)
  const t = T[lang]

  const lockedUntil = (() => {
    try {
      return Number(JSON.parse(lockRaw || '{}').until) || 0
    } catch {
      return 0
    }
  })()

  useEffect(() => {
    if (lockedUntil <= Date.now()) return
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [lockedUntil])

  const secondsLeft = Math.max(0, Math.ceil((lockedUntil - now) / 1000))
  const isLocked = secondsLeft > 0
  const shownMessage = message ?? logoutReason

  const switchMode = (m: Mode) => {
    setMode(m)
    setMessage(null)
    setPassword('')
    setConfirm('')
    if (logoutReason) writeStorage('session', 'ah-logout-reason', null)
  }

  const recordFailure = () => {
    let fails = 0
    try {
      fails = (Number(JSON.parse(lockRaw || '{}').fails) || 0) + 1
    } catch {}
    if (fails >= MAX_ATTEMPTS) {
      setNow(Date.now())
      writeStorage('local', LOCK_KEY, JSON.stringify({ fails: 0, until: Date.now() + LOCK_MS }))
    } else {
      writeStorage('local', LOCK_KEY, JSON.stringify({ fails, until: 0 }))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading || isLocked) return
    setMessage(null)
    setIsError(false)

    const cleanEmail = email.trim().toLowerCase()

    const cleanPhone = phone.replace(/[\s-]/g, '').replace(/^\+880/, '0').replace(/^880/, '0')
    if (mode === 'signup') {
      if (!/^01[3-9]\d{8}$/.test(cleanPhone)) {
        setIsError(true); setMessage(t.phoneBad); return
      }
      if (!checkPassword(password).ok) {
        setIsError(true); setMessage(t.weak); return
      }
      if (password !== confirm) {
        setIsError(true); setMessage(t.mismatch); return
      }
    }

    setLoading(true)
    const supabase = createClient()
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password })
        if (error) {
          recordFailure()
          throw error
        }
        writeStorage('local', LOCK_KEY, null)
        writeStorage('session', 'ah-logout-reason', null)
        // Full reload so the server proxy sees the new session cookie
        window.location.replace('/')
        return
      }

      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: { emailRedirectTo: `${window.location.origin}/`, data: { phone: '+88' + cleanPhone } },
        })
        if (error) throw error
        // Same message whether or not the email already exists (no account enumeration)
        switchMode('login')
        setMessage(t.created)
        return
      }

      // forgot
      await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/auth/update-password`,
      })
      setMessage(t.resetSent)
    } catch (err: unknown) {
      setIsError(true)
      setMessage(friendlyAuthError(err instanceof Error ? err.message : '', lang))
    } finally {
      setLoading(false)
    }
  }

  // Google provider must be enabled in Supabase first; until then the button
  // stays disabled so users are never stranded on a raw provider error page.
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED === 'true'
  const handleGoogle = async () => {
    if (!googleEnabled || loading || googleLoading || isLocked) return
    setMessage(null)
    setIsError(false)
    setGoogleLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
    if (error) {
      setIsError(true)
      setMessage(friendlyAuthError(error.message, lang))
      setGoogleLoading(false)
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-surface">
      {/* Left: brand panel (desktop) */}
      <aside className="hidden lg:flex relative overflow-hidden bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-950 text-white p-12 flex-col justify-between">
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-emerald-300/20 rounded-full blur-3xl" />
        <div className="relative flex items-center gap-3">
          <Image src="/logo.png" alt="Amar Hisab logo" width={44} height={44} className="h-11 w-11 rounded-2xl" priority />
          <span className="text-xl font-bold">{t.title}</span>
        </div>
        <div className="relative space-y-6">
          <h2 className="text-4xl font-bold leading-tight">{t.tagline}</h2>
          <ul className="space-y-4 text-emerald-50">
            <li className="flex items-center gap-3"><Smartphone className="w-5 h-5" />{t.f1}</li>
            <li className="flex items-center gap-3"><PieChart className="w-5 h-5" />{t.f2}</li>
            <li className="flex items-center gap-3"><Sparkles className="w-5 h-5" />{t.f3}</li>
          </ul>
        </div>
        <p className="relative text-xs text-emerald-100/80 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4" /> {t.secure}
        </p>
      </aside>

      {/* Right: form */}
      <main className="flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md animate-fade-up">
          <div className="flex justify-end mb-6">
            <button
              type="button"
              onClick={toggleLang}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-line bg-card text-xs font-semibold text-ink hover:border-brand transition"
            >
              <Languages className="w-4 h-4 text-brand" /> {lang === 'bn' ? 'English' : 'বাংলা'}
            </button>
          </div>

          <div className="lg:hidden flex flex-col items-center mb-8 text-center">
            <Image src="/logo.png" alt="Amar Hisab logo" width={56} height={56} className="h-14 w-14 rounded-2xl shadow-lg shadow-emerald-500/30 mb-3" priority />
            <h1 className="text-2xl font-bold text-ink">{t.title}</h1>
            <p className="text-sm text-muted mt-1">{t.tagline}</p>
          </div>

          <div className="bg-card border border-line rounded-3xl p-6 sm:p-8 shadow-xl shadow-black/5">
            {mode === 'forgot' ? (
              <div className="mb-6">
                <h2 className="text-lg font-bold text-ink">{t.forgotTitle}</h2>
                <p className="text-sm text-muted mt-1">{t.forgotSub}</p>
              </div>
            ) : (
              <div role="tablist" className="grid grid-cols-2 bg-card-2 p-1 rounded-xl mb-6 text-sm font-semibold">
                {(['login', 'signup'] as const).map((m) => (
                  <button
                    key={m}
                    role="tab"
                    aria-selected={mode === m}
                    type="button"
                    onClick={() => switchMode(m)}
                    className={`py-2.5 rounded-lg transition ${mode === m ? 'bg-card text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
                  >
                    {m === 'login' ? t.login : t.signup}
                  </button>
                ))}
              </div>
            )}

            {(shownMessage || isLocked) && (
              <div
                role="alert"
                className={`p-3 rounded-xl mb-5 text-sm border ${
                  isError || isLocked
                    ? 'bg-danger-soft border-danger/30 text-danger'
                    : 'bg-brand-soft border-brand/30 text-brand'
                }`}
              >
                {isLocked ? t.locked(secondsLeft) : shownMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate={false}>
              <div>
                <label htmlFor="email" className="block text-xs font-semibold text-muted mb-1.5">{t.email}</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="email"
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                    inputMode="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full bg-card-2 border border-line rounded-xl pl-9 pr-4 py-3 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 transition"
                  />
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label htmlFor="phone" className="block text-xs font-semibold text-muted mb-1.5">{t.phone}</label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="phone"
                      type="tel"
                      required
                      maxLength={14}
                      autoComplete="tel"
                      inputMode="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full bg-card-2 border border-line rounded-xl pl-9 pr-4 py-3 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 transition"
                    />
                  </div>
                </div>
              )}

              {mode !== 'forgot' && (
                <PasswordField
                  id="password"
                  label={t.password}
                  value={password}
                  onChange={setPassword}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
              )}

              {mode === 'signup' && (
                <>
                  <PasswordStrength password={password} />
                  <PasswordField id="confirm" label={t.confirm} value={confirm} onChange={setConfirm} autoComplete="new-password" />
                </>
              )}

              {mode === 'login' && (
                <div className="flex justify-end">
                  <button type="button" onClick={() => switchMode('forgot')} className="text-xs font-semibold text-brand hover:underline">
                    {t.forgot}
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || isLocked}
                className="w-full bg-brand hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                {mode === 'login' ? t.signIn : mode === 'signup' ? t.create : t.sendLink}
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>

              {mode !== 'forgot' && (
              <>
                <div className="flex items-center gap-3">
                  <span className="h-px flex-1 bg-line" />
                  <span className="text-xs text-muted">{t.or}</span>
                  <span className="h-px flex-1 bg-line" />
                </div>
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={!googleEnabled || loading || googleLoading || isLocked}
                  className="w-full bg-card hover:bg-card-2 text-ink border border-line rounded-xl py-3 font-semibold flex items-center justify-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {googleLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.1A11.99 11.99 0 0 0 12 24z" />
                      <path fill="#FBBC05" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.61H1.29a12 12 0 0 0 0 10.78l3.98-3.1z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.98 11.98 0 0 0 12 0 11.99 11.99 0 0 0 1.29 6.61l3.98 3.1C6.22 6.86 8.87 4.75 12 4.75z" />
                    </svg>
                  )}
                  {googleEnabled ? t.google : t.googleSoon}
                </button>
              </>
            )}
            {mode === 'forgot' && (
                <button type="button" onClick={() => switchMode('login')} className="w-full text-sm text-muted hover:text-ink">
                  {t.back}
                </button>
              )}
            </form>
          </div>

          <p className="flex items-center justify-center gap-1.5 mt-6 text-xs text-muted text-center lg:hidden">
            <ShieldCheck className="w-3.5 h-3.5 text-brand shrink-0" /> {t.secure}
          </p>
        </div>
      </main>
    </div>
  )
}
