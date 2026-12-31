import { Repeat, Square, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, fileUrl, peaksUrl, SFX_CATEGORIES, time, useApi, type Asset } from './api'
import { PlayButton, playLoop, Position, stopLoop, useLoop, Waveform } from './player'
import { MODULE_OF } from './icons'
import { useStore } from './store'
import { Actions, Button, Dialog, ErrorNote, Field, IconButton, More, Range, Select, Switch } from './ui'

const CLEAN = { gain_db: 0, fade_in: 0, fade_out: 0, strip_silence: false, silence_db: -50, reverse: false, normalize: '', normalize_target: -1, loop_crossfade: 0, channels: '0', sample_rate: '0' }

export function Editor({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useStore()
  const { data: a, error: loadError, reload } = useApi<Asset>(`/assets/${id}`)
  const [base, setBase] = useState(''), [range, setRange] = useState<[number, number]>([0, 0]), [e, setE] = useState(CLEAN)
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const loop = useLoop()
  const current = base || a?.versions.at(-1)?.id || 'original'
  const v = a?.versions.find(x => x.id === current)
  const duration = v?.duration ?? a?.original_duration ?? 0
  useEffect(() => { setRange([0, duration]); setE(CLEAN) }, [current, duration])
  useEffect(() => stopLoop, [])
  if (!a) return <Dialog title="Edit sound" onClose={onClose}>{loadError ? <ErrorNote>{loadError.startsWith("No asset") ? "This sound has been deleted." : loadError}</ErrorNote> : <p className="text-dim">Loading</p>}</Dialog>

  const url = fileUrl(a, current), set = (p: Partial<typeof CLEAN>) => setE({ ...e, ...p })
  const trimmed = range[0] > 0.001 || range[1] < duration - 0.001
  const labels = [trimmed && 'Trim', e.strip_silence && 'Remove silence', e.reverse && 'Reverse', e.channels !== '0' && (e.channels === '1' ? 'Mono' : 'Stereo'), e.loop_crossfade > 0 && 'Loop',
    e.gain_db !== 0 && 'Gain', e.normalize && 'Normalise', (e.fade_in > 0 || e.fade_out > 0) && 'Fade', e.sample_rate !== '0' && 'Sample rate'].filter(Boolean) as string[]
  const apply = async () => {
    setBusy(true); setError('')
    try {
      const n = await api<Asset>(`/assets/${id}/edit`, {
        base: current, label: labels.join(', ').slice(0, 80), edits: {
          ...(trimmed && { trim_start: range[0], trim_end: Math.min(range[1], duration) }), strip_silence: e.strip_silence, silence_db: e.silence_db, reverse: e.reverse,
          gain_db: e.gain_db, fade_in: e.fade_in, fade_out: e.fade_out, channels: +e.channels || null, sample_rate: +e.sample_rate || null,
          loop_crossfade: e.loop_crossfade || null, ...(e.normalize && { normalize: e.normalize, normalize_target: e.normalize_target }),
        },
      })
      await reload(); setBase(n.versions.at(-1)!.id); s.bump()
    } catch (x) { setError((x as Error).message) }
    setBusy(false)
  }
  const patch = async (p: object) => { try { await api('/assets', { ids: [id], ...p }, 'PATCH'); await reload(); s.bump() } catch (x) { setError((x as Error).message) } }
  const num = (i: 0 | 1) => (
    <input aria-label={i ? 'Trim end in seconds' : 'Trim start in seconds'} type="number" step={0.01} min={0} max={duration} className="field !w-24 tabular-nums" value={+range[i].toFixed(2)}
      onChange={ev => { const x = Math.min(duration, Math.max(0, +ev.target.value)); if (i ? x > range[0] : x < range[1]) setRange(i ? [range[0], x] : [x, range[1]]) }} />
  )
  const section = 'space-y-4 rounded-card border border-line p-4'
  return (
    <Dialog title={a.name} module={MODULE_OF[a.kind]} onClose={onClose} wide>
      <div className="rounded-card border border-line bg-well p-4">
        <Waveform url={url} peaks={peaksUrl(a, current)} duration={duration} height={132} label={a.name} selection={range} onSelect={setRange} />
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
          <PlayButton url={url} label={a.name} /><Position url={url} duration={duration} />
          <Button icon={loop === url ? <Square size={14} /> : <Repeat size={15} />} aria-pressed={loop === url} onClick={() => loop === url ? stopLoop() : playLoop(url).catch(x => setError(x.message))}>{loop === url ? 'Stop loop' : 'Play as loop'}</Button>
          <span className="ml-auto flex items-center gap-2 text-dim max-sm:ml-0">Trim {num(0)} to {num(1)} s</span>
        </div>
      </div>
      <div className="grid items-start gap-4 md:grid-cols-3">
        <section className={section}><h3 className="font-semibold">Volume and fades</h3>
          <Range label="Gain" value={e.gain_db} min={-24} max={24} step={0.5} unit="dB" onChange={x => set({ gain_db: x })} />
          <Range label="Fade in" value={e.fade_in} min={0} max={Math.min(10, +duration.toFixed(1))} step={0.05} unit="s" onChange={x => set({ fade_in: x })} />
          <Range label="Fade out" value={e.fade_out} min={0} max={Math.min(10, +duration.toFixed(1))} step={0.05} unit="s" onChange={x => set({ fade_out: x })} />
        </section>
        <section className={section}><h3 className="font-semibold">Level and loop</h3>
          <Field label="Normalise"><Select value={e.normalize} onChange={x => set({ normalize: x, normalize_target: x === 'loudness' ? -16 : -1 })} options={[['', 'Off'], ['peak', 'Peak level'], ['loudness', 'Loudness']]} /></Field>
          {e.normalize && <Range label="Target" value={e.normalize_target} min={-40} max={0} step={0.5} unit={e.normalize === 'peak' ? 'dBFS' : 'LUFS'} onChange={x => set({ normalize_target: x })} />}
          <Range label="Loop crossfade" value={e.loop_crossfade} min={0} max={Math.max(0, Math.min(10, +(duration / 2 - 0.1).toFixed(1)))} step={0.05} unit="s" onChange={x => set({ loop_crossfade: x })} help="Blends the end into the start. The sound gets shorter by this much." />
        </section>
        <section className={section}><h3 className="font-semibold">Clean up</h3>
          <Switch label="Remove silence at the ends" checked={e.strip_silence} onChange={x => set({ strip_silence: x })} />
          {e.strip_silence && <Range label="Silence is below" value={e.silence_db} min={-80} max={-20} step={1} unit="dB" onChange={x => set({ silence_db: x })} />}
          <Switch label="Reverse" checked={e.reverse} onChange={x => set({ reverse: x })} />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Channels"><Select value={e.channels} onChange={x => set({ channels: x })} options={[['0', 'Keep'], ['1', 'Mono'], ['2', 'Stereo']]} /></Field>
            <Field label="Sample rate"><Select value={e.sample_rate} onChange={x => set({ sample_rate: x })} options={[['0', 'Keep'], ['22050', '22.05 kHz'], ['32000', '32 kHz'], ['44100', '44.1 kHz'], ['48000', '48 kHz']]} /></Field>
          </div>
        </section>
      </div>
      <section><h3 className="mb-2 font-semibold">Versions</h3>
        <ul className="space-y-1">
          {[{ id: 'original', label: 'Original', duration: a.original_duration }, ...a.versions].map(x => (
            <li key={x.id} className="flex items-center gap-1">
              <button type="button" aria-pressed={x.id === current} onClick={() => setBase(x.id)} className={`flex min-w-0 flex-1 items-center justify-between gap-3 rounded-ctl px-3 py-2 text-left transition-colors ${x.id === current ? 'bg-accent/15 font-medium' : 'text-dim hover:bg-raised hover:text-ink'}`}><span className="truncate">{x.label}</span><span className="tabular-nums">{time(x.duration)}</span></button>
              {x.id !== 'original' && <IconButton label={`Delete version ${x.label}`} onClick={() => s.confirm({ title: 'Delete this version?', body: `"${x.label}" will be deleted. The original and other versions stay.`, action: 'Delete', run: async () => { await api(`/assets/${id}/versions/${x.id}`, undefined, 'DELETE'); setBase(''); await reload(); s.bump() } })}><Trash2 size={16} /></IconButton>}
            </li>
          ))}
        </ul></section>
      <More label="Name, category and details"><Details key={a.id} asset={a} patch={patch} format={`${((v ?? a).sample_rate / 1000).toFixed(1)} kHz, ${(v ?? a).channels === 1 ? 'mono' : 'stereo'}`} /></More>
      <ErrorNote>{error}</ErrorNote>
      <Actions>
        <p className="mr-auto text-xs text-dim">{labels.length ? labels.join(', ') : 'The original is never changed.'}</p>
        <Button variant="quiet" disabled={!labels.length} onClick={() => { setE(CLEAN); setRange([0, duration]) }}>Reset</Button>
        <Button onClick={() => s.exportSounds([a])}>Export</Button>
        <Button variant="primary" disabled={!labels.length || busy} onClick={apply}>{busy ? 'Applying' : 'Apply as new version'}</Button>
      </Actions>
    </Dialog>
  )
}

function Details({ asset: a, patch, format }: { asset: Asset; patch: (p: object) => Promise<void>; format: string }) {
  const s = useStore()
  const model = s.models.find(m => m.id === a.model_id)?.name ?? a.model_id
  const text = (label: string, value: string, save: (v: string) => void) => (
    <Field label={label}><input className="field" defaultValue={value} onBlur={e => e.target.value.trim() !== value && save(e.target.value.trim())} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} /></Field>
  )
  return (
    <div className="space-y-4">
      {text('Name', a.name, v => v && patch({ name: v }))}
      <div className="grid grid-cols-2 gap-3">
        {a.kind === 'sfx' ? <Field label="Category"><Select value={a.category} onChange={v => patch({ category: v })} options={[['', 'None'], ...SFX_CATEGORIES]} /></Field> : text('Category', a.category, v => patch({ category: v }))}
        {text('Folder', a.folder, v => patch({ folder: v }))}
        {text('Tags, separated by commas', a.tags.join(', '), v => patch({ tags: v.split(',').map(t => t.trim()).filter(Boolean) }))}
        <Field label="Project"><Select value={a.project_id ?? ''} onChange={v => patch({ project_id: v || null })} options={[['', 'None'], ...s.projects.map(p => [p.id, p.name] as [string, string])]} /></Field>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs leading-relaxed text-dim">
        {[['Description', a.prompt], ['Format', format], ['Model', model], ['Seed', a.seed], ['Created', new Date(a.created * 1000).toLocaleString()], ['Licence', a.license],
          ['Settings', Object.entries(a.params.params ?? {}).map(([k, v]) => `${k} ${v}`).join(', ')],
          ['Level', a.params.level_db ? `${a.params.level_db > 0 ? 'Raised' : 'Lowered'} by ${Math.abs(a.params.level_db)} dB, the model output was too ${a.params.level_db > 0 ? 'quiet' : 'loud'}` : null], ['File', a.current_path]]
          .filter(([, v]) => v != null && v !== '').map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd className="break-words text-ink [overflow-wrap:anywhere]">{v}</dd></div>)}
      </dl>
    </div>
  )
}
