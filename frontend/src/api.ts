import { useCallback, useEffect, useRef, useState } from 'react'
import type { Avatar } from './avatars'

export type Kind = 'sfx' | 'music' | 'ambience' | 'speech' | 'voice-design'
export type Params = Record<string, number>
export interface ParamSpec { key: string; label: string; min: number; max: number; step: number; default: number; help: string }
/** Saved settings may come from another model: keep only what this one has and accepts. */
export const fit = (m: Model | undefined, p: Params): Params => Object.fromEntries(Object.entries(p).filter(([k, v]) => m?.params.some(s => s.key === k && v >= s.min && v <= s.max)))
export interface License { name: string; url: string; commercial: 'yes' | 'conditional'; summary: string }
export interface Model {
  id: string; name: string; developer: string; description: string; kinds: Kind[]; license: License; size: number; notes: string
  device: 'cpu' | 'cuda'; vram_gb: number; ram_gb: number; status: 'installed' | 'available' | 'installing' | 'failed'; progress: number; message: string
  loaded: boolean; compatible: boolean; compatibility: string; params: ParamSpec[]; languages: Record<string, string> | null
  negative_prompt: boolean; min_seconds: number; max_seconds: number; max_chars: number; requires_reference?: boolean; repo: string
}
export interface OtherModel { id: string; name: string; developer: string; license: License; size: number; url: string; reason: string }
export interface Version { id: string; label: string; duration: number; sample_rate: number; channels: number; created: number; edits: Record<string, unknown> }
export interface Asset {
  id: string; name: string; kind: Kind; category: string; tags: string[]; folder: string; project_id: string | null; duration: number; original_duration: number
  sample_rate: number; channels: number; prompt: string; model_id: string; params: Record<string, any>; seed: number | null; license: string
  favorite: boolean; saved: boolean; created: number; versions: Version[]; current_path: string; job_id: string | null
}
export interface Job {
  id: string; kind: Kind; model_id: string; project_id: string | null; status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'; progress: number; message: string
  error: string | null; params: Record<string, any>; result: { asset_ids?: string[] }; created: number
}
export interface Project { id: string; name: string; unity_path: string | null; destinations: Record<string, string>; asset_count: number; line_count: number }
export interface Profile { description: string; gender: string; age: string; language: string; tone: string; style: string; pitch: string; speed: string; emotion: string }
export interface Voice {
  id: string; name: string; project_id: string | null; profile: Profile; reference_text: string; source: string; model_id: string | null
  params: Record<string, Params>; avatar: Avatar | null
}
export interface Line {
  id: string; dialogue_id: string; character: string; text: string; language: string; emotion: string; scene: string; voice_id: string | null
  params: Params; asset: Asset | null; job: Pick<Job, 'id' | 'status' | 'progress' | 'message' | 'error'> | null
}
export interface System {
  gpu: { name: string; vram_total_mb: number; vram_used_mb: number; driver: string } | null
  ram_total: number; ram_available: number; disk_free: number; cpu_threads: number; ffmpeg: boolean; uv: boolean; data_dir: string; loaded_model: string | null
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public conflicts?: string[]) { super(message) }
}

export async function api<T = any>(path: string, body?: unknown, method?: string): Promise<T> {
  let r: Response
  try {
    r = await fetch('/api' + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: body === undefined || body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('The studio engine is not responding. Restart the app.', 0)
  }
  const data = await r.json().catch(() => null)
  if (r.ok) return data
  const d = data?.detail
  const text = Array.isArray(d) ? d.map((x: any) => `${x.loc?.slice(1).join('.')}: ${x.msg}`).join('; ') : d
  throw new ApiError(text || `Request failed (${r.status})`, r.status, data?.conflicts)
}

/** Loads a path, reloads when `key` changes or `reload` is called, and optionally polls. */
export function useApi<T>(path: string | null, key: unknown = 0, every = 0) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const latest = useRef(0)
  const reload = useCallback(async () => {
    if (!path) return
    const n = ++latest.current
    try {
      const d = await api<T>(path)
      if (n === latest.current) { setData(d); setError('') }
    } catch (e) {
      if (n === latest.current) setError((e as Error).message)
    }
  }, [path])
  useEffect(() => { reload() }, [reload, key])
  useEffect(() => {
    if (!every) return
    const t = setInterval(reload, every)
    return () => clearInterval(t)
  }, [reload, every])
  return { data: path ? data : undefined, error, reload }
}

export const fileUrl = (a: Asset, version?: string) =>
  `/api/assets/${a.id}/file?version=${version ?? a.versions.at(-1)?.id ?? 'original'}`
export const peaksUrl = (a: Asset, version?: string) => `/assets/${a.id}/peaks?n=800&version=${version ?? a.versions.at(-1)?.id ?? 'original'}`
export const time = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(s < 60 ? 1 : 0).padStart(s < 60 ? 4 : 2, '0')}`
export const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`
export const KINDS: Record<Kind, string> = { sfx: 'Sound effect', music: 'Music', ambience: 'Ambience', speech: 'Dialogue', 'voice-design': 'Voice preview' }
export const SFX_CATEGORIES = ['Combat', 'Footsteps', 'Weapons', 'Magic', 'Creatures', 'Environment', 'Interactions', 'UI', 'Items', 'Foley']

declare global { interface Window { studio?: { pickFolder(): Promise<string | null> } } }
