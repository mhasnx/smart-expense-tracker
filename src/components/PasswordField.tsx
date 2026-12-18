'use client'

import { useState } from 'react'
import { Eye, EyeOff, Lock } from 'lucide-react'

type Props = {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  autoComplete: 'current-password' | 'new-password'
  placeholder?: string
}

export default function PasswordField({ id, label, value, onChange, autoComplete, placeholder = '••••••••' }: Props) {
  const [show, setShow] = useState(false)
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-muted mb-1.5">{label}</label>
      <div className="relative">
        <Lock className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          id={id}
          type={show ? 'text' : 'password'}
          required
          maxLength={72}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-card-2 border border-line rounded-xl pl-9 pr-11 py-3 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 transition"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-muted hover:text-ink"
        >
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  )
}
