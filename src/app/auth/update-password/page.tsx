'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { checkPassword, friendlyAuthError } from '@/lib/security'
import PasswordField from '@/components/PasswordField'
import PasswordStrength from '@/components/PasswordStrength'
import { KeyRound, Loader2 } from 'lucide-react'

export default function UpdatePasswordPage() {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [isError, setIsError] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    // The reset link signs the user in temporarily (PKCE code in the URL).
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) setReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') setReady(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    setIsError(false)
    if (!checkPassword(password).ok) { setIsError(true); setMessage('পাসওয়ার্ড যথেষ্ট শক্তিশালী নয়।'); return }
    if (password !== confirm) { setIsError(true); setMessage('দুইটি পাসওয়ার্ড মিলছে না।'); return }
    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password })
    setLoading(false)
    if (error) { setIsError(true); setMessage(friendlyAuthError(error.message)); return }
    // Sign out every other device for safety
    await supabase.auth.signOut({ scope: 'others' })
    setMessage('পাসওয়ার্ড পরিবর্তন হয়েছে! ড্যাশবোর্ডে নিয়ে যাওয়া হচ্ছে…')
    setTimeout(() => window.location.replace('/'), 1500)
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-5 bg-surface">
      <div className="w-full max-w-md bg-card border border-line rounded-3xl p-8 shadow-xl shadow-black/5 animate-fade-up">
        <div className="h-12 w-12 rounded-2xl bg-brand-soft text-brand flex items-center justify-center mb-4">
          <KeyRound className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-ink">নতুন পাসওয়ার্ড দিন</h1>
        <p className="text-sm text-muted mt-1 mb-6">Set a new, strong password for your account.</p>

        {message && (
          <div role="alert" className={`p-3 rounded-xl mb-5 text-sm border ${isError ? 'bg-danger-soft border-danger/30 text-danger' : 'bg-brand-soft border-brand/30 text-brand'}`}>
            {message}
          </div>
        )}

        {!ready ? (
          <p className="text-sm text-muted">লিংকটি যাচাই করা হচ্ছে… লিংকের মেয়াদ শেষ হলে <a href="/auth" className="text-brand font-semibold">আবার রিসেট করুন</a>।</p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <PasswordField id="np" label="নতুন পাসওয়ার্ড" value={password} onChange={setPassword} autoComplete="new-password" />
            <PasswordStrength password={password} />
            <PasswordField id="npc" label="আবার লিখুন" value={confirm} onChange={setConfirm} autoComplete="new-password" />
            <button type="submit" disabled={loading} className="w-full bg-brand hover:brightness-110 disabled:opacity-50 text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />} পাসওয়ার্ড সেভ করুন
            </button>
          </form>
        )}
      </div>
    </main>
  )
}
