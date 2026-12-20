'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { createClient } from '@/lib/supabase'
import { isAdminEmail } from '@/lib/admin'
import { ArrowLeft, Loader2, Moon, Pencil, Search, ShieldCheck, Sun, Trash2, X } from 'lucide-react'
import { useTheme } from '@/lib/prefs'

type Tx = {
  id: string; user_id: string; amount: number; type: string
  date: string; description: string | null; payment_method: string | null; created_at: string
}
type AdminUser = { id: string; email: string; phone: string | null; created_at: string; last_sign_in_at: string | null; email_confirmed: boolean }

const fmt = (n: number) => '৳' + Math.round(n).toLocaleString('en-IN')

export default function AdminPage() {
  const [state, setState] = useState<'loading' | 'denied' | 'ready'>('loading')
  const [email, setEmail] = useState('')
  const [users, setUsers] = useState<AdminUser[]>([])
  const [txs, setTxs] = useState<Tx[]>([])
  const [aiCount, setAiCount] = useState(0)
  const [query, setQuery] = useState('')
  const [userQuery, setUserQuery] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [edit, setEdit] = useState<Tx | null>(null)
  const [isDark, toggleTheme] = useTheme()
  const [confirmTx, setConfirmTx] = useState<Tx | null>(null)
  const [confirmUser, setConfirmUser] = useState<AdminUser | null>(null)
  const [confirmStep, setConfirmStep] = useState(1)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const supabase = createClient()
    const [{ data: u }, { data: t }, { count }] = await Promise.all([
      supabase.rpc('admin_list_users'),
      supabase.from('transactions').select('*').order('created_at', { ascending: false }).limit(1000),
      supabase.from('ai_usage').select('id', { count: 'exact', head: true }),
    ])
    setUsers((u as AdminUser[]) ?? [])
    setTxs((t as Tx[]) ?? [])
    setAiCount(count ?? 0)
  }, [])

  useEffect(() => {
    try {
      const t = localStorage.getItem('ah-theme')
      if (t === 'dark' || (!t && matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark')
      } else if (t === 'light') document.documentElement.classList.remove('dark')
    } catch {}
    ;(async () => {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { window.location.replace('/auth'); return }
      setEmail(user.email ?? '')
      if (!isAdminEmail(user.email)) { setState('denied'); return }
      await load()
      setState('ready')
    })()
  }, [load])

  const userEmail = useCallback(
    (id: string) => users.find((u) => u.id === id)?.email ?? id.slice(0, 8) + '…',
    [users],
  )
  const txCount = useCallback((id: string) => txs.filter((t) => t.user_id === id).length, [txs])
  const userBalance = useCallback((id: string) => txs.filter((t) => t.user_id === id)
    .reduce((s, t) => s + (t.type === 'income' ? Number(t.amount) : -Number(t.amount)), 0), [txs])
  const shownUsers = useMemo(() => {
    const q = userQuery.trim().toLowerCase()
    const digits = q.replace(/\D/g, '')
    return q ? users.filter((u) => u.email.toLowerCase().includes(q) || (digits.length >= 3 && (u.phone ?? '').replace(/\D/g, '').includes(digits.replace(/^880/, '')))) : users
  }, [users, userQuery])

  const deleteUser = async (u: AdminUser) => {
    setBusy(true)
    const supabase = createClient()
    const { data, error } = await supabase.rpc('admin_delete_user', { target_id: u.id })
    setBusy(false); setConfirmUser(null); setConfirmStep(1)
    if (error || !data) { setMsg('Delete failed: ' + (error?.message ?? 'not allowed')); return }
    setMsg(`Account deleted: ${u.email}`)
    await load()
  }

  const sendReset = async (u: AdminUser) => {
    const supabase = createClient()
    const { error } = await supabase.auth.resetPasswordForEmail(u.email, {
      redirectTo: `${window.location.origin}/auth/update-password`,
    })
    setMsg(error ? 'Reset email failed: ' + error.message : `Password reset link sent to ${u.email}`)
  }

  const exportCsv = () => {
    const rows = [['user_email', 'date', 'type', 'description', 'payment_method', 'amount'],
      ...txs.map((t) => [userEmail(t.user_id), t.date, t.type, t.description ?? '', t.payment_method ?? '', String(t.amount)])]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'amar-hisab-all-transactions.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return txs
    return txs.filter((t) =>
      [userEmail(t.user_id), t.description ?? '', t.type, t.payment_method ?? '', t.date, String(t.amount)]
        .join(' ').toLowerCase().includes(q))
  }, [txs, query, userEmail])
  const income = txs.filter((t) => t.type === 'income').reduce((a, c) => a + Number(c.amount), 0)
  const expense = txs.filter((t) => t.type === 'expense').reduce((a, c) => a + Number(c.amount), 0)

  const saveEdit = async () => {
    if (!edit || saving) return
    setSaving(true); setMsg(null)
    const supabase = createClient()
    const { error } = await supabase.from('transactions').update({
      amount: Number(edit.amount), type: edit.type, date: edit.date,
      description: edit.description, payment_method: edit.payment_method,
    }).eq('id', edit.id)
    setSaving(false)
    if (error) { setMsg('Save hoyni: ' + error.message); return }
    setEdit(null); setMsg('Saved ✓'); await load()
  }
  const remove = async (t: Tx) => {
    setBusy(true)
    const supabase = createClient()
    const { error } = await supabase.from('transactions').delete().eq('id', t.id)
    setBusy(false); setConfirmTx(null)
    if (error) { setMsg('Delete hoyni: ' + error.message); return }
    setMsg('Deleted ✓'); await load()
  }

  if (state === 'loading') return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-surface">
      <Image src="/logo.png" alt="Amar Hisab logo" width={56} height={56} className="h-14 w-14 rounded-2xl animate-pulse" priority />
      <Loader2 className="w-5 h-5 animate-spin text-brand" />
    </div>
  )
  if (state === 'denied') return (
    <div className="min-h-screen flex items-center justify-center bg-surface p-5">
      <div className="max-w-md text-center bg-card border border-line rounded-3xl p-8">
        <Image src="/logo.png" alt="Amar Hisab logo" width={56} height={56} className="h-14 w-14 rounded-2xl mx-auto mb-4" priority />
        <h1 className="font-bold text-lg text-ink">Super Admin only</h1>
        <p className="text-sm text-muted mt-2">{email} diye admin panel khula jabe na. Admin email diye login kro.</p>
        <Link href="/" className="inline-flex items-center gap-2 mt-5 text-sm font-semibold text-brand hover:underline"><ArrowLeft className="w-4 h-4" /> Dashboard</Link>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-surface text-ink">
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-line">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Image src="/logo.png" alt="Amar Hisab logo" width={40} height={40} className="h-10 w-10 rounded-2xl" priority />
            <div>
              <span className="block font-bold leading-tight">Amar Hisab — Super Admin</span>
              <span className="flex items-center gap-1 text-[11px] text-brand font-medium"><ShieldCheck className="w-3 h-3" /> {email}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={toggleTheme} aria-label="Theme" className="p-2.5 rounded-full border border-line bg-card hover:border-brand transition">
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-muted" />}
            </button>
            <Link href="/" className="flex items-center gap-2 text-sm font-semibold text-brand hover:underline"><ArrowLeft className="w-4 h-4" /> Dashboard</Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {msg && <div role="alert" className="p-3 rounded-xl text-sm border bg-brand-soft border-brand/30 text-brand">{msg}</div>}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            ['Users', String(users.length)], ['Transactions', String(txs.length)],
            ['Total income', fmt(income)], ['Total expense', fmt(expense)], ['AI usage', String(aiCount)],
          ].map(([label, value]) => (
            <div key={label} className="bg-card border border-line rounded-2xl p-4">
              <p className="text-xs text-muted font-semibold">{label}</p>
              <p className="text-xl font-bold mt-1">{value}</p>
            </div>
          ))}
        </section>

        <section className="bg-card border border-line rounded-3xl p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <h2 className="font-bold">Users ({shownUsers.length})</h2>
            <div className="flex gap-2">
              <input value={userQuery} onChange={(e) => setUserQuery(e.target.value)} placeholder="Search email / mobile…"
                className="bg-card-2 border border-line rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-brand" />
              <button onClick={exportCsv} className="px-4 py-2.5 rounded-xl bg-card-2 border border-line text-sm font-semibold">Export CSV</button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="text-left text-muted text-xs border-b border-line">
                <th className="py-2 pr-3">Email</th><th className="py-2 pr-3">Mobile</th><th className="py-2 pr-3">Joined</th><th className="py-2 pr-3">Last login</th><th className="py-2 pr-3">Verified</th><th className="py-2 pr-3">Tx</th><th className="py-2 pr-3">Balance</th><th className="py-2">Action</th>
              </tr></thead>
              <tbody>{shownUsers.map((u) => (
                <tr key={u.id} className="border-b border-line/60">
                  <td className="py-2 pr-3 font-medium">{u.email}</td>
                  <td className="py-2 pr-3 text-muted">{u.phone ? u.phone.replace(/^\+88/, '') : '—'}</td>
                  <td className="py-2 pr-3 text-muted">{u.created_at?.slice(0, 10)}</td>
                  <td className="py-2 pr-3 text-muted whitespace-nowrap">{u.last_sign_in_at ? u.last_sign_in_at.slice(0, 16).replace('T', ' ') : '—'}</td>
                  <td className="py-2 pr-3">{u.email_confirmed ? '✓' : '—'}</td>
                  <td className="py-2 pr-3 text-muted">{txCount(u.id)}</td>
                  <td className="py-2 pr-3 font-semibold">{fmt(userBalance(u.id))}</td>
                  <td className="py-2 whitespace-nowrap">
                    <button onClick={() => setQuery(u.email)} className="text-brand font-semibold mr-3">View tx</button>
                    <button onClick={() => sendReset(u)} className="text-muted font-semibold mr-3">Reset pw</button>
                    {u.email.toLowerCase() !== email.toLowerCase() && (
                      <button onClick={() => { setConfirmUser(u); setConfirmStep(1) }} className="text-danger font-semibold">Delete</button>
                    )}
                  </td>
                </tr>))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-card border border-line rounded-3xl p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
            <h2 className="font-bold">All transactions ({filtered.length})</h2>
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search email, note, amount…"
                className="w-full sm:w-72 bg-card-2 border border-line rounded-xl pl-9 pr-4 py-2.5 text-sm focus:outline-none focus:border-brand" />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead><tr className="text-left text-muted text-xs border-b border-line">
                <th className="py-2 pr-3">User</th><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Description</th><th className="py-2 pr-3">Method</th><th className="py-2 pr-3">Amount</th><th className="py-2">Action</th>
              </tr></thead>
              <tbody>{filtered.map((t) => (
                <tr key={t.id} className="border-b border-line/60">
                  <td className="py-2 pr-3 text-muted">{userEmail(t.user_id)}</td>
                  <td className="py-2 pr-3">{t.date}</td>
                  <td className={`py-2 pr-3 font-semibold ${t.type === 'income' ? 'text-emerald-600' : 'text-rose-600'}`}>{t.type}</td>
                  <td className="py-2 pr-3">{t.description ?? '—'}</td>
                  <td className="py-2 pr-3 text-muted">{t.payment_method ?? '—'}</td>
                  <td className="py-2 pr-3 font-semibold">{fmt(Number(t.amount))}</td>
                  <td className="py-2">
                    <div className="flex gap-1">
                      <button onClick={() => setEdit({ ...t })} aria-label="Edit" className="p-2 rounded-lg hover:bg-card-2 text-muted hover:text-brand"><Pencil className="w-4 h-4" /></button>
                      <button onClick={() => setConfirmTx(t)} aria-label="Delete" className="p-2 rounded-lg hover:bg-danger-soft text-muted hover:text-danger"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>))}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {confirmTx && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-xs bg-card border border-line rounded-3xl p-6 text-center space-y-2">
            <div className="h-12 w-12 rounded-full bg-danger-soft text-danger flex items-center justify-center mx-auto"><Trash2 className="w-6 h-6" /></div>
            <h3 className="font-bold">Delete this transaction?</h3>
            <p className="text-sm text-muted">{fmt(Number(confirmTx.amount))} · {confirmTx.description ?? confirmTx.type} · {userEmail(confirmTx.user_id)}</p>
            <div className="flex gap-2 pt-3">
              <button onClick={() => setConfirmTx(null)} className="flex-1 py-2.5 rounded-xl border border-line text-sm font-semibold text-muted">Cancel</button>
              <button onClick={() => remove(confirmTx)} disabled={busy} className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? 'Deleting…' : 'Delete'}</button>
            </div>
          </div>
        </div>
      )}
      {confirmUser && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-xs bg-card border border-line rounded-3xl p-6 text-center space-y-2">
            <div className="h-12 w-12 rounded-full bg-danger-soft text-danger flex items-center justify-center mx-auto"><Trash2 className="w-6 h-6" /></div>
            <h3 className="font-bold">{confirmStep === 1 ? 'Delete this account?' : 'Really sure?'}</h3>
            <p className="text-sm text-muted">{confirmUser.email} — all their transactions will also be deleted. This cannot be undone.</p>
            <div className="flex gap-2 pt-3">
              <button onClick={() => { setConfirmUser(null); setConfirmStep(1) }} className="flex-1 py-2.5 rounded-xl border border-line text-sm font-semibold text-muted">Cancel</button>
              {confirmStep === 1
                ? <button onClick={() => setConfirmStep(2)} className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold">Continue</button>
                : <button onClick={() => deleteUser(confirmUser)} disabled={busy} className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold disabled:opacity-50">{busy ? 'Deleting…' : 'Delete forever'}</button>}
            </div>
          </div>
        </div>
      )}
      {edit && (
        <div className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-card rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Edit transaction</h3>
              <button onClick={() => setEdit(null)} aria-label="Close" className="p-2 rounded-full hover:bg-card-2"><X className="w-4 h-4" /></button>
            </div>
            <label className="block text-xs font-semibold text-muted">Amount (৳)
              <input type="number" min="1" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: Number(e.target.value) })}
                className="mt-1 w-full bg-card-2 border border-line rounded-xl px-4 py-3 text-sm text-ink" /></label>
            <label className="block text-xs font-semibold text-muted">Type
              <select value={edit.type} onChange={(e) => setEdit({ ...edit, type: e.target.value })}
                className="mt-1 w-full bg-card-2 border border-line rounded-xl px-4 py-3 text-sm text-ink">
                <option value="expense">expense</option><option value="income">income</option>
              </select></label>
            <label className="block text-xs font-semibold text-muted">Date
              <input type="date" value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })}
                className="mt-1 w-full bg-card-2 border border-line rounded-xl px-4 py-3 text-sm text-ink" /></label>
            <label className="block text-xs font-semibold text-muted">Description
              <input value={edit.description ?? ''} maxLength={200} onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                className="mt-1 w-full bg-card-2 border border-line rounded-xl px-4 py-3 text-sm text-ink" /></label>
            <label className="block text-xs font-semibold text-muted">Payment method
              <select value={edit.payment_method ?? 'Cash'} onChange={(e) => setEdit({ ...edit, payment_method: e.target.value })}
                className="mt-1 w-full bg-card-2 border border-line rounded-xl px-4 py-3 text-sm text-ink">
                {['bKash', 'Cash', 'Nagad', 'Rocket', 'Bank', 'Card'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select></label>
            <button onClick={saveEdit} disabled={saving}
              className="w-full bg-brand text-white font-semibold py-3 rounded-xl disabled:opacity-50 flex items-center justify-center gap-2">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />} Save
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
