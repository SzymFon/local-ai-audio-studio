import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'
const subs = new Set<() => void>()
const current = () => document.documentElement.dataset.theme as Theme
export function setTheme(t: Theme) {
  document.documentElement.dataset.theme = t
  localStorage.setItem('theme', t)
  subs.forEach(f => f())
}
export const useTheme = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, current)
