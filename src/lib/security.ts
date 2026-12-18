export type PasswordCheck = { score: 0 | 1 | 2 | 3 | 4; ok: boolean; rules: { label: string; pass: boolean }[] }

export function checkPassword(pw: string): PasswordCheck {
  const rules = [
    { label: '৮+ অক্ষর / 8+ characters', pass: pw.length >= 8 },
    { label: 'বড় ও ছোট হাতের অক্ষর / Upper & lower case', pass: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
    { label: 'সংখ্যা / A number', pass: /\d/.test(pw) },
    { label: 'চিহ্ন / A symbol (!@#…)', pass: /[^A-Za-z0-9]/.test(pw) },
  ]
  const passed = rules.filter((r) => r.pass).length
  const score = (pw.length === 0 ? 0 : Math.min(4, passed)) as PasswordCheck['score']
  return { score, ok: rules[0].pass && passed >= 3, rules }
}

/** Map Supabase auth errors to friendly, non-revealing messages (prevents account enumeration). */
export function friendlyAuthError(message: string, lang: 'bn' | 'en' = 'bn'): string {
  const m = message.toLowerCase()
  const bn = lang === 'bn'
  if (m.includes('invalid login') || m.includes('invalid credentials'))
    return bn ? 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।' : 'Incorrect email or password.'
  if (m.includes('email not confirmed'))
    return bn ? 'আগে আপনার ইমেইল ভেরিফাই করুন (ইনবক্স চেক করুন)।' : 'Please verify your email first (check your inbox).'
  if (m.includes('rate limit') || m.includes('too many'))
    return bn ? 'অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' : 'Too many attempts. Please try again later.'
  if (m.includes('weak') || m.includes('password should'))
    return bn ? 'পাসওয়ার্ড আরও শক্তিশালী করুন।' : 'Please choose a stronger password.'
  if (m.includes('fetch') || m.includes('network'))
    return bn ? 'ইন্টারনেট সংযোগ চেক করুন।' : 'Check your internet connection.'
  return bn ? 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Something went wrong. Please try again.'
}

/** Neutralise spreadsheet formula injection in CSV cells. */
export function csvCell(value: unknown): string {
  let s = String(value ?? '')
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}
