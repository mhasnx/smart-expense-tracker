import { NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase-server'

export const runtime = 'nodejs'

const MAX_REQUESTS_PER_HOUR = 10
const MAX_BODY_BYTES = 8_000
const ALLOWED_CATEGORIES = new Set([
  'Food', 'Groceries', 'Transport', 'Rent', 'Bills', 'Shopping', 'Medical',
  'Education', 'Family', 'Salary', 'Freelance', 'Business', 'Other',
])

// Fallback limiter (per server instance) used only if the ai_usage table is missing.
const memoryHits = new Map<string, number[]>()
function memoryLimited(userId: string) {
  const now = Date.now()
  const hits = (memoryHits.get(userId) ?? []).filter((t) => now - t < 3_600_000)
  if (hits.length >= MAX_REQUESTS_PER_HOUR) return true
  hits.push(now)
  memoryHits.set(userId, hits)
  return false
}

const safeNumber = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) && Math.abs(n) < 1e12 ? Math.round(n) : 0
}

export async function POST(req: Request) {
  // 1. Same-origin check (blocks cross-site abuse)
  const origin = req.headers.get('origin')
  const host = req.headers.get('host')
  if (origin && host && new URL(origin).host !== host) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  // 2. Must be logged in (verified with Supabase)
  let supabase
  try {
    supabase = await createServerSupabase()
  } catch {
    return NextResponse.json({ error: 'Server is not configured.' }, { status: 500 })
  }
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // 3. Rate limit per user
  const since = new Date(Date.now() - 3_600_000).toISOString()
  const { count, error: countErr } = await supabase
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', since)
  if (countErr) {
    if (memoryLimited(user.id)) {
      return NextResponse.json({ error: 'অনেকবার চেষ্টা করেছেন। ১ ঘণ্টা পর আবার চেষ্টা করুন।' }, { status: 429 })
    }
  } else if ((count ?? 0) >= MAX_REQUESTS_PER_HOUR) {
    return NextResponse.json({ error: 'অনেকবার চেষ্টা করেছেন। ১ ঘণ্টা পর আবার চেষ্টা করুন।' }, { status: 429 })
  }

  // 4. Validate input strictly (prevents prompt injection / oversized payloads)
  const raw = await req.text()
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Request too large' }, { status: 413 })
  }
  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const income = safeNumber(body.income)
  const expense = safeNumber(body.expense)
  const balance = income - expense
  const breakdown = Array.isArray(body.categoryBreakdown)
    ? (body.categoryBreakdown as unknown[])
        .slice(0, 20)
        .map((c) => {
          const item = c as { name?: unknown; value?: unknown }
          const name = typeof item?.name === 'string' && ALLOWED_CATEGORIES.has(item.name) ? item.name : 'Other'
          return { category: name, amount: safeNumber(item?.value) }
        })
    : []

  const rawKey = process.env.GEMINI_API_KEY || ''
  const apiKey = rawKey.trim().replace(/^["']|["']$/g, '')
  if (!apiKey) {
    return NextResponse.json({ error: 'AI সার্ভিস এখন চালু নেই।' }, { status: 503 })
  }

  const promptText = `
You are a friendly, encouraging personal financial advisor for a Bangladeshi user.
Monthly report (numbers only, in BDT):
- Total Income: ${income}
- Total Expense: ${expense}
- Remaining Balance: ${balance}
- Expense by category: ${JSON.stringify(breakdown)}

Write concise advice in clean, natural Bengali (বাংলা):
1. A warm 1-line feedback on their current financial health.
2. 3 short actionable bullet tips on how to save more money and spend wisely in Bangladesh.
Keep it simple, short and motivating. Do not use markdown headings.
`

  const models = (process.env.GEMINI_MODEL || 'gemini-2.5-flash,gemini-2.5-flash-lite')
    .split(',')
    .map((m) => m.trim())
    .filter((m) => /^[a-z0-9.\-]+$/i.test(m))

  let insight = ''
  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          // Key in header, not in URL, so it never lands in logs
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }],
            generationConfig: { maxOutputTokens: 600, temperature: 0.7 },
          }),
          signal: AbortSignal.timeout(20_000),
        }
      )
      const data = await res.json()
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
      if (typeof text === 'string' && text.trim()) {
        insight = text.trim().slice(0, 4000)
        break
      }
      console.error('Gemini error for model', model, data?.error?.status)
    } catch (err) {
      console.error('Gemini request failed for model', model, (err as Error)?.name)
    }
  }

  if (!insight) {
    return NextResponse.json({ error: 'এই মুহূর্তে পরামর্শ তৈরি করা যায়নি। একটু পরে চেষ্টা করুন।' }, { status: 502 })
  }

  // Record usage (ignored if table not created yet)
  await supabase.from('ai_usage').insert({ user_id: user.id })

  return NextResponse.json({ insight })
}

export function GET() {
  return NextResponse.json({ error: 'Method not allowed' }, { status: 405 })
}
