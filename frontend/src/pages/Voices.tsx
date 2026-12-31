import { AudioLines, Copy, Ellipsis, FileAudio, Mic, Pencil, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, fit, time, useApi, type Asset, type Model, type Params, type Profile, type Voice } from '../api'
import { AvatarButton, NO_AVATAR, saveAvatar, type AvatarDraft } from '../avatars'
import { useDraft } from '../drafts'
import { ModelMissing, ModelPicker } from '../ModelPicker'
import { PlayButton, Position, Waveform } from '../player'
import { JobCard, SoundCard, useKindJobs } from '../SoundCard'
import { isActive, useModel, useStore } from '../store'
import { Actions, Button, Check, Dialog, Empty, ErrorNote, Field, Heading, IconButton, Menu, More, Page, ParamControls, Segmented, Select, Split, Stepper, TagInput } from '../ui'

const EMPTY: Profile = { description: '', gender: '', age: '', language: 'en', tone: '', style: '', pitch: '', speed: '', emotion: '' }
const SAMPLE: Record<string, string> = {
  en: 'Come in, come in! The road is long and the night is cold. Sit by the fire, and tell me what brings you here.',
  pl: 'Wejdź, wejdź! Droga jest długa, a noc zimna. Usiądź przy ogniu i opowiedz mi, co cię tu sprowadza.',
  de: 'Kommt herein, kommt herein! Der Weg ist lang und die Nacht ist kalt. Setzt euch ans Feuer und erzählt mir, was euch herführt.',
  fr: 'Entrez, entrez ! La route est longue et la nuit est froide. Asseyez-vous près du feu et dites-moi ce qui vous amène.',
  es: '¡Pasad, pasad! El camino es largo y la noche es fría. Sentaos junto al fuego y contadme qué os trae por aquí.',
  it: 'Entrate, entrate! La strada è lunga e la notte è fredda. Sedetevi accanto al fuoco e ditemi cosa vi porta qui.',
}
const STYLES = ['Storyteller', 'Conversational', 'Commanding', 'Whispering', 'Theatrical', 'Hesitant', 'Formal', 'Sarcastic']
const TRAITS = ['Friendly', 'Confident', 'Wise', 'Menacing', 'Weary', 'Cheerful', 'Mysterious', 'Nervous', 'Noble']
const GENDERS: [string, string][] = [['', 'Not set'], ['Male voice', 'Male'], ['Female voice', 'Female'], ['Androgynous voice', 'Androgynous']]

/** The model reads one description, so the fields are joined into plain sentences the user can see. */
const compose = (p: Profile) => [
  p.description.trim().replace(/\.$/, ''), [p.gender, p.age && `aged ${p.age}`].filter(Boolean).join(', '),
  p.tone && `Tone: ${p.tone}`, p.style && `Speaking style: ${p.style}`, p.pitch && `Pitch: ${p.pitch}`, p.speed && `Speed: ${p.speed}`, p.emotion && `Character: ${p.emotion}`,
].filter(Boolean).join('. ')

const allLanguages = (models: Model[]) => {
  const all = Object.entries(Object.assign({}, ...models.map(m => m.languages ?? {})) as Record<string, string>)
  return Object.fromEntries(all.length ? all.sort((a, b) => a[1].localeCompare(b[1])) : [['en', 'English']])
}

