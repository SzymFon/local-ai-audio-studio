import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { api, time } from './api'
import { useTheme } from './theme'

/** One shared audio element, so starting a sound always stops the previous one. */
const el = new Audio()
let state = { url: '', time: 0, playing: false, failed: false }
const IDLE = { url: '', time: 0, playing: false, failed: false }
const subs = new Set<() => void>()
const set = (p: Partial<typeof state>) => { state = { ...state, ...p }; subs.forEach(f => f()) }
let raf = 0
const tick = () => { set({ time: el.currentTime }); if (!el.paused) raf = requestAnimationFrame(tick) }
el.onplay = () => { stopLoop(); set({ playing: true }); cancelAnimationFrame(raf); tick() }
el.onpause = () => set({ playing: false })
el.onerror = () => set({ playing: false, failed: true })
el.onended = () => { el.currentTime = 0; set({ playing: false, time: 0 }) }

function load(url: string) {
  if (state.url !== url) { el.src = url; set({ url, time: 0, failed: false }) }
}
export const player = {
  toggle(url: string) {
    load(url)
    if (el.paused) el.play().catch(() => set({ playing: false })); else el.pause()
  },
  seek(url: string, t: number) { load(url); el.currentTime = t; set({ time: t }) },
  stop() { el.pause() },
}
/** State of one sound. Only the sound that is loaded redraws while it plays. */
export const usePlayer = (url: string) => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => state.url === url ? state : IDLE)

/** Loop preview through Web Audio: the browser's media element leaves a gap between repeats. */
let loop: { ctx: AudioContext; url: string } | null = null
export function stopLoop() {
  if (loop) { loop.ctx.close(); loop = null; subs.forEach(f => f()) }
}
export async function playLoop(url: string) {
  stopLoop()
  el.pause()
  const ctx = new AudioContext()
  const mine = loop = { ctx, url }
  subs.forEach(f => f())
  try {
    const buffer = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())
    if (loop !== mine) return
    const src = ctx.createBufferSource()
    src.buffer = buffer; src.loop = true
    src.connect(ctx.destination); src.start()
  } catch (e) {
    if (loop === mine) stopLoop()
    throw e
  }
}
export const useLoop = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => loop?.url ?? '')

const cache = new Map<string, number[]>()

export function PlayButton({ url, label, small }: { url: string; label: string; small?: boolean }) {
  const on = usePlayer(url).playing
  return (
    <button type="button" aria-label={`${on ? 'Pause' : 'Play'} ${label}`} onClick={e => { e.stopPropagation(); player.toggle(url) }}
      className={`grid shrink-0 place-items-center rounded-full transition ${on ? 'bg-accent text-accent-ink' : 'bg-accent/16 text-accent-text hover:bg-accent hover:text-accent-ink'} ${small ? 'size-9' : 'size-11'}`}>
      {on ? <Pause size={small ? 15 : 18} fill="currentColor" /> : <Play size={small ? 15 : 18} fill="currentColor" className="ml-0.5" />}
    </button>
  )
}

/** Length of a sound, and the position in it once it has been started. */
export function Position({ url, duration }: { url: string; duration: number }) {
  const p = usePlayer(url)
  if (p.failed) return <span className="text-xs text-bad">Cannot play this file</span>
  const started = p.playing || p.time > 0
  return <span className="whitespace-nowrap text-xs tabular-nums text-dim">{started && <><span className={p.playing ? 'text-accent-text' : 'text-ink'}>{!p.playing && 'Paused '}{time(p.time)}</span> / </>}{time(duration)}</span>
}

export function Waveform({ url, peaks: path, duration, height = 48, label, selection, onSelect }: {
  url: string; peaks: string; duration: number; height?: number; label: string
  selection?: [number, number]; onSelect?: (s: [number, number]) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [peaks, setPeaks] = useState<number[] | null>(cache.get(path) ?? null)
  const [failed, setFailed] = useState(false)
  const [width, setWidth] = useState(0)
  const at = usePlayer(url).time, theme = useTheme()

  useEffect(() => {
    let live = true
    setFailed(false)
    if (cache.has(path)) { setPeaks(cache.get(path)!); return }
    setPeaks(null)
    api<number[]>(path).then(d => { cache.set(path, d); if (live) setPeaks(d) }, () => live && setFailed(true))
    return () => { live = false }
  }, [path])
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(canvas.current!)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const c = canvas.current!, dpr = devicePixelRatio || 1
    c.width = width * dpr; c.height = height * dpr
    const g = c.getContext('2d')!
    g.scale(dpr, dpr)
    if (!peaks || !width) return
    const css = getComputedStyle(c), color = (k: string) => css.getPropertyValue(k).trim(), accent = color('--accent'), rest = color('--wave'), off = color('--border')
    const n = Math.max(1, Math.floor(width / 5)), top = Math.max(0.05, ...peaks)
    for (let i = 0; i < n; i++) {
      const slice = peaks.slice(Math.floor(i * peaks.length / n), Math.max(Math.floor((i + 1) * peaks.length / n), Math.floor(i * peaks.length / n) + 1))
      const h = Math.max(3, Math.max(...slice) / top * (height - 4)), t = (i + 0.5) / n * duration
      const inside = !selection || (t >= selection[0] && t <= selection[1])
      g.fillStyle = !inside ? off : t < at ? accent : rest
      g.beginPath(); g.roundRect(i * 5, (height - h) / 2, 3, h, 1.5); g.fill()
    }
    if (selection) {
      g.fillStyle = accent
      for (const s of selection) { const x = Math.min(width - 3, Math.max(0, s / duration * width - 1.5)); g.fillRect(x, 0, 3, height); g.beginPath(); g.roundRect(Math.min(width - 9, Math.max(0, x - 3)), height / 2 - 11, 9, 22, 4); g.fill() }
    }
    if (at) { g.fillStyle = color('--text'); g.fillRect(Math.min(width - 2, at / duration * width), 0, 2, height) }
  }, [peaks, width, height, at, duration, selection?.[0], selection?.[1], theme])

  const pos = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect()
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration
  }
  const drag = useRef<number | null>(null)
  return (
    <div className="relative min-w-0 flex-1">
      <canvas ref={canvas} role="slider" tabIndex={0} aria-label={`Position in ${label}`} aria-valuemin={0} aria-valuemax={Math.round(duration * 10) / 10}
        aria-valuenow={Math.round(at * 10) / 10} aria-valuetext={time(at)} style={{ height }} className="block w-full cursor-pointer touch-none rounded-sm"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => {
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
          if (step) { e.preventDefault(); player.seek(url, Math.min(duration, Math.max(0, at + step * duration / 20))) }
          if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); player.toggle(url) }
        }}
        onPointerDown={e => {
          const t = pos(e)
          if (!onSelect || !selection) return player.seek(url, t)
          const near = [0, 1].find(i => Math.abs(selection[i] - t) < duration * 12 / Math.max(width, 1))
          if (near === undefined) return player.seek(url, t)
          drag.current = near
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={e => {
          if (drag.current === null || !selection) return
          const t = pos(e), gap = Math.min(0.05, duration / 10)
          onSelect!(drag.current ? [selection[0], Math.max(t, selection[0] + gap)] : [Math.min(t, selection[1] - gap), selection[1]])
        }}
        onPointerUp={() => { drag.current = null }} />
      {!peaks && <span className="pointer-events-none absolute inset-0 grid place-items-center text-xs text-dim">{failed ? 'Waveform unavailable' : 'Loading waveform'}</span>}
    </div>
  )
}
