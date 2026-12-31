import { Bookmark, BookmarkCheck, Copy, Download, Ellipsis, FolderOutput, Pencil, RefreshCw, RotateCcw, Star, Trash2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { api, fileUrl, KINDS, peaksUrl, type Asset, type Job } from './api'
import { VoiceAvatar } from './avatars'
import { ModuleIcon, MODULE_OF } from './icons'
import { PlayButton, Position, usePlayer, Waveform } from './player'
import { isActive, regenerate, retry, useStore } from './store'
import { Button, IconButton, IconLink, Menu, Progress, type MenuItem } from './ui'

export interface Primary { label: string; icon?: ReactNode; run: () => void }

/** One sound: play it, scrub it, act on it. `compact` puts everything on one line where there is room. */
export function SoundCard({ asset: a, lead, reuse, primary, compact, picked }: { asset: Asset; lead?: ReactNode; reuse?: (a: Asset) => void; primary?: Primary; compact?: boolean; picked?: boolean }) {
  const s = useStore(), url = fileUrl(a), p = usePlayer(url), loaded = p.url === url
  const act = (f: () => Promise<unknown>, done?: string) => async () => {
    try { await f(); s.bump(); if (done) s.notify(done) } catch (e) { s.notify((e as Error).message, true) }
  }
  const patch = (v: object) => () => api('/assets', { ids: [a.id], ...v }, 'PATCH')
  const canRepeat = a.job_id && !a.params.line_id, voice = a.kind === 'speech' ? s.voice(a.params.voice_id) : undefined
  const exportIt = () => s.exportSounds([a])
  const main: Primary = primary ?? (a.saved ? { label: 'Export', icon: <FolderOutput size={15} />, run: exportIt } : { label: 'Save', icon: <Bookmark size={15} />, run: act(patch({ saved: true }), 'Saved to the library') })
  const more: MenuItem[] = [
    { label: a.favorite ? 'Remove from favourites' : 'Add to favourites', icon: <Star size={16} />, onSelect: act(patch({ favorite: !a.favorite })) },
    ...(reuse ? [{ label: 'Copy settings to the form', icon: <Copy size={16} />, onSelect: () => reuse(a) }] : []),
    ...(primary && !a.saved ? [{ label: 'Save to the library', icon: <Bookmark size={16} />, onSelect: act(patch({ saved: true }), 'Saved to the library') }] : []),
    ...(primary || !a.saved ? [{ label: 'Export', icon: <FolderOutput size={16} />, onSelect: exportIt }] : []),
  ]
  const facts = [KINDS[a.kind], a.category !== KINDS[a.kind] && a.category, a.versions.length > 0 && 'Edited'].filter(Boolean).join(', ')
  return (
    <li data-module={MODULE_OF[a.kind]} data-state={p.failed ? 'failed' : p.playing ? 'playing' : loaded && p.time > 0 ? 'paused' : 'idle'}
      className={`card @container transition-colors ${picked || loaded ? '!border-accent/70' : 'hover:border-line-strong'}`}>
      <div className={compact ? 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 gap-y-2 p-3 @3xl:grid-cols-[auto_minmax(150px,1fr)_minmax(0,1.3fr)_auto]' : 'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 p-4 @xl:grid-cols-[auto_minmax(0,1fr)_auto]'}>
        <div className="flex items-center gap-3">{lead}<PlayButton url={url} label={a.name} small={compact} /></div>
        <div className="flex min-w-0 items-center gap-2.5">
          {voice && <VoiceAvatar voice={voice} size={28} />}
          <div className="min-w-0">
            <button type="button" className="flex max-w-full items-center gap-1.5 text-left font-semibold hover:text-accent-text" onClick={() => s.edit(a.id)}><span className="truncate">{a.name}</span>{a.favorite && <Star size={13} fill="currentColor" className="shrink-0 text-accent-text" aria-label="Favourite" />}</button>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-dim"><span className="truncate">{facts}</span>{a.saved && reuse && <span className="flex shrink-0 items-center gap-1"><BookmarkCheck size={13} />In library</span>}</p>
          </div>
        </div>
        <div className={`col-span-2 flex items-center gap-4 ${compact ? '@3xl:col-span-1' : '@xl:order-last @xl:col-span-3'}`}><Waveform url={url} peaks={peaksUrl(a)} duration={a.duration} height={compact ? 32 : 52} label={a.name} /><Position url={url} duration={a.duration} /></div>
        <div className={`col-span-2 flex flex-wrap items-center gap-0.5 ${compact ? '@3xl:col-span-1' : '@xl:col-span-1'}`}>
          {canRepeat && <IconButton label="Regenerate with a new seed" onClick={act(() => regenerate(a), 'Added to the queue')}><RefreshCw size={16} /></IconButton>}
          {!canRepeat && compact && <span className="hidden w-8 @3xl:block" />}
          <IconButton label="Edit" onClick={() => s.edit(a.id)}><Pencil size={16} /></IconButton>
          <IconLink label="Download WAV" href={`${url}&download=true`} download><Download size={16} /></IconLink>
          <IconButton label="Delete" onClick={() => s.confirm({
            title: `Delete ${a.name}?`, body: 'This deletes the sound and all its edited versions from this computer. Files you already exported stay where they are.', action: 'Delete',
            run: async () => { await api('/assets/delete', { ids: [a.id] }); s.bump() },
          })}><Trash2 size={16} /></IconButton>
          <Menu label="More actions" tip items={more} className="grid size-8 place-items-center rounded-ctl text-dim transition-colors hover:bg-hover hover:text-ink"><Ellipsis size={16} /></Menu>
          <Button size="sm" variant={loaded ? 'primary' : 'plain'} className="ml-1.5 max-@xl:ml-auto" icon={main.icon} onClick={main.run}>{main.label}</Button>
        </div>
      </div>
    </li>
  )
}

/** A generation that is waiting, running, or did not work out. */
export function JobCard({ job: j, dismissable }: { job: Job; dismissable?: boolean }) {
  const s = useStore(), name = j.params.name as string, live = isActive(j), bad = j.status === 'failed'
  const run = (f: () => Promise<unknown>) => async () => { try { await f() } catch (e) { s.notify((e as Error).message, true) } s.reloadJobs() }
  const results = j.result?.asset_ids ?? []
  return (
    <li data-module={MODULE_OF[j.kind]} data-state={live ? 'generating' : j.status} className={`card p-4 ${bad ? '!border-bad/40' : ''}`}>
      <div className="flex items-center gap-3.5">
        <ModuleIcon module={MODULE_OF[j.kind]} size={28} className={j.status === 'running' ? 'breathe' : live ? 'opacity-60' : ''} />
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{name}</p>
          <p className={`text-xs [overflow-wrap:anywhere] ${bad ? 'text-bad' : 'text-dim'}`}>{bad ? j.error : j.status === 'queued' ? 'Waiting in the queue' : j.status === 'cancelled' ? 'Cancelled' : j.message}</p></div>
        {j.status === 'running' && <span className="text-xs tabular-nums text-dim">{Math.round(j.progress * 100)}%</span>}
        {live && <Button size="sm" onClick={run(() => api(`/jobs/${j.id}/cancel`, {}))}>Cancel</Button>}
        {(bad || j.status === 'cancelled') && <Button size="sm" icon={<RotateCcw size={14} />} onClick={run(async () => { await retry(j); s.dismiss(j.id) })}>Try again</Button>}
        {bad && dismissable && <IconButton label="Hide this message" onClick={() => s.dismiss(j.id)}><X size={16} /></IconButton>}
        {j.status === 'done' && results.length > 0 && <Button size="sm" onClick={() => s.edit(results[0])}>Open</Button>}
      </div>
      {j.status === 'running' && <div className="mt-3"><Progress value={j.progress} label={`Progress of ${name}`} /></div>}
    </li>
  )
}
/** Active jobs of a kind, plus failures from the last hour that were not hidden. */
export function useKindJobs(kind: string) {
  const s = useStore()
  return s.jobs.filter(j => j.kind === kind && !j.params.line_id && (isActive(j) || (j.status === 'failed' && !s.dismissed.includes(j.id) && Date.now() / 1000 - j.created < 3600)))
}