type Set = (p: Partial<Profile>) => void
function Character({ p, set }: { p: Profile; set: Set }) {
  return <>
    <Field label="Description"><textarea className="field min-h-24 resize-y" value={p.description} onChange={e => set({ description: e.target.value })} placeholder="A burly blacksmith with a deep, gravelly, warm voice" /></Field>
    <TagInput label="Speaking style" value={p.style} onChange={style => set({ style })} ideas={STYLES} placeholder="How they talk" />
    <TagInput label="Character" value={p.emotion} onChange={emotion => set({ emotion })} ideas={TRAITS} placeholder="How they come across" />
  </>
}
function Physical({ p, set }: { p: Profile; set: Set }) {
  const text = (k: 'age' | 'pitch' | 'speed' | 'tone', label: string, placeholder: string) => <Field label={label}><input className="field" value={p[k]} placeholder={placeholder} onChange={e => set({ [k]: e.target.value })} /></Field>
  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
      <Field label="Gender"><Select value={p.gender} onChange={gender => set({ gender })} options={GENDERS.some(g => g[0] === p.gender) ? GENDERS : [...GENDERS, [p.gender, p.gender]]} /></Field>
      {text('age', 'Age', '50s')}{text('pitch', 'Pitch', 'Low')}{text('speed', 'Speed', 'Slow')}<div className="col-span-2">{text('tone', 'Tone', 'Gravelly')}</div>
    </div>
  )
}

const START = { name: '', profile: EMPTY, text: '', takes: 2, params: {} as Params, seed: '', avatar: NO_AVATAR }
function Designer({ onSaved }: { onSaved: () => void }) {
  const s = useStore(), pick = useModel('voice-design'), m = pick.model
  const [f, setF] = useDraft('voice', START), p = f.profile
  const [error, setError] = useState(''), [saving, setSaving] = useState<Asset>()
  const set = (v: Partial<typeof START>) => setF(o => ({ ...o, ...v })), setP: Set = v => setF(o => ({ ...o, profile: { ...o.profile, ...v } }))
  const previews = useApi<Asset[]>('/assets?kind=voice-design&saved=all&limit=20', s.version), jobs = useKindJobs('voice-design')
  // Every language any installed model can do is offered; picking one switches to a model that speaks it.
  const langs = allLanguages(pick.installed), speaks = !m || p.language in (m.languages ?? {})
  const setLanguage = (language: string) => { setP({ language }); const next = m && !(language in (m.languages ?? {})) && pick.installed.find(x => language in (x.languages ?? {})); if (next) pick.choose(next.id) }
  const instruct = compose(p), sample = f.text || SAMPLE[p.language] || ''
  const missing = instruct.length < 5 ? 'Describe the voice to begin.' : sample.length < 10 ? 'Write a sample text of at least 10 characters.' : !speaks ? `${m.name} does not speak this language. Choose another model or language.` : ''
  const generate = async () => {
    if (!m || missing) return
    setError('')
    try {
      await api('/generate/voice-design', { model_id: m.id, project_id: s.project?.id ?? null, name: f.name || 'voice', text: sample, language: p.language, instruct, variations: f.takes, seed: f.seed === '' ? null : +f.seed, params: fit(m, f.params) })
      s.reloadJobs()
    } catch (e) { setError((e as Error).message) }
  }
  const save = async (a: Asset, name: string, avatar: AvatarDraft) => {
    const v = await api<Voice>('/voices', { name, asset_id: a.id, project_id: s.project?.id ?? null, profile: { ...(a.params.instruct === instruct ? p : { ...EMPTY, description: a.params.instruct }), language: a.params.language } })
    let note = `${name} saved as a voice`, bad = false
    try { await saveAvatar(v.id, avatar) } catch (e) { note += `, but not the avatar: ${(e as Error).message}`; bad = true }
    s.notify(note, bad); onSaved()
  }
  const reuse = (a: Asset) => {
    pick.choose(a.model_id)
    set({ text: a.params.text, seed: String(a.seed ?? ''), params: a.params.params ?? {}, profile: { ...EMPTY, description: a.params.instruct, language: a.params.language }, takes: 1 })
    s.notify('Settings copied to the form, including the seed')
  }
  const waiting = jobs.some(isActive)
  return (
    <Split onSubmit={generate} footer={<><ErrorNote>{error}</ErrorNote>
      <div className="flex gap-3"><Stepper label="Takes" value={f.takes} min={1} max={4} onChange={takes => set({ takes })} />
        <Button type="submit" variant="primary" size="lg" className="flex-1" icon={<Sparkles size={17} />} disabled={!m || !!missing}>Generate previews</Button></div>
      {m && missing && <p className="text-xs text-dim">{missing}</p>}</>}
      side={<>
        <ModelMissing pick={pick} />
        <div className="flex items-end gap-4"><AvatarButton name={f.name} value={f.avatar} onSave={avatar => set({ avatar })} />
          <div className="flex-1"><Field label="Voice name"><input className="field" value={f.name} maxLength={90} onChange={e => set({ name: e.target.value })} placeholder="Blacksmith" /></Field></div></div>
        <Character p={p} set={setP} />
        <Field label="Sample text" hint="Two or three natural sentences work best. The take you keep sets the sound of every later line."><textarea className="field min-h-20 resize-y" value={f.text} maxLength={600} onChange={e => set({ text: e.target.value })} placeholder={SAMPLE[p.language] ?? 'Write a few sentences in the chosen language'} /></Field>
        <Field label="Language" hint={m && speaks ? `Spoken by ${m.name}.` : undefined}><Select value={p.language} onChange={setLanguage} options={Object.entries(langs)} /></Field>
        <More label="Advanced Settings" id="voice">
          <Physical p={p} set={setP} />
          <ModelPicker pick={pick} />
          <Field label="Seed" hint="The same seed and settings give the same take."><input type="number" min={0} max={2147483637} className="field" value={f.seed} onChange={e => set({ seed: e.target.value })} placeholder="Random" /></Field>
          {m && <ParamControls specs={m.params} values={fit(m, f.params)} onChange={params => set({ params })} />}
          <p className="text-xs text-dim">Sent to the model: <span className="text-ink">{instruct || 'nothing yet'}</span></p>
          <Button size="sm" onClick={() => setF(START)}>Clear the whole form</Button>
        </More>
      </>}>
      <Heading>Previews</Heading><ErrorNote>{previews.error}</ErrorNote>
      <ul className="space-y-3">{jobs.map(j => <JobCard key={j.id} job={j} dismissable />)}{previews.data?.map(a => <SoundCard key={a.id} asset={a} reuse={reuse} primary={{ label: 'Use as voice', icon: <Mic size={15} />, run: () => setSaving(a) }} />)}</ul>
      {previews.data?.length === 0 && !waiting && <Empty module="voices" title="Describe someone to hear them" actions={<Button onClick={() => set({ name: 'Blacksmith', profile: { ...EMPTY, description: 'A burly blacksmith with a deep, gravelly, warm voice', style: 'Storyteller', emotion: 'Friendly, Confident' } })}>Fill in an example</Button>}>Generate a few takes, keep the one that fits, and use it in every line of dialogue.</Empty>}
      {saving && <SaveVoice name={f.name || saving.name} avatar={f.avatar} onClose={() => setSaving(undefined)} onSave={(n, a) => save(saving, n, a)} />}
    </Split>
  )
}

