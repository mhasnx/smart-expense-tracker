'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { isAdminEmail } from '@/lib/admin'

import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { createClient } from '@/lib/supabase'
import { csvCell } from '@/lib/security'
import { useLang, useTheme } from '@/lib/prefs'
import { Transaction } from '@/types/database'
import {
  TRANSLATIONS, CATEGORIES, PAYMENT_METHODS, formatBDT, BN_MONTHS, EN_MONTHS,
} from '@/lib/i18n'
import {
  ArrowUpRight, ArrowDownRight, Plus, Minus, Trash2, Moon, Sun, Sparkles, LogOut,
  CheckCircle2, AlertCircle, Home, X, Languages, Download, ChevronLeft, ChevronRight,
  Search, Wallet, TrendingUp, CalendarDays, ShieldCheck, Loader2, MoreVertical, HandCoins, Pencil, Phone,
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell,
} from 'recharts'

const IDLE_LIMIT_MS = 30 * 60 * 1000 // auto-logout after 30 min of inactivity
const MAX_AMOUNT = 999_999_999
const PAGE_SIZE = 10

const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const catKeyOf = (tx: Transaction) => tx.description?.split(' ')[0] || 'Other'
const noteOf = (tx: Transaction) => {
  const m = tx.description?.match(/\((.*)\)$/)
  return m ? m[1] : ''
}

type Toast = { id: number; text: string; error?: boolean }

