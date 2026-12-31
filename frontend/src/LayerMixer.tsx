import { Layers, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, fileUrl, KINDS, peaksUrl, time, useApi, type Asset } from './api'
import { useDraft } from './drafts'
import { MODULE_OF } from './icons'
import { PlayButton, Waveform } from './player'
import { SoundCard } from './SoundCard'
import { useStore } from './store'
import { Button, Empty, ErrorNote, Field, Heading, IconButton, Range, Split, Switch } from './ui'

interface Layer { key: number; asset: Asset; gain_db: number; offset: number; loop: boolean }
const START = { layers: [] as Layer[], name: 'ambience_mix', duration: 60, cross: 2, result: '' }
export function LayerMixer() {
  const s = useStore(), [f, setF] = useDraft('mixer', START), { layers, duration } = f
  const [q, setQ] = useDraft('mixer-search', ''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const found = useApi<Asset[]>(`/assets?saved=all&limit=40&q=${encodeURIComponent(q)}`, s.version)
  const made = useApi<Asset>(f.result ? `/assets/${f.result}` : null, s.version), usable = found.data?.filter(a => a.kind !== 'voice-design') ?? []
  const set = (p: Partial<typeof START>) => setF(o => ({ ...o, ...p })), change = (key: number, p: Partial<Layer>) => set({ layers: layers.map(l => l.key === key ? { ...l, ...p } : l) })
  const add = (asset: Asset) => set({ layers: [...layers, { key: Date.now(), asset, gain_db: 0, offset: 0, loop: asset.kind !== 'speech' && asset.kind !== 'sfx' }] })
  const render = async () => {
    setBusy(true); setError('')
    try {
      const a = await api<Asset>('/audio/mix', { name: f.name, project_id: s.project?.id ?? null, duration, loop_crossfade: Math.min(f.cross, duration / 2), layers: layers.map(l => ({ asset_id: l.asset.id, gain_db: l.gain_db, offset: Math.min(l.offset, duration), loop: l.loop })) })
      set({ result: a.id }); s.bump()
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  return (
    <Split onSubmit={() => layers.length && f.name.trim() && !busy && render()} footer={<><ErrorNote>{error}</ErrorNote><Button type="submit" variant="primary" size="lg" className="w-full" icon={<Layers size={17} />} disabled={busy || !layers.length || !f.name.trim()}>{busy ? 'Mixing' : 'Render the mix'}</Button></>} side={<>
      <Field label="Name"><input className="field" value={f.name} maxLength={100} onChange={e => set({ name: e.target.value })} /></Field>
      <Range label="Length" unit="s" value={duration} min={5} max={600} step={5} onChange={v => set({ duration: v })} />
      <Range label="Loop crossfade" unit="s" value={Math.min(f.cross, duration / 2)} min={0} max={Math.min(10, duration / 2)} step={0.5} onChange={cross => set({ cross })} help="0 leaves the ends as they are." />
      <div><Field label="Add sounds"><input className="field" type="search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && e.preventDefault()} placeholder="Search your sounds" /></Field>
        <ul className="mt-2">{usable.map(a => (
          <li key={a.id} data-module={MODULE_OF[a.kind]} className="-mx-2 flex items-center gap-3 rounded-ctl px-2 py-1.5 hover:bg-raised"><PlayButton small url={fileUrl(a)} label={a.name} />
            <div className="min-w-0 flex-1"><p className="truncate">{a.name}</p><p className="text-xs text-dim">{KINDS[a.kind]}, {time(a.duration)}</p></div>
            <IconButton label={`Add ${a.name} as a layer`} disabled={layers.length >= 12} onClick={() => add(a)}><Plus size={17} /></IconButton></li>
        ))}</ul>
        {found.data && !usable.length && <p className="mt-3 text-dim">No sounds match.</p>}</div>
    </>}>
      {made.data && <section className="mb-8"><Heading>Finished mix</Heading><ul><SoundCard asset={made.data} /></ul></section>}
      {!layers.length ? <Empty module="ambience" title="Build a soundscape from layers">Add a base such as wind or rain, then place details such as an owl or thunder on top.</Empty> : <>
        <Heading actions={<span className="text-xs text-dim">{layers.length} of 12</span>}>Layers</Heading>
        <ul className="space-y-3">{layers.map(l => (
          <li key={l.key} data-module={MODULE_OF[l.asset.kind]} className="card space-y-3 p-4">
            <div className="flex items-center gap-3.5"><PlayButton small url={fileUrl(l.asset)} label={l.asset.name} /><span className="w-36 shrink-0 truncate font-semibold max-sm:w-auto max-sm:flex-1">{l.asset.name}</span>
              <div className="min-w-0 flex-1 max-sm:hidden"><Waveform url={fileUrl(l.asset)} peaks={peaksUrl(l.asset)} duration={l.asset.duration} height={32} label={l.asset.name} /></div>
              <IconButton label={`Remove ${l.asset.name}`} onClick={() => set({ layers: layers.filter(x => x.key !== l.key) })}><Trash2 size={16} /></IconButton></div>
            <div className="grid items-start gap-x-8 gap-y-3 sm:grid-cols-[1fr_1fr_auto]">
              <Range label="Level" unit="dB" value={l.gain_db} min={-40} max={12} step={0.5} onChange={v => change(l.key, { gain_db: v })} />
              <Range label="Starts at" unit="s" value={Math.min(l.offset, duration)} min={0} max={duration} step={0.5} onChange={v => change(l.key, { offset: v })} />
              <Switch label="Repeat" checked={l.loop} onChange={loop => change(l.key, { loop })} /></div>
          </li>
        ))}</ul>
      </>}
    </Split>
  )
}
