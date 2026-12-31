import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { api, fit, SFX_CATEGORIES, useApi, type Asset, type Params } from '../api'
import { useDraft } from '../drafts'
import { LayerMixer } from '../LayerMixer'
import { ModelMissing, ModelPicker } from '../ModelPicker'
import { AMBIENCE_PRESETS, MUSIC_PRESETS, SFX_IDEAS } from '../presets'
import { JobCard, SoundCard, useKindJobs } from '../SoundCard'
import { useModel, useStore } from '../store'
import { Button, Chips, Empty, ErrorNote, Field, Group, Heading, More, Page, ParamControls, Range, Segmented, Select, Split, Stepper, Switch } from '../ui'

type SoundKind = 'sfx' | 'music' | 'ambience'
const TITLE = { sfx: 'Sound Effects', music: 'Music', ambience: 'Ambience' }
const START = { sfx: 3, music: 45, ambience: 30 }
const EMPTY = { sfx: ['Make your first effect', 'Describe a hit, a step, or a spell. Variations keep repeated sounds from getting dull.'], music: ['Write a theme with words', 'Pick a starting point or describe the mood, tempo and instruments.'], ambience: ['Fill the background', 'Describe a place. Turn on the loop and it plays without a seam.'] }
const blank = (kind: SoundKind) => ({
  prompt: '', negative: '', duration: START[kind], variations: kind === 'sfx' ? 3 : 1, seed: '', name: '', category: kind === 'sfx' ? 'Combat' : '', params: {} as Params, paramsFor: '',
  loop: kind === 'ambience', crossfade: 2, genre: '', mood: '', instruments: '', preset: '',
})
type Form = ReturnType<typeof blank>

export function Sound({ kind }: { kind: SoundKind }) {
  const [tab, setTab] = useDraft<'generate' | 'mix'>('ambience-tab', 'generate')
  return (
    <Page title={TITLE[kind]} module={kind} actions={kind === 'ambience' && <Segmented label="View" value={tab} onChange={setTab} options={[['generate', 'Generate'], ['mix', 'Layer mixer']]} />}>
      {kind === 'ambience' && tab === 'mix' ? <LayerMixer /> : <Generator kind={kind} />}
    </Page>
  )
}