function SaveVoice({ name, avatar, onSave, onClose }: { name: string; avatar: AvatarDraft; onSave: (n: string, a: AvatarDraft) => Promise<void>; onClose: () => void }) {
  const [n, setN] = useState(name), [a, setA] = useState(avatar), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  return (
    <Dialog title="Save as voice" onClose={onClose}><form className="space-y-5" onSubmit={async e => { e.preventDefault(); setBusy(true); try { await onSave(n.trim(), a); onClose() } catch (x) { setError((x as Error).message); setBusy(false) } }}>
      <div className="flex items-end gap-4"><AvatarButton name={n} value={a} onSave={setA} /><div className="flex-1"><Field label="Voice name"><input className="field" autoFocus required maxLength={100} value={n} onChange={e => setN(e.target.value)} /></Field></div></div>
      <ErrorNote>{error}</ErrorNote>
      <Actions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={busy}>Save voice</Button></Actions></form></Dialog>
  )
}

function Upload({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const s = useStore(), langs = allLanguages(s.models.filter(m => m.kinds.includes('speech')))
  const [file, setFile] = useState<File>(), [name, setName] = useState(''), [avatar, setAvatar] = useState(NO_AVATAR), [text, setText] = useState(''), [lang, setLang] = useState('en'), [ok, setOk] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const save = async () => {
    const f = new FormData()
    f.set('file', file!); f.set('name', name); f.set('consent', String(ok)); f.set('reference_text', text); f.set('profile', JSON.stringify({ ...EMPTY, language: lang }))
    if (s.project) f.set('project_id', s.project.id)
    setBusy(true); setError('')
    try {
      const v = await api<Voice>('/voices/upload', f)
      await saveAvatar(v.id, avatar).catch(e => s.notify(`The voice was saved, but not its avatar: ${e.message}`, true))
      onSaved(); onClose()
    } catch (e) { setError((e as Error).message); setBusy(false) }
  }
  return (
    <Dialog title="Voice from a recording" onClose={onClose}><form className="space-y-5" onSubmit={e => { e.preventDefault(); save() }}>
      <Field label="Recording" hint="3 to 30 seconds of one person, clear and without music. Longer files are cut at 30 seconds."><input type="file" accept="audio/*" required className="field file" onChange={e => setFile(e.target.files?.[0])} /></Field>
      <div className="flex items-end gap-4"><AvatarButton name={name} value={avatar} onSave={setAvatar} /><div className="flex-1"><Field label="Voice name"><input className="field" required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></Field></div></div>
      <Field label="Language"><Select value={lang} onChange={setLang} options={Object.entries(langs)} /></Field>
      <Field label="What the recording says" aside="Optional" hint="An exact transcript helps VoxCPM2 and Qwen3-TTS match the voice. Leave it empty for recordings over 30 seconds."><textarea className="field min-h-16" value={text} onChange={e => setText(e.target.value)} /></Field>
      <Check label="This is my voice, or I have the speaker's permission to use it" checked={ok} onChange={setOk} />
      <ErrorNote>{error}</ErrorNote>
      <Actions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={!file || !ok || busy}>{busy ? 'Saving' : 'Save voice'}</Button></Actions>
    </form></Dialog>
  )
}

const pictureUrl = (v: Voice) => v.avatar?.image && `/api/voices/${v.id}/avatar?v=${v.avatar.image}`
function EditVoice({ voice, onClose, onSaved }: { voice: Voice; onClose: () => void; onSaved: () => void }) {
  const s = useStore(), speech = s.models.filter(m => m.kinds.includes('speech'))
  const [name, setName] = useState(voice.name), [avatar, setAvatar] = useState<AvatarDraft>(voice.avatar ?? NO_AVATAR), [p, setP] = useState(voice.profile), [params, setParams] = useState(voice.params), [project, setProject] = useState(voice.project_id ?? ''), [error, setError] = useState('')
  const langs = allLanguages(speech), set: Set = v => setP({ ...p, ...v })
  const save = async () => {
    try {
      await api(`/voices/${voice.id}`, { name, project_id: project || null, profile: p, params }, 'PUT')
      if (avatar !== (voice.avatar ?? NO_AVATAR)) await saveAvatar(voice.id, avatar, voice.avatar)
      onSaved(); onClose()
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <Dialog title={`Edit ${voice.name}`} onClose={onClose}><form className="space-y-5" onSubmit={e => { e.preventDefault(); save() }}>
      <div className="flex items-end gap-4"><AvatarButton name={name} value={avatar} url={pictureUrl(voice)} onSave={setAvatar} /><div className="flex-1"><Field label="Voice name"><input className="field" required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></Field></div></div>
      <p className="text-dim">These notes describe the voice. Its sound comes from the reference recording, so generate a new preview to change how it sounds.</p>
      <Character p={p} set={set} />
      <div className="grid grid-cols-2 gap-3"><Field label="Language"><Select value={p.language} onChange={language => set({ language })} options={Object.entries(langs)} /></Field>
        <Field label="Available in"><Select value={project} onChange={setProject} options={[['', 'All projects'], ...s.projects.map(x => [x.id, x.name] as [string, string])]} /></Field></div>
      <More label="Advanced Settings"><Physical p={p} set={set} />
        {speech.map(m => <section key={m.id} className="space-y-4 border-t border-line pt-4"><h3 className="font-semibold">{m.name}</h3><ParamControls specs={m.params} values={params[m.id] ?? {}} onChange={v => setParams({ ...params, [m.id]: v })} /></section>)}</More>
      <ErrorNote>{error}</ErrorNote>
      <Actions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Save changes</Button></Actions>
    </form></Dialog>
  )
}

function TestLine({ voice, onClose }: { voice: Voice; onClose: () => void }) {
  const s = useStore(), pick = useModel('speech'), m = pick.model
  const [text, setText] = useDraft('try-line', 'Welcome, traveler. Looking for a new blade?'), [lang, setLang] = useDraft('try-language', 'en'), [params, setParams] = useState<Params>(), [id, setId] = useState(''), [error, setError] = useState('')
  const job = useApi<{ status: string; assets: Asset[] }>(id ? `/jobs/${id}` : null, s.jobs), row = s.jobs.find(j => j.id === id)
  const values = params ? fit(m, params) : { ...voice.params[m?.id ?? ''], ...(m?.id === 'chatterbox-mtl' && lang !== voice.profile.language ? { cfg_weight: 0 } : {}) }
  const go = async () => { setError(''); try { setId((await api('/generate/speech', { model_id: m!.id, text, language: lang, voice_id: voice.id, name: `${voice.name}_test`, params: values })).id); s.reloadJobs() } catch (e) { setError((e as Error).message) } }
  return (
    <Dialog title={`Try ${voice.name}`} onClose={onClose}><form className="space-y-5" onSubmit={e => { e.preventDefault(); go() }}>
      <ModelMissing pick={pick} />
      <Field label="Text" aside={m && `${text.length} of ${m.max_chars}`}><textarea className="field min-h-20" value={text} maxLength={m?.max_chars} onChange={e => setText(e.target.value)} /></Field>
      <Field label="Language"><Select value={lang} onChange={v => { setLang(v); setParams(undefined) }} options={Object.entries(m?.languages ?? {})} /></Field>
      <More label="Advanced Settings"><ModelPicker pick={pick} />{m && <ParamControls specs={m.params} values={values} onChange={setParams} />}</More>
      <ul className="space-y-3">{row && (isActive(row) || row.status === 'failed') && <JobCard job={row} />}{job.data?.assets.map(a => <SoundCard key={a.id} asset={a} />)}</ul>
      <ErrorNote>{error}</ErrorNote>
      <Actions><Button onClick={onClose}>Close</Button><Button type="submit" variant="primary" icon={<Sparkles size={16} />} disabled={!m || !text.trim() || isActive(row)}>Speak</Button></Actions>
    </form></Dialog>
  )
}

export function Voices() {
  const s = useStore(), [tab, setTab] = useDraft<'design' | 'saved'>('voice-tab', 'design')
  const [upload, setUpload] = useState(false), [edit, setEdit] = useState<Voice>(), [test, setTest] = useState<Voice>()
  const saved = () => { s.bump(); setTab('saved') }
  return (
    <Page title="Voice Designer" module="voices" actions={<>
      <Segmented label="View" value={tab} onChange={setTab} options={[['design', 'Design'], ['saved', <>Saved voices <span className="tabular-nums text-dim">{s.voices.length}</span></>]]} />
      <Button icon={<FileAudio size={16} />} onClick={() => setUpload(true)}>From a recording</Button></>}>
      {tab === 'design' ? <Designer onSaved={saved} /> : <div className="p-6 max-sm:p-4">
        <ErrorNote>{s.voicesError}</ErrorNote>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-4">{s.voices.map(v => <VoiceCard key={v.id} voice={v} onEdit={() => setEdit(v)} onTest={() => setTest(v)} />)}</ul>
        {!s.voices.length && !s.voicesError && <Empty module="voices" title="No saved voices" actions={<><Button variant="primary" onClick={() => setTab('design')}>Design a voice</Button><Button onClick={() => setUpload(true)}>From a recording</Button></>}>Saved voices keep a character sounding the same in every line.</Empty>}
      </div>}
      {upload && <Upload onClose={() => setUpload(false)} onSaved={saved} />}{edit && <EditVoice voice={edit} onClose={() => setEdit(undefined)} onSaved={s.bump} />}{test && <TestLine voice={test} onClose={() => setTest(undefined)} />}
    </Page>
  )
}

function VoiceCard({ voice: v, onEdit, onTest }: { voice: Voice; onEdit: () => void; onTest: () => void }) {
  const s = useStore(), url = `/api/voices/${v.id}/file`, [length, setLength] = useState(0)
  const tags = [v.profile.style, v.profile.emotion].join(',').split(',').map(t => t.trim()).filter(Boolean).slice(0, 4)
  const duplicate = async () => { try { await api(`/voices/${v.id}/duplicate`, {}); s.bump() } catch (e) { s.notify((e as Error).message, true) } }
  return (
    <li className="card flex flex-col gap-4 p-4 transition-colors hover:border-line-strong">
      <div className="flex items-center gap-3.5">
        <AvatarButton name={v.name} value={v.avatar ?? NO_AVATAR} url={pictureUrl(v)} size={56} onSave={async a => { await saveAvatar(v.id, a, v.avatar); s.bump() }} />
        <div className="min-w-0 flex-1"><h2 className="truncate text-md font-semibold">{v.name}</h2>
          <p className="text-xs text-dim">{v.source === 'designed' ? 'Designed' : 'From a recording'}{length ? `, ${time(length)}` : ''}</p></div>
        <Menu label={`More actions for ${v.name}`} tip className="grid size-8 shrink-0 place-items-center self-start rounded-ctl text-dim hover:bg-hover hover:text-ink" items={[
          { label: 'Duplicate', icon: <Copy size={16} />, onSelect: duplicate },
          { label: 'Delete', icon: <Trash2 size={16} />, danger: true, onSelect: () => s.confirm({ title: `Delete ${v.name}?`, body: 'Lines that use this voice lose it. Sounds you already generated stay.', action: 'Delete', run: async () => { await api(`/voices/${v.id}`, undefined, 'DELETE'); s.bump() } }) },
        ]}><Ellipsis size={17} /></Menu>
      </div>
      {v.profile.description && <p className="line-clamp-2 text-dim">{v.profile.description}</p>}
      {tags.length > 0 && <ul aria-label="Character" className="flex flex-wrap gap-1.5">{tags.map(t => <li key={t} className="rounded-full bg-accent/15 px-2.5 py-0.5 text-xs">{t}</li>)}</ul>}
      <audio src={url} preload="metadata" hidden onLoadedMetadata={e => setLength(e.currentTarget.duration)} />
      <div className="mt-auto flex items-center gap-3"><PlayButton url={url} label={v.name} small /><Waveform url={url} peaks={`/voices/${v.id}/peaks`} duration={length || 1} height={36} label={v.name} /><Position url={url} duration={length} /></div>
      <div className="flex items-center gap-2"><Button className="flex-1" icon={<AudioLines size={16} />} onClick={onTest}>Try a line</Button><IconButton label="Edit voice" onClick={onEdit}><Pencil size={16} /></IconButton></div>
    </li>
  )
}