export default function Dashboard() {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [user, setUser] = useState<{ id: string; email?: string; phone?: string } | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [phoneModal, setPhoneModal] = useState(false)
  const [phoneInput, setPhoneInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [transactions, setTransactions] = useState<Transaction[]>([])

  const [isDark, toggleTheme] = useTheme()
  const [lang, toggleLang] = useLang()
  const t = TRANSLATIONS[lang]

  const [month, setMonth] = useState(() => {
    const n = new Date()
    return { y: n.getFullYear(), m: n.getMonth() }
  })

  const [txModal, setTxModal] = useState(false)
  const [zakatModal, setZakatModal] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const [modalType, setModalType] = useState<'expense' | 'income'>('expense')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [category, setCategory] = useState('Food')
  const [paymentMethod, setPaymentMethod] = useState('bKash')
  const [txDate, setTxDate] = useState(localDate())
  const [submitting, setSubmitting] = useState(false)

  const [liquidCash, setLiquidCash] = useState('')
  const [debtsDue, setDebtsDue] = useState('')
  const [nisab, setNisab] = useState('90000')

  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all')
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(PAGE_SIZE)

  const [aiInsight, setAiInsight] = useState<string | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const aiRef = useRef<HTMLDivElement>(null)

  const [toasts, setToasts] = useState<Toast[]>([])
  const toast = useCallback((text: string, error = false) => {
    const id = Date.now() + Math.random()
    setToasts((ts) => [...ts, { id, text, error }])
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 3200)
  }, [])

  // ---------- auth + data ----------
  const handleLogout = useCallback(async (reason?: string) => {
    await supabase.auth.signOut()
    if (reason) sessionStorage.setItem('ah-logout-reason', reason)
    window.location.replace('/auth')
  }, [supabase])

  useEffect(() => {
    let active = true
    let cleanupFocus: (() => void) | undefined
    ;(async () => {
      // getUser() validates the session with the server
      const { data: { user: u } } = await supabase.auth.getUser()
      if (!u) {
        window.location.replace('/auth')
        return
      }
      if (!active) return
      setUser({ id: u.id, email: u.email, phone: (u.user_metadata?.phone as string) || '' })
      // Always scope to own rows: the admin RLS policy can read every user's
      // transactions, which must never leak into the admin's own dashboard.
      const loadTx = async () => {
        const { data, error } = await supabase
          .from('transactions')
          .select('id,user_id,amount,type,date,description,payment_method,created_at')
          .eq('user_id', u.id)
          .order('date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(5000)
        if (active && !error && data) setTransactions(data as Transaction[])
      }
      await loadTx()
      if (!active) return
      setLoading(false)
      const onFocus = () => { if (document.visibilityState === 'visible') loadTx() }
      window.addEventListener('focus', onFocus)
      document.addEventListener('visibilitychange', onFocus)
      cleanupFocus = () => {
        window.removeEventListener('focus', onFocus)
        document.removeEventListener('visibilitychange', onFocus)
      }
    })()

    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') window.location.replace('/auth')
    })
    return () => {
      active = false
      cleanupFocus?.()
      sub.subscription.unsubscribe()
    }
  }, [supabase])

  // Idle auto-logout
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const reset = () => {
      clearTimeout(timer)
      timer = setTimeout(() => handleLogout(t.idle), IDLE_LIMIT_MS)
    }
    const events = ['mousemove', 'keydown', 'touchstart', 'scroll', 'click']
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }))
    reset()
    return () => {
      clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, reset))
    }
  }, [handleLogout, t.idle])

  const openAdd = useCallback((type: 'expense' | 'income') => {
    setEditingId(null)
    setModalType(type)
    setCategory(type === 'expense' ? 'Food' : 'Salary')
    setTxDate(localDate())
    setAmount('')
    setNote('')
    setTxModal(true)
  }, [])

  const openEdit = useCallback((tx: Transaction) => {
    setEditingId(tx.id)
    setModalType(tx.type)
    setCategory(CATEGORIES.some((c) => c.key === catKeyOf(tx)) ? catKeyOf(tx) : 'Other')
    setAmount(String(tx.amount))
    setNote(noteOf(tx))
    setPaymentMethod(tx.payment_method || 'Cash')
    setTxDate(tx.date)
    setTxModal(true)
  }, [])

  const savePhone = async () => {
    const clean = phoneInput.replace(/[\s-]/g, '').replace(/^\+880/, '0').replace(/^880/, '0')
    if (!/^01[3-9]\d{8}$/.test(clean)) return toast(t.mobileBad, true)
    const { error } = await supabase.auth.updateUser({ data: { phone: '+88' + clean } })
    if (error) return toast(t.failed, true)
    setUser((u) => (u ? { ...u, phone: '+88' + clean } : u))
    setPhoneModal(false)
    toast(t.mobileSaved)
  }

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTxModal(false); setZakatModal(false); setConfirmDeleteId(null); setMenuOpen(false)
        return
      }
      const tag = (e.target as HTMLElement)?.tagName
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'n') { e.preventDefault(); openAdd('expense') }
      else if (k === 'i') { e.preventDefault(); openAdd('income') }
      else if (k === 'z') { e.preventDefault(); setZakatModal(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openAdd])

  // ---------- mutations ----------
  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || submitting) return
    const numericAmount = Math.round(parseFloat(amount) * 100) / 100
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || numericAmount > MAX_AMOUNT) {
      toast(t.invalidAmount, true)
      return
    }
    const cleanNote = note.replace(/[\u0000-\u001F<>]/g, '').trim().slice(0, 120)
    const safeCategory = CATEGORIES.some((c) => c.key === category) ? category : 'Other'
    const safeMethod = PAYMENT_METHODS.some((p) => p.value === paymentMethod) ? paymentMethod : 'Cash'
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(txDate) ? txDate : localDate()

    const fields = {
      amount: numericAmount,
      type: modalType,
      description: cleanNote ? `${safeCategory} (${cleanNote})` : safeCategory,
      date: safeDate,
      payment_method: safeMethod,
    }
    setSubmitting(true)
    const { data, error } = editingId
      ? await supabase.from('transactions').update(fields).eq('id', editingId).eq('user_id', user.id)
          .select('id,user_id,amount,type,date,description,payment_method,created_at').single()
      : await supabase.from('transactions').insert([{ user_id: user.id, ...fields }])
          .select('id,user_id,amount,type,date,description,payment_method,created_at').single()
    setSubmitting(false)

    if (error || !data) {
      toast(t.failed, true)
      return
    }
    setTransactions((prev) => [data as Transaction, ...prev.filter((x) => x.id !== (data as Transaction).id)]
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)))
    setTxModal(false)
    setEditingId(null)
    toast(editingId ? t.updated : t.saved)
  }

  const confirmDelete = async () => {
    if (!confirmDeleteId) return
    const id = confirmDeleteId
    setConfirmDeleteId(null)
    const { error } = await supabase.from('transactions').delete().eq('id', id)
    if (error) return toast(t.failed, true)
    setTransactions((prev) => prev.filter((x) => x.id !== id))
    toast(t.deleted)
  }

  // ---------- derived data ----------
  const monthKey = `${month.y}-${pad(month.m + 1)}`
  const isCurrentMonth = monthKey === localDate().slice(0, 7)
  const monthLabel = `${(lang === 'bn' ? BN_MONTHS : EN_MONTHS)[month.m]} ${month.y}`
  const shiftMonth = (delta: number) => {
    setMonth(({ y, m }) => {
      const d = new Date(y, m + delta, 1)
      return { y: d.getFullYear(), m: d.getMonth() }
    })
    setVisible(PAGE_SIZE)
    setAiInsight(null)
  }

  const scopedTx = useMemo(() => transactions.filter((x) => x.date?.startsWith(monthKey)), [transactions, monthKey])
  const income = useMemo(() => scopedTx.filter((x) => x.type === 'income').reduce((a, c) => a + Number(c.amount), 0), [scopedTx])
  const expense = useMemo(() => scopedTx.filter((x) => x.type === 'expense').reduce((a, c) => a + Number(c.amount), 0), [scopedTx])
  const balance = income - expense
  const savingsRate = income > 0 ? Math.max(0, Math.round((balance / income) * 100)) : 0
  const todaySpend = useMemo(() => {
    const today = localDate()
    return transactions.filter((x) => x.type === 'expense' && x.date === today).reduce((a, c) => a + Number(c.amount), 0)
  }, [transactions])

  const categoryData = useMemo(() => {
    const map: Record<string, number> = {}
    scopedTx.filter((x) => x.type === 'expense').forEach((x) => {
      const k = catKeyOf(x)
      map[k] = (map[k] || 0) + Number(x.amount)
    })
    return Object.entries(map)
      .map(([key, value]) => {
        const meta = CATEGORIES.find((c) => c.key === key)
        return {
          name: meta ? key : 'Other',
          label: lang === 'bn' ? meta?.labelBn ?? key : meta?.labelEn ?? key,
          icon: meta?.icon ?? '📦',
          color: meta?.color ?? '#78909C',
          value,
        }
      })
      .sort((a, b) => b.value - a.value)
  }, [scopedTx, lang])

  const dailyData = useMemo(() => {
    const days = new Date(month.y, month.m + 1, 0).getDate()
    const rows = Array.from({ length: days }, (_, i) => ({ day: i + 1, income: 0, expense: 0 }))
    scopedTx.forEach((x) => {
      const d = Number(x.date.slice(8, 10))
      if (rows[d - 1]) rows[d - 1][x.type] += Number(x.amount)
    })
    return rows
  }, [scopedTx, month])

  const filteredTransactions = useMemo(() => {
    const q = query.trim().toLowerCase()
    return scopedTx.filter((x) => {
      if (filterType !== 'all' && x.type !== filterType) return false
      if (!q) return true
      const meta = CATEGORIES.find((c) => c.key === catKeyOf(x))
      return [x.description, x.payment_method, meta?.labelBn, meta?.labelEn, String(x.amount)]
        .some((v) => v?.toLowerCase().includes(q))
    })
  }, [scopedTx, filterType, query])

  const grouped = useMemo(() => {
    const groups: { date: string; items: Transaction[] }[] = []
    filteredTransactions.slice(0, visible).forEach((x) => {
      const last = groups[groups.length - 1]
      if (last && last.date === x.date) last.items.push(x)
      else groups.push({ date: x.date, items: [x] })
    })
    return groups
  }, [filteredTransactions, visible])

  const prettyDate = (iso: string) => {
    const today = localDate()
    const y = new Date(); y.setDate(y.getDate() - 1)
    if (iso === today) return lang === 'bn' ? 'আজ' : 'Today'
    if (iso === localDate(y)) return lang === 'bn' ? 'গতকাল' : 'Yesterday'
    const [yy, mm, dd] = iso.split('-').map(Number)
    return `${dd} ${(lang === 'bn' ? BN_MONTHS : EN_MONTHS)[mm - 1]} ${yy}`
  }

  const greeting = (() => {
    const h = new Date().getHours()
    if (h < 12) return t.morning
    if (h < 16) return t.afternoon
    if (h < 20) return t.evening
    return t.night
  })()

  // ---------- export (formula-injection safe) ----------
  const handleExport = () => {
    setMenuOpen(false)
    if (transactions.length === 0) return
    const headers = ['Date', 'Type', 'Amount (BDT)', 'Category', 'Note', 'Payment Method']
    const csv = [
      headers.join(','),
      ...transactions.map((x) => [
        csvCell(x.date), csvCell(x.type === 'income' ? 'Income' : 'Expense'), csvCell(x.amount),
        csvCell(catKeyOf(x)), csvCell(noteOf(x)), csvCell(x.payment_method),
      ].join(',')),
    ].join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Amar_Hishab_${localDate()}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  // ---------- AI ----------
  const handleAskAI = async () => {
    if (aiLoading) return
    setAiLoading(true)
    setAiInsight(null)
    aiRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    try {
      const res = await fetch('/api/ai-insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          income, expense, lang,
          categoryBreakdown: categoryData.map((c) => ({ name: c.name, value: c.value })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      setAiInsight(typeof data.insight === 'string' ? data.insight : data.error || t.failed)
    } catch {
      setAiInsight(t.failed)
    } finally {
      setAiLoading(false)
    }
  }

  // ---------- zakat ----------
  const netZakatable = Math.max(0, balance) + (Number(liquidCash) || 0) - (Number(debtsDue) || 0)
  const nisabValue = Number(nisab) || 0
  const isZakatEligible = nisabValue > 0 && netZakatable >= nisabValue
  const payableZakat = isZakatEligible ? netZakatable * 0.025 : 0

  const chartColors = {
    grid: isDark ? '#1e293b' : '#e5ebe9',
    tick: isDark ? '#64748B' : '#7b8a86',
    tooltipBg: isDark ? '#0f1623' : '#ffffff',
    tooltipBorder: isDark ? '#1f2a3b' : '#e2e8e6',
    tooltipText: isDark ? '#eef2f7' : '#0f1f1a',
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-surface">
        <Image src="/logo.png" alt="Amar Hisab logo" width={48} height={48} className="h-12 w-12 rounded-2xl animate-pulse" priority />
        <span className="text-sm font-medium text-muted">{t.loading}</span>
      </div>
    )
  }

  const displayName = user?.email?.split('@')[0] || 'Friend'
  const card = 'rounded-3xl border border-line bg-card shadow-sm'

  return (
    <div className="min-h-screen bg-surface text-ink pb-28 md:pb-12 relative overflow-x-hidden">
      <div className="pointer-events-none absolute -top-40 -left-40 w-[28rem] h-[28rem] bg-emerald-400/10 rounded-full blur-[120px]" />

      {/* ===== Header ===== */}
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-line">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Image src="/logo.png" alt="Amar Hisab logo" width={40} height={40} className="h-10 w-10 shrink-0 rounded-2xl shadow-lg shadow-emerald-500/25" priority />
            <div className="min-w-0">
              <span className="block font-bold text-lg leading-tight truncate">{t.appTitle}</span>
              <span className="flex items-center gap-1 text-[11px] text-brand font-medium">
                <ShieldCheck className="w-3 h-3" /> {t.secureShort}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button onClick={() => setZakatModal(true)} className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-full border border-line bg-card hover:border-brand text-xs font-semibold transition">
              <HandCoins className="w-4 h-4 text-brand" /> {t.zakat}
            </button>
            <button onClick={() => { setAiInsight(null); toggleLang() }} className="hidden sm:flex items-center gap-1.5 px-3 py-2 rounded-full border border-line bg-card hover:border-brand text-xs font-semibold transition">
              <Languages className="w-4 h-4 text-brand" /> {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>
            <button onClick={toggleTheme} aria-label={t.theme} className="p-2.5 rounded-full border border-line bg-card hover:border-brand transition">
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-muted" />}
            </button>
            <div className="relative">
              <button onClick={() => setMenuOpen((o) => !o)} aria-label={t.menu} aria-expanded={menuOpen} className="p-2.5 rounded-full border border-line bg-card hover:border-brand transition">
                <MoreVertical className="w-4 h-4" />
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 mt-2 w-60 z-20 rounded-2xl border border-line bg-card shadow-xl p-1.5 animate-fade-up">
                    <div className="px-3 py-2 text-xs text-muted truncate border-b border-line mb-1">{user?.email}</div>
                    {isAdminEmail(user?.email) && <MenuItem icon={<ShieldCheck className="w-4 h-4" />} onClick={() => { router.push('/admin') }}>Super Admin</MenuItem>}
                    <MenuItem icon={<Download className="w-4 h-4" />} onClick={handleExport}>{t.export}</MenuItem>
                    <MenuItem icon={<HandCoins className="w-4 h-4" />} onClick={() => { setMenuOpen(false); setZakatModal(true) }}>{t.zakat}</MenuItem>
                    <MenuItem icon={<Languages className="w-4 h-4" />} onClick={() => { setMenuOpen(false); setAiInsight(null); toggleLang() }}>{lang === 'bn' ? 'English' : 'বাংলা'}</MenuItem>
                    <MenuItem icon={<Phone className="w-4 h-4" />} onClick={() => { setMenuOpen(false); setPhoneInput(user?.phone?.replace(/^\+88/, '') || ''); setPhoneModal(true) }}>{t.mobileMenu}{user?.phone ? ` · ${user.phone.replace(/^\+88/, '')}` : ''}</MenuItem>
                    <MenuItem icon={<LogOut className="w-4 h-4" />} danger onClick={() => handleLogout()}>{t.logout}</MenuItem>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-6 space-y-6 relative">
        {/* ===== Greeting + month switcher ===== */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-up">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{greeting}, {displayName} 👋</h1>
            <p className="text-sm text-muted mt-1">{t.greetingSub}</p>
          </div>
          <div className="flex items-center gap-1 self-start sm:self-auto rounded-full border border-line bg-card p-1">
            <button onClick={() => shiftMonth(-1)} aria-label="Previous month" className="p-2 rounded-full hover:bg-card-2"><ChevronLeft className="w-4 h-4" /></button>
            <span className="px-2 text-sm font-semibold flex items-center gap-1.5 min-w-36 justify-center">
              <CalendarDays className="w-4 h-4 text-brand" /> {monthLabel}
            </span>
            <button onClick={() => shiftMonth(1)} disabled={isCurrentMonth} aria-label="Next month" className="p-2 rounded-full hover:bg-card-2 disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button>
          </div>
        </section>

        {/* ===== Hero balance ===== */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-900 text-white p-6 sm:p-8 shadow-xl shadow-emerald-900/20 animate-fade-up">
          <div className="absolute -right-10 -bottom-16 w-72 h-72 bg-emerald-300/20 rounded-full blur-3xl" />
          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-100/90 flex items-center gap-2">
                <Wallet className="w-4 h-4" /> {t.availableBalance}
              </span>
              <div className={`text-4xl sm:text-5xl font-bold tracking-tight mt-2 ${balance < 0 ? 'text-rose-200' : ''}`}>
                {balance < 0 && '−'}{formatBDT(Math.abs(balance))}
              </div>
              <div className="flex flex-wrap gap-2 mt-4 text-sm">
                <span className="flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-full border border-white/15">
                  <ArrowUpRight className="w-4 h-4 text-emerald-200" /> {formatBDT(income)}
                </span>
                <span className="flex items-center gap-1.5 bg-white/10 px-3 py-1.5 rounded-full border border-white/15">
                  <ArrowDownRight className="w-4 h-4 text-rose-200" /> {formatBDT(expense)}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 w-full md:w-80">
              <button onClick={() => openAdd('expense')} className="py-4 rounded-2xl bg-white text-slate-900 font-semibold text-sm shadow-lg hover:bg-rose-50 active:scale-95 transition flex flex-col items-center gap-1">
                <span className="h-9 w-9 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center"><Minus className="w-5 h-5" strokeWidth={2.5} /></span>
                {t.addExpense}
              </button>
              <button onClick={() => openAdd('income')} className="py-4 rounded-2xl bg-white text-slate-900 font-semibold text-sm shadow-lg hover:bg-emerald-50 active:scale-95 transition flex flex-col items-center gap-1">
                <span className="h-9 w-9 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center"><Plus className="w-5 h-5" strokeWidth={2.5} /></span>
                {t.addIncome}
              </button>
            </div>
          </div>
        </section>

        {/* ===== Stat cards ===== */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Stat label={t.income} value={formatBDT(income)} icon={<ArrowUpRight className="w-4 h-4" />} tone="green" />
          <Stat label={t.expense} value={formatBDT(expense)} icon={<ArrowDownRight className="w-4 h-4" />} tone="red" />
          <Stat label={t.savingsRate} value={`${savingsRate}%`} icon={<TrendingUp className="w-4 h-4" />} tone="blue" progress={savingsRate} />
          <Stat label={t.today} value={formatBDT(todaySpend)} icon={<CalendarDays className="w-4 h-4" />} tone="amber" />
        </section>

        {/* ===== Status ===== */}
        {income > 0 && (
          <div className={`p-4 rounded-2xl border flex items-center gap-3 text-sm font-medium ${balance < 0 ? 'bg-danger-soft border-danger/30 text-danger' : 'bg-brand-soft border-brand/30 text-brand'}`}>
            {balance < 0 ? <AlertCircle className="w-5 h-5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 shrink-0" />}
            <span>{balance < 0 ? t.overspentMsg(formatBDT(Math.abs(balance))) : t.savedMsg(savingsRate, formatBDT(balance))}</span>
          </div>
        )}

        {/* ===== AI ===== */}
        <section ref={aiRef} className={`${card} p-5`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-2xl bg-gradient-to-tr from-violet-500 to-fuchsia-500 text-white flex items-center justify-center shadow-lg shadow-violet-500/25">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-semibold">{t.aiTitle}</h2>
                <p className="text-xs text-muted">{t.aiSub}</p>
              </div>
            </div>
            <button onClick={handleAskAI} disabled={aiLoading} className="px-5 py-2.5 rounded-xl bg-ink text-surface font-semibold text-sm hover:opacity-90 active:scale-95 disabled:opacity-40 transition flex items-center gap-2 self-start sm:self-auto">
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {aiLoading ? t.aiLoading : t.aiBtn}
            </button>
          </div>
          {aiInsight && (
            <div className="mt-4 rounded-2xl bg-card-2 border border-line p-4 text-sm leading-relaxed whitespace-pre-line animate-fade-up">
              {aiInsight}
            </div>
          )}
        </section>

        {/* ===== Charts ===== */}
        <section className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-6">
          <div className={`${card} p-5 lg:col-span-3`}>
            <h2 className="font-semibold">{t.trendTitle}</h2>
            <p className="text-xs text-muted mb-4">{t.trendSub}</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyData} margin={{ top: 5, right: 5, left: -15, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gInc" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10B981" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gExp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#F43F5E" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#F43F5E" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: chartColors.tick }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 11, fill: chartColors.tick }} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                  <Tooltip
                    contentStyle={{ backgroundColor: chartColors.tooltipBg, borderColor: chartColors.tooltipBorder, borderRadius: 12, fontSize: 12, color: chartColors.tooltipText }}
                    labelFormatter={(d) => `${d} ${(lang === 'bn' ? BN_MONTHS : EN_MONTHS)[month.m]}`}
                    formatter={(v, name) => [formatBDT(Number(v)), name === 'income' ? t.incomeLabel : t.expenseLabel]}
                  />
                  <Area type="monotone" dataKey="income" stroke="#10B981" strokeWidth={2} fill="url(#gInc)" />
                  <Area type="monotone" dataKey="expense" stroke="#F43F5E" strokeWidth={2} fill="url(#gExp)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className={`${card} p-5 lg:col-span-2`}>
            <h2 className="font-semibold">{t.categoryTitle}</h2>
            <p className="text-xs text-muted mb-4">{t.categorySub}</p>
            {categoryData.length > 0 ? (
              <>
                <div className="h-36 relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={categoryData} dataKey="value" nameKey="label" innerRadius={45} outerRadius={65} paddingAngle={3} stroke="none">
                        {categoryData.map((c) => <Cell key={c.name + c.label} fill={c.color} />)}
                      </Pie>
                      <Tooltip
                        contentStyle={{ backgroundColor: chartColors.tooltipBg, borderColor: chartColors.tooltipBorder, borderRadius: 12, fontSize: 12, color: chartColors.tooltipText }}
                        formatter={(v) => formatBDT(Number(v))}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[10px] text-muted">{t.expenseLabel}</span>
                    <span className="text-sm font-bold">{formatBDT(expense)}</span>
                  </div>
                </div>
                <ul className="mt-4 space-y-2.5 max-h-48 overflow-y-auto pr-1">
                  {categoryData.map((c) => {
                    const pct = expense > 0 ? Math.round((c.value / expense) * 100) : 0
                    return (
                      <li key={c.name + c.label}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="font-medium">{c.icon} {c.label}</span>
                          <span className="text-muted"><strong className="text-ink">{formatBDT(c.value)}</strong> · {pct}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-card-2 overflow-hidden">
                          <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: c.color }} />
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </>
            ) : (
              <div className="h-48 flex flex-col items-center justify-center text-sm text-muted gap-2">
                <span className="text-3xl">🌱</span>{t.noData}
              </div>
            )}
          </div>
        </section>

        {/* ===== Transactions ===== */}
        <section className={`${card} p-5 space-y-4`}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <h2 className="font-semibold">{t.recentTitle} <span className="text-muted font-normal text-sm">({filteredTransactions.length})</span></h2>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative">
                <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={query}
                  maxLength={60}
                  onChange={(e) => { setQuery(e.target.value); setVisible(PAGE_SIZE) }}
                  placeholder={t.search}
                  className="w-full sm:w-64 bg-card-2 border border-line rounded-full pl-9 pr-4 py-2 text-sm placeholder:text-muted/70 focus:outline-none focus:border-brand"
                />
              </div>
              <div className="flex items-center gap-1 bg-card-2 p-1 rounded-full border border-line text-xs font-semibold">
                {(['all', 'expense', 'income'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => { setFilterType(f); setVisible(PAGE_SIZE) }}
                    className={`flex-1 px-3.5 py-1.5 rounded-full transition ${filterType === f
                      ? f === 'expense' ? 'bg-rose-500 text-white' : f === 'income' ? 'bg-emerald-500 text-white' : 'bg-card text-ink shadow-sm'
                      : 'text-muted hover:text-ink'}`}
                  >
                    {f === 'all' ? t.filterAll : f === 'expense' ? t.filterExpense : t.filterIncome}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {grouped.length > 0 ? (
            <div className="space-y-4">
              {grouped.map((g) => (
                <div key={g.date}>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted mb-1 px-2">{prettyDate(g.date)}</div>
                  <ul className="divide-y divide-line">
                    {g.items.map((tx) => {
                      const meta = CATEGORIES.find((c) => c.key === catKeyOf(tx))
                      const label = meta ? (lang === 'bn' ? meta.labelBn : meta.labelEn) : catKeyOf(tx)
                      const n = noteOf(tx)
                      return (
                        <li key={tx.id} className="py-3 px-2 flex items-center justify-between gap-3 rounded-xl hover:bg-card-2 transition group">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 rounded-2xl flex items-center justify-center text-lg shrink-0" style={{ backgroundColor: `${meta?.color ?? '#78909C'}22` }}>
                              {meta?.icon ?? (tx.type === 'income' ? '💰' : '💸')}
                            </div>
                            <div className="min-w-0">
                              <span className="block text-sm font-semibold truncate">{label}</span>
                              <span className="block text-xs text-muted truncate">{n ? `${n} · ` : ''}{tx.payment_method}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className={`text-sm font-bold tabular-nums ${tx.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                              {tx.type === 'income' ? '+' : '−'}{formatBDT(Number(tx.amount))}
                            </span>
                            <button onClick={() => openEdit(tx)} aria-label="Edit transaction" className="p-2 rounded-lg text-muted hover:text-brand hover:bg-brand-soft transition">
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button onClick={() => setConfirmDeleteId(tx.id)} aria-label="Delete transaction" className="p-2 rounded-lg text-muted hover:text-danger hover:bg-danger-soft transition">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
              {filteredTransactions.length > visible && (
                <button onClick={() => setVisible((v) => v + PAGE_SIZE)} className="w-full py-2.5 rounded-xl border border-line text-sm font-semibold text-muted hover:text-ink hover:border-brand transition">
                  {t.showMore} ({filteredTransactions.length - visible})
                </button>
              )}
            </div>
          ) : (
            <div className="py-12 flex flex-col items-center text-center gap-3">
              <div className="h-16 w-16 rounded-3xl bg-brand-soft text-brand flex items-center justify-center text-3xl">📒</div>
              <h3 className="font-semibold">{t.emptyTitle}</h3>
              <p className="text-sm text-muted max-w-xs">{t.emptySub}</p>
              <button onClick={() => openAdd('expense')} className="mt-1 px-5 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold hover:brightness-110 flex items-center gap-2">
                <Plus className="w-4 h-4" /> {t.addExpense}
              </button>
            </div>
          )}
        </section>

        <p className="hidden md:block text-center text-xs text-muted">{t.shortcuts}</p>
      </main>

      {/* ===== Footer ===== */}
      <footer className="max-w-6xl mx-auto px-4 mt-12 py-6 border-t border-line flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted">
        <div className="flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-brand" /> {t.secure}</div>
        <div className="flex items-center gap-2">
          <span>© {new Date().getFullYear()} Amar Hisab · Developed by <strong className="text-brand">Mahmudul Hassan Masum</strong></span>
          <a href="https://www.facebook.com/mhmasum.ptec" target="_blank" rel="noopener noreferrer" className="px-2.5 py-1 rounded-lg border border-line hover:border-[#1877F2] hover:text-[#1877F2] transition font-medium">
            Facebook
          </a>
        </div>
      </footer>

      {/* ===== Mobile bottom nav ===== */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur-xl border-t border-line px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-5 items-end">
        <NavBtn icon={<Home className="w-5 h-5" />} label={t.home} active onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
        <NavBtn icon={<HandCoins className="w-5 h-5" />} label={t.zakat} onClick={() => setZakatModal(true)} />
        <div className="flex justify-center">
          <button onClick={() => openAdd('expense')} aria-label={t.addExpense} className="-mt-7 h-14 w-14 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-400 text-white flex items-center justify-center shadow-xl shadow-emerald-500/40 active:scale-95 transition border-4 border-surface">
            <Plus className="w-6 h-6" strokeWidth={3} />
          </button>
        </div>
        <NavBtn icon={<Sparkles className="w-5 h-5" />} label={t.insights} onClick={handleAskAI} />
        <NavBtn icon={<Languages className="w-5 h-5" />} label={lang === 'bn' ? 'EN' : 'বাংলা'} onClick={() => { setAiInsight(null); toggleLang() }} />
      </nav>

      {/* ===== Add transaction modal ===== */}
      {txModal && (
        <Modal onClose={() => setTxModal(false)} sheet>
          <div className="flex items-center justify-between pb-3">
            <h2 className="text-lg font-bold">{editingId ? (modalType === 'expense' ? t.modalEditExpense : t.modalEditIncome) : (modalType === 'expense' ? t.modalAddExpense : t.modalAddIncome)}</h2>
            <button onClick={() => setTxModal(false)} aria-label={t.cancel} className="p-1.5 rounded-full text-muted hover:text-ink hover:bg-card-2"><X className="w-5 h-5" /></button>
          </div>

          <form onSubmit={handleCreateRecord} className="space-y-5">
            <div className="grid grid-cols-2 p-1 bg-card-2 rounded-2xl border border-line gap-1 text-sm font-semibold">
              <button type="button" onClick={() => { setModalType('expense'); setCategory('Food') }} className={`py-2.5 rounded-xl transition flex items-center justify-center gap-1 ${modalType === 'expense' ? 'bg-rose-500 text-white shadow' : 'text-muted'}`}>
                <ArrowDownRight className="w-4 h-4" /> {t.expenseLabel}
              </button>
              <button type="button" onClick={() => { setModalType('income'); setCategory('Salary') }} className={`py-2.5 rounded-xl transition flex items-center justify-center gap-1 ${modalType === 'income' ? 'bg-emerald-500 text-white shadow' : 'text-muted'}`}>
                <ArrowUpRight className="w-4 h-4" /> {t.incomeLabel}
              </button>
            </div>

            <div className="text-center">
              <label htmlFor="amount" className="block text-xs font-semibold text-muted mb-1">{t.amountLabel}</label>
              <div className="flex items-center justify-center gap-1">
                <span className="text-3xl font-bold text-muted">৳</span>
                <input
                  id="amount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  max={MAX_AMOUNT}
                  step="0.01"
                  required
                  autoFocus
                  placeholder="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className={`w-52 text-center text-5xl font-bold bg-transparent border-b-2 focus:outline-none placeholder:text-line py-1 ${modalType === 'expense' ? 'border-rose-500' : 'border-emerald-500'}`}
                />
              </div>
              <div className="flex justify-center flex-wrap gap-2 mt-3">
                {[50, 100, 500, 1000, 5000].map((v) => (
                  <button key={v} type="button" onClick={() => setAmount(String((Number(amount) || 0) + v))} className="px-3 py-1 rounded-full bg-card-2 border border-line text-xs font-semibold hover:border-brand">
                    +{v}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-muted mb-2">{t.categoryLabel}</span>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-1">
                {CATEGORIES.filter((c) => c.type === 'both' || c.type === modalType).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => setCategory(c.key)}
                    aria-pressed={category === c.key}
                    className={`flex flex-col items-center gap-1 p-2.5 rounded-xl border text-[11px] font-medium transition ${category === c.key ? 'border-brand bg-brand-soft text-brand font-semibold' : 'border-line text-muted hover:text-ink hover:bg-card-2'}`}
                  >
                    <span className="text-xl">{c.icon}</span>
                    <span className="truncate w-full text-center">{lang === 'bn' ? c.labelBn : c.labelEn}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="note" className="block text-xs font-semibold text-muted mb-1.5">{t.noteLabel}</label>
              <input id="note" type="text" maxLength={120} placeholder={t.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl border border-line bg-card-2 px-3.5 py-2.5 text-sm placeholder:text-muted/60 focus:outline-none focus:border-brand" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pm" className="block text-xs font-semibold text-muted mb-1.5">{t.paymentLabel}</label>
                <select id="pm" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="w-full rounded-xl border border-line bg-card-2 px-3 py-2.5 text-sm focus:outline-none focus:border-brand">
                  {PAYMENT_METHODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="dt" className="block text-xs font-semibold text-muted mb-1.5">{t.dateLabel}</label>
                <input id="dt" type="date" value={txDate} max={localDate()} min="2000-01-01" onChange={(e) => setTxDate(e.target.value)} className="w-full rounded-xl border border-line bg-card-2 px-3 py-2.5 text-sm focus:outline-none focus:border-brand" />
              </div>
            </div>

            <div className="flex gap-3 pt-1">
              <button type="button" onClick={() => setTxModal(false)} className="flex-1 py-3 rounded-xl border border-line text-muted hover:text-ink font-semibold text-sm">{t.cancel}</button>
              <button type="submit" disabled={submitting} className={`flex-1 py-3 rounded-xl text-white font-semibold text-sm shadow-lg disabled:opacity-50 flex items-center justify-center gap-2 ${modalType === 'expense' ? 'bg-rose-500 hover:bg-rose-600' : 'bg-emerald-500 hover:bg-emerald-600'}`}>
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />} {t.save}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ===== Zakat modal ===== */}
      {zakatModal && (
        <Modal onClose={() => setZakatModal(false)}>
          <div className="flex items-center justify-between pb-4">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-brand-soft text-brand"><HandCoins className="w-5 h-5" /></div>
              <h2 className="text-lg font-bold">{t.zakat} Calculator</h2>
            </div>
            <button onClick={() => setZakatModal(false)} aria-label={t.cancel} className="p-1.5 rounded-full text-muted hover:text-ink hover:bg-card-2"><X className="w-5 h-5" /></button>
          </div>
          <div className="space-y-3.5 text-sm">
            <ZakatInput label={t.zakatAppBalance} value={balance < 0 ? `−${formatBDT(Math.abs(balance))}` : formatBDT(balance)} disabled />
            <ZakatInput label={t.zakatCash} value={liquidCash} onChange={setLiquidCash} />
            <ZakatInput label={t.zakatDebt} value={debtsDue} onChange={setDebtsDue} />
            <ZakatInput label={t.zakatNisab} value={nisab} onChange={setNisab} />
            <div className="p-4 rounded-2xl bg-brand-soft border border-brand/20 space-y-2">
              <div className="flex justify-between"><span className="text-muted">{t.zakatNet}</span><strong>{formatBDT(Math.max(0, netZakatable))}</strong></div>
              <div className="flex justify-between"><span className="text-muted">Status</span>
                <span className={`font-semibold ${isZakatEligible ? 'text-brand' : 'text-amber-500'}`}>{isZakatEligible ? t.above : t.below}</span>
              </div>
              <div className="pt-2 border-t border-brand/20 flex justify-between items-center">
                <span className="font-semibold">{t.zakatPayable}</span>
                <span className="text-2xl font-bold text-brand">{formatBDT(payableZakat)}</span>
              </div>
            </div>
            <p className="text-[11px] text-muted">{t.zakatNote}</p>
          </div>
        </Modal>
      )}

      {/* ===== Mobile number modal ===== */}
      {phoneModal && (
        <Modal onClose={() => setPhoneModal(false)} small>
          <div className="space-y-3">
            <div className="h-12 w-12 rounded-full bg-brand-soft text-brand flex items-center justify-center mx-auto"><Phone className="w-6 h-6" /></div>
            <h2 className="font-bold text-center">{t.mobileTitle}</h2>
            <p className="text-sm text-muted text-center">{t.mobileSub}</p>
            <input type="tel" inputMode="tel" maxLength={14} placeholder="01XXXXXXXXX" value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              className="w-full rounded-xl border border-line bg-card-2 px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand" />
            <div className="flex gap-2 pt-1">
              <button onClick={() => setPhoneModal(false)} className="flex-1 py-2.5 rounded-xl border border-line text-sm font-semibold text-muted hover:text-ink">{t.cancel}</button>
              <button onClick={savePhone} className="flex-1 py-2.5 rounded-xl bg-brand text-white text-sm font-semibold">{t.save}</button>
            </div>
          </div>
        </Modal>
      )}

      {/* ===== Delete confirm ===== */}
      {confirmDeleteId && (
        <Modal onClose={() => setConfirmDeleteId(null)} small>
          <div className="text-center space-y-2">
            <div className="h-12 w-12 rounded-full bg-danger-soft text-danger flex items-center justify-center mx-auto"><Trash2 className="w-6 h-6" /></div>
            <h2 className="font-bold">{t.deleteTitle}</h2>
            <p className="text-sm text-muted">{t.deleteSub}</p>
            <div className="flex gap-2 pt-3">
              <button onClick={() => setConfirmDeleteId(null)} className="flex-1 py-2.5 rounded-xl border border-line text-sm font-semibold text-muted hover:text-ink">{t.cancel}</button>
              <button onClick={confirmDelete} className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold">{t.deleteBtn}</button>
            </div>
          </div>
        </Modal>
      )}

      {/* ===== Toasts ===== */}
      <div className="fixed z-[60] bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 flex flex-col gap-2 items-center pointer-events-none" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className={`px-4 py-2.5 rounded-full text-sm font-medium shadow-xl animate-fade-up ${x.error ? 'bg-rose-600 text-white' : 'bg-ink text-surface'}`}>
            {x.text}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------------- small components ---------------- */

function Stat({ label, value, icon, tone, progress }: { label: string; value: string; icon: React.ReactNode; tone: 'green' | 'red' | 'blue' | 'amber'; progress?: number }) {
  const tones = {
    green: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    red: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
    blue: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
    amber: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
  }
  return (
    <div className="rounded-2xl border border-line bg-card p-4 shadow-sm">
      <div className="flex items-center gap-2 mb-2">
        <span className={`h-7 w-7 rounded-lg flex items-center justify-center ${tones[tone]}`}>{icon}</span>
        <span className="text-xs text-muted font-medium truncate">{label}</span>
      </div>
      <div className="text-lg sm:text-xl font-bold tabular-nums truncate">{value}</div>
      {progress !== undefined && (
        <div className="h-1.5 mt-2 rounded-full bg-card-2 overflow-hidden">
          <div className="h-full bg-sky-500 rounded-full transition-all" style={{ width: `${Math.min(100, progress)}%` }} />
        </div>
      )}
    </div>
  )
}

function MenuItem({ icon, children, onClick, danger }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition ${danger ? 'text-danger hover:bg-danger-soft' : 'hover:bg-card-2'}`}>
      {icon} {children}
    </button>
  )
}

function NavBtn({ icon, label, onClick, active }: { icon: React.ReactNode; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center gap-0.5 py-1 ${active ? 'text-brand' : 'text-muted'}`}>
      {icon}
      <span className="text-[10px] font-medium">{label}</span>
    </button>
  )
}

function Modal({ children, onClose, sheet, small }: { children: React.ReactNode; onClose: () => void; sheet?: boolean; small?: boolean }) {
  return (
    <div className={`fixed inset-0 z-50 flex justify-center bg-black/60 backdrop-blur-sm ${sheet ? 'items-end sm:items-center sm:p-4' : 'items-center p-4'}`} onClick={onClose} role="dialog" aria-modal="true">
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full bg-card border border-line shadow-2xl p-6 max-h-[92vh] overflow-y-auto animate-fade-up ${small ? 'max-w-xs rounded-3xl' : 'sm:max-w-md'} ${sheet ? 'rounded-t-3xl sm:rounded-3xl' : 'rounded-3xl'}`}
      >
        {children}
      </div>
    </div>
  )
}

function ZakatInput({ label, value, onChange, disabled }: { label: string; value: string; onChange?: (v: string) => void; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-muted mb-1.5">{label}</span>
      <input
        type={disabled ? 'text' : 'number'}
        inputMode="decimal"
        min="0"
        disabled={disabled}
        value={value}
        placeholder="0"
        onChange={(e) => onChange?.(e.target.value)}
        className="w-full rounded-xl border border-line bg-card-2 px-3.5 py-2.5 font-semibold disabled:opacity-70 focus:outline-none focus:border-brand"
      />
    </label>
  )
}
