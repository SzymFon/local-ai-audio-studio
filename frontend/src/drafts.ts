import { useEffect, useState } from 'react'

/** Form state that outlives the page: leaving a module, or reloading the window, keeps what was typed. */
const drafts = new Map<string, unknown>()
const listeners = new Map<string, Set<() => void>>()

function read<T>(key: string, initial: T): T {
  if (!drafts.has(key)) {
    let stored: unknown
    try { stored = JSON.parse(sessionStorage.getItem('draft-' + key) ?? 'null') } catch { /* unreadable, start fresh */ }
    const plain = (x: unknown) => typeof x === 'object' && x !== null && !Array.isArray(x)
    drafts.set(key, stored == null ? initial : plain(stored) && plain(initial) ? { ...initial, ...stored } : stored)
  }
  return drafts.get(key) as T
}

export function setDraft<T>(key: string, value: T) {
  drafts.set(key, value)
  try { sessionStorage.setItem('draft-' + key, JSON.stringify(value)) } catch { /* storage full, memory still has it */ }
  listeners.get(key)?.forEach(f => f())
}

export function useDraft<T>(key: string, initial: T): [T, (v: T | ((old: T) => T)) => void] {
  const [, redraw] = useState(0)
  useEffect(() => {
    const f = () => redraw(n => n + 1), set = listeners.get(key) ?? new Set()
    listeners.set(key, set.add(f))
    return () => { set.delete(f) }
  }, [key])
  return [read(key, initial), v => setDraft(key, typeof v === 'function' ? (v as (old: T) => T)(read(key, initial)) : v)]
}
