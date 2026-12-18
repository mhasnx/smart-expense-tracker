'use client'

import { useCallback, useSyncExternalStore } from 'react'
import type { Lang } from '@/lib/i18n'

const EVT = 'ah-storage'
type Kind = 'local' | 'session'

function subscribe(cb: () => void) {
  window.addEventListener('storage', cb)
  window.addEventListener(EVT, cb)
  return () => {
    window.removeEventListener('storage', cb)
    window.removeEventListener(EVT, cb)
  }
}

function store(kind: Kind) {
  return kind === 'local' ? window.localStorage : window.sessionStorage
}

function read(kind: Kind, key: string) {
  try {
    return store(kind).getItem(key)
  } catch {
    return null
  }
}

export function writeStorage(kind: Kind, key: string, value: string | null) {
  try {
    if (value === null) store(kind).removeItem(key)
    else store(kind).setItem(key, value)
  } catch {}
  window.dispatchEvent(new Event(EVT))
}

/** Reactive read of a localStorage / sessionStorage key (null on the server). */
export function useStorage(key: string, kind: Kind = 'local') {
  return useSyncExternalStore(subscribe, () => read(kind, key), () => null)
}

export function useLang(): [Lang, () => void] {
  const lang: Lang = useStorage('ah-lang') === 'en' ? 'en' : 'bn'
  const toggle = useCallback(() => {
    const next = lang === 'bn' ? 'en' : 'bn'
    writeStorage('local', 'ah-lang', next)
    document.documentElement.lang = next
  }, [lang])
  return [lang, toggle]
}

export function useTheme(): [boolean, () => void] {
  const isDark = useSyncExternalStore(
    subscribe,
    () => document.documentElement.classList.contains('dark'),
    () => false
  )
  const toggle = useCallback(() => {
    const next = !document.documentElement.classList.contains('dark')
    document.documentElement.classList.toggle('dark', next)
    writeStorage('local', 'ah-theme', next ? 'dark' : 'light')
  }, [])
  return [isDark, toggle]
}
