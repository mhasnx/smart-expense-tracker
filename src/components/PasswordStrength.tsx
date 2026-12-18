import { Check, X } from 'lucide-react'
import { checkPassword } from '@/lib/security'

const COLORS = ['bg-line', 'bg-rose-500', 'bg-amber-500', 'bg-lime-500', 'bg-emerald-500']

export default function PasswordStrength({ password }: { password: string }) {
  const { score, rules } = checkPassword(password)
  if (!password) return null
  return (
    <div className="space-y-2" aria-live="polite">
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={`h-1.5 rounded-full transition-colors ${i <= score ? COLORS[score] : 'bg-line'}`} />
        ))}
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
        {rules.map((r) => (
          <li key={r.label} className={`flex items-center gap-1.5 ${r.pass ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted'}`}>
            {r.pass ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
            {r.label}
          </li>
        ))}
      </ul>
    </div>
  )
}