function Generator({ kind }: { kind: SoundKind }) {
  const s = useStore(), pick = useModel(kind), m = pick.model
  const [f, setF] = useDraft<Form>('sound-' + kind, blank(kind)), [filter, setFilter] = useDraft('history-' + kind, ''), [error, setError] = useState('')
  const set = (p: Partial<Form>) => setF(o => ({ ...o, ...p }))
  const history = useApi<Asset[]>(`/assets?kind=${kind}&saved=all&limit=60&category=${filter}`, s.version), sounds = history.data ?? [], jobs = useKindJobs(kind)

  // Genre, mood and instruments are words for the model, not separate controls, so the final prompt is always shown.
  const prompt = kind === 'music' ? [f.prompt, f.genre, f.mood, f.instruments].map(x => x.trim()).filter(Boolean).join(', ') : f.prompt.trim()
  const maxLen = m ? m.max_seconds - (f.loop ? f.crossfade : 0) : 120, longest = kind === 'sfx' ? Math.min(30, maxLen) : maxLen, duration = Math.max(m?.min_seconds ?? 0, Math.min(f.duration, longest))
  // Settings belong to one model: 8 steps are right for one and far too few for another.
  const params = f.paramsFor === m?.id ? fit(m, f.params) : {}
  const guidance = params.cfg_scale ?? m?.params.find(p => p.key === 'cfg_scale')?.default ?? 1
  const generate = async () => {
    if (!m || prompt.length < 2) return
    setError('')
    try {
      await api(`/generate/${kind}`, {
        model_id: m.id, project_id: s.project?.id ?? null, name: f.name || null, category: f.category, prompt, negative_prompt: m.negative_prompt ? f.negative : '', duration,
        variations: f.variations, seed: f.seed === '' ? null : +f.seed, params, loop: f.loop, loop_crossfade: f.crossfade,
      })
      s.reloadJobs()
    } catch (e) { setError((e as Error).message) }
  }
  const reuse = (a: Asset) => {
    const p = a.params
    if (!p.prompt) return s.notify('This sound was mixed from others, so there are no settings to copy.')
    pick.choose(a.model_id)
    set({ prompt: p.prompt, genre: '', mood: '', instruments: '', preset: '', negative: p.negative_prompt ?? '', duration: p.duration, seed: String(a.seed ?? ''), variations: 1, name: '', category: a.category, params: p.params ?? {}, paramsFor: a.model_id, loop: !!p.loop, crossfade: p.loop_crossfade ?? 2 })
    s.notify('Settings copied to the form, including the seed')
  }
  const presets = kind === 'music' ? MUSIC_PRESETS : AMBIENCE_PRESETS, example = kind === 'sfx' ? SFX_IDEAS[f.category] ?? SFX_IDEAS.Combat : ''
  return (
    <Split onSubmit={generate} footer={<><ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3"><Stepper label="Variations" value={f.variations} min={1} max={8} onChange={variations => set({ variations })} />
        <Button type="submit" variant="primary" size="lg" className="flex-1" icon={<Sparkles size={17} />} disabled={!m || prompt.length < 2}>Generate</Button></div></>}
      side={<>
        <ModelMissing pick={pick} />
        {kind === 'sfx' ? <Group label="Category"><Chips label="Category" value={f.category} onChange={category => set({ category })} options={SFX_CATEGORIES.map(c => [c, c] as const)} /></Group>
          : <Group label="Start from"><Chips label="Start from" value={f.preset} onChange={v => { const p = presets.find(x => x.name === v); set(p && f.preset !== v ? { genre: '', mood: '', instruments: '', ...p, name: '', preset: v } : { preset: '' }) }} options={presets.map(p => [p.name, p.name] as const)} /></Group>}
        <div><Field label="Description">
          <textarea className="field min-h-28 resize-y text-[15px] leading-relaxed" value={f.prompt} onChange={e => set({ prompt: e.target.value })}
            placeholder={example || (kind === 'music' ? 'Calm harbour town at sunrise, 80 BPM' : 'Windy mountain pass, distant eagles')} /></Field>
          {example && !f.prompt && <button type="button" className="link mt-1.5 text-[13px]" onClick={() => set({ prompt: example })}>Use this example</button>}</div>
        {kind === 'music' && <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Genre"><input className="field" value={f.genre} placeholder="Folk" onChange={e => set({ genre: e.target.value })} /></Field>
            <Field label="Mood"><input className="field" value={f.mood} placeholder="Warm, hopeful" onChange={e => set({ mood: e.target.value })} /></Field>
          </div>
          <Field label="Instruments" hint="These words guide the model. They are not exact controls."><input className="field" value={f.instruments} placeholder="Lute, recorder, hand drum" onChange={e => set({ instruments: e.target.value })} /></Field>
        </div>}
        <Range label="Duration" value={duration} min={m?.min_seconds ?? 0.5} max={longest} step={0.5} unit="s" onChange={v => set({ duration: v })} />
        <div className="space-y-3"><Switch label="Seamless loop" checked={f.loop} onChange={loop => set({ loop })} />
          {f.loop && <Range label="Loop crossfade" value={f.crossfade} min={0.1} max={Math.max(.1, +Math.min(10, duration - 0.1).toFixed(1))} step={0.1} unit="s" onChange={v => set({ crossfade: v })}
            help={kind === 'music' ? 'Blends the end into the start. It does not align beats, so check the loop in the editor.' : 'Blends the end into the start.'} />}</div>
        <More label="Advanced Settings" id={kind}>
          <ModelPicker pick={pick} />
          <Field label="File name"><input className="field" maxLength={90} value={f.name} onChange={e => set({ name: e.target.value })} placeholder="Made from the description" /></Field>
          <Field label="Seed" hint="The same seed and settings give the same sound."><input className="field" type="number" min={0} max={2147483637} value={f.seed} onChange={e => set({ seed: e.target.value })} placeholder="Random" /></Field>
          {m && <ParamControls specs={m.params} values={params} onChange={params => set({ params, paramsFor: m.id })} />}
          {m?.negative_prompt && <Field label="Keep out of the sound" hint={guidance > 1 ? undefined : 'Raise Prompt guidance above 1 to use this. 3 is a good start.'}><input className="field disabled:opacity-50" disabled={guidance <= 1 && !f.negative} value={f.negative} onChange={e => set({ negative: e.target.value })} placeholder="Music, voices" /></Field>}
          {prompt !== f.prompt.trim() && <p className="text-xs text-dim">Sent to the model: <span className="text-ink">{prompt}</span></p>}
          <Button size="sm" onClick={() => setF(blank(kind))}>Clear the whole form</Button>
        </More>
      </>}>
      <Heading actions={kind === 'sfx' && (sounds.length > 0 || filter) && <div className="w-44"><Select aria-label="Filter history by category" value={filter} onChange={setFilter} options={[['', 'All categories'], ...SFX_CATEGORIES]} /></div>}>History</Heading>
      <ErrorNote>{history.error}</ErrorNote>
      <ul className="space-y-3">{jobs.map(j => <JobCard key={j.id} job={j} dismissable />)}{sounds.map(a => <SoundCard key={a.id} asset={a} reuse={reuse} />)}</ul>
      {history.data && !sounds.length && !jobs.length && (filter ? <Empty title={`No sounds in ${filter}`} actions={<Button onClick={() => setFilter('')}>Show all categories</Button>} />
        : <Empty module={kind} title={EMPTY[kind][0]}>{EMPTY[kind][1]}</Empty>)}
    </Split>
  )
}
