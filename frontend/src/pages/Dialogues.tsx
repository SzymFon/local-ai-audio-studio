import { FileUp, FolderOutput, Pencil, Plus, RefreshCw, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, fileUrl, fit, peaksUrl, useApi, type Line, type Model, type Params } from '../api'
import { VoiceAvatar } from '../avatars'
import { useDraft } from '../drafts'
import { ModelMissing, ModelPicker } from '../ModelPicker'
import { PlayButton, Position, Waveform } from '../player'
import { isActive, useModel, useStore } from '../store'
import { Actions, Button, Check, Dialog, Empty, ErrorNote, Field, Group, Heading, IconButton, More, Page, ParamControls, Progress, Select, Split } from '../ui'
import { VoiceSelect } from '../VoiceSelect'

export function Dialogues() {
  const s = useStore(), pid = s.project?.id, pick = useModel('speech'), m = pick.model, none = m?.requires_reference ? 'Choose a voice' : 'Default voice'
  const lines = useApi<Line[]>(pid ? `/projects/${pid}/lines` : null, s.version + s.jobs.map(j => j.id + j.status + j.progress).join())
  const [marked, setMarked] = useDraft<string[]>('lines-picked', []), [params, setParams] = useDraft<Params>('speech-params', {}), [who, setCharacter] = useDraft('lines-character', '')
  const [form, setForm] = useState<Line | 'new'>(), [importing, setImporting] = useState(false), [error, setError] = useState('')
  if (!s.project) return <Page title="Dialogues" module="dialogues"><Empty module="dialogues" title="Choose a project" actions={<>{s.projects.map(p => <Button key={p.id} onClick={() => s.setProject(p.id)}>{p.name}</Button>)}<a href="#projects" className="link self-center px-2">{s.projects.length ? 'All projects' : 'Create a project'}</a></>}>Dialogue lines belong to a project, together with their characters.</Empty></Page>
  const all = lines.data ?? [], characters = [...new Set(all.map(l => l.character))], character = characters.includes(who) ? who : '', shown = all.filter(l => !character || l.character === character)
  const picked = new Set(marked), chosen = shown.filter(l => picked.has(l.id)), work = chosen.length ? chosen : shown
  const missing = work.filter(l => !l.asset && !isActive(l.job)), ready = work.filter(l => l.asset)
  const speak = async (ls: Line[]) => {
    setError('')
    try { await api('/dialogue/generate', { line_ids: ls.map(l => l.id), model_id: m!.id, params: fit(m, params) }); s.reloadJobs(); lines.reload() } catch (e) { setError((e as Error).message) }
  }
  const assign = async (c: string, v: string) => { try { await api(`/projects/${pid}/assign-voice`, { character: c, voice_id: v || null }); lines.reload() } catch (e) { setError((e as Error).message) } }
  const remove = () => s.confirm({ title: `Delete ${chosen.length === 1 ? chosen[0].dialogue_id : `${chosen.length} lines`}?`, body: 'Audio already generated for them stays in the library.', action: 'Delete', run: async () => { await api('/lines/delete', { ids: chosen.map(l => l.id) }); setMarked([]); s.bump() } })
  return (
    <Page title="Dialogues" module="dialogues" actions={<><Button icon={<FileUp size={16} />} onClick={() => setImporting(true)}>Import</Button><Button icon={<Plus size={16} />} onClick={() => setForm('new')}>Add line</Button></>}>
      {lines.data && !all.length ? <Empty module="dialogues" title="Write the first line" actions={<><Button variant="primary" icon={<Plus size={16} />} onClick={() => setForm('new')}>Add line</Button><Button icon={<FileUp size={16} />} onClick={() => setImporting(true)}>Import a file</Button></>}>Type lines one by one, or bring in a whole script as CSV or JSON.</Empty> :
        <Split side={<>
          <ModelMissing pick={pick} />
          <section><Heading>Cast</Heading>
            <ul className="space-y-4">{characters.map(c => {
              const own = all.filter(l => l.character === c), ids = new Set(own.map(l => l.voice_id ?? '')), one = ids.size === 1 ? [...ids][0] : ''
              return <li key={c}><p className="mb-1.5 flex items-baseline justify-between gap-3"><span className="truncate font-medium">{c}</span><span className="shrink-0 text-xs text-dim">{own.length === 1 ? '1 line' : `${own.length} lines`}</span></p>
                <VoiceSelect label={`Voice of ${c}`} value={one} mixed={ids.size > 1 ? 'Different voices' : undefined} none={none} projectId={pid} onChange={v => assign(c, v)} /></li>
            })}</ul>
          </section>
          <More label="Advanced Settings" id="dialogues"><ModelPicker pick={pick} />{m && <ParamControls specs={m.params} values={fit(m, params)} onChange={setParams} />}{Object.keys(params).length > 0 && <Button size="sm" onClick={() => setParams({})}>Back to each voice's own settings</Button>}</More>
        </>} footer={<><ErrorNote>{error || lines.error}</ErrorNote>
          <Button variant="primary" size="lg" className="w-full" icon={<Sparkles size={17} />} disabled={!m || !(chosen.length || missing.length)} onClick={() => speak(chosen.length ? chosen : missing)}>{chosen.length ? `Generate ${chosen.length} selected` : missing.length ? `Generate ${missing.length} missing` : 'All lines are generated'}</Button></>}>
          <div className="mb-4 flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2">
            <Check label={chosen.length ? `${chosen.length} selected` : shown.length === 1 ? '1 line' : `${shown.length} lines`} checked={!!shown.length && chosen.length === shown.length} onChange={v => setMarked(v ? shown.map(l => l.id) : [])} />
            {characters.length > 1 && <div className="w-44"><Select aria-label="Filter by character" value={character} onChange={v => { setCharacter(v); setMarked([]) }} options={[['', 'All characters'], ...characters]} /></div>}
            <div className="ml-auto flex gap-2">
              {chosen.length > 0 && <Button variant="danger" icon={<Trash2 size={16} />} onClick={remove}>Delete</Button>}
              <Button icon={<FolderOutput size={16} />} disabled={!ready.length} onClick={() => s.exportSounds(ready.map(l => l.asset!))}>Export {ready.length || ''}</Button>
            </div>
          </div>
          <ul className="space-y-3">{shown.map(l => <LineCard key={l.id} line={l} canSpeak={!!m} picked={picked.has(l.id)} onPick={v => setMarked(v ? [...marked, l.id] : marked.filter(x => x !== l.id))} onSpeak={() => speak([l])} onEdit={() => setForm(l)} />)}</ul>
        </Split>}
      {form && <LineForm pid={pid!} line={form === 'new' ? undefined : form} last={all.at(-1)} none={none} model={m} onClose={() => setForm(undefined)} onSaved={() => { lines.reload(); s.reloadProjects() }} />}
      {importing && <Import pid={pid!} onClose={() => setImporting(false)} onDone={() => { lines.reload(); s.reloadProjects() }} />}
    </Page>
  )
}

function LineCard({ line: l, picked, canSpeak, onPick, onSpeak, onEdit }: { line: Line; picked: boolean; canSpeak: boolean; onPick: (v: boolean) => void; onSpeak: () => void; onEdit: () => void }) {
  const s = useStore(), busy = isActive(l.job), voice = s.voice(l.voice_id), url = l.asset ? fileUrl(l.asset) : ''
  return (
    <li className={`card flex items-start gap-3.5 p-4 transition-colors ${picked ? '!border-accent/70' : 'hover:border-line-strong'}`}>
      <input type="checkbox" className="mt-3 shrink-0" aria-label={`Select ${l.dialogue_id}`} checked={picked} onChange={e => onPick(e.target.checked)} />
      <span data-tip={voice?.name ?? 'No voice chosen'} className={busy ? 'breathe' : ''}><VoiceAvatar voice={voice} size={42} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3"><div className="min-w-0 flex-1"><p className="font-semibold">{l.character}</p><p className="truncate text-xs text-dim">{[l.dialogue_id, l.language, l.emotion, l.scene].filter(Boolean).join(', ')}</p></div>
          <div className="flex shrink-0 items-center gap-0.5">
            <IconButton label="Edit line" onClick={onEdit}><Pencil size={16} /></IconButton>
            {l.asset && !busy && <><IconButton label="Edit audio" onClick={() => s.edit(l.asset!.id)}><SlidersHorizontal size={16} /></IconButton><IconButton label="Regenerate this line" disabled={!canSpeak} onClick={onSpeak}><RefreshCw size={16} /></IconButton></>}
            {!l.asset && !busy && <Button size="sm" className="ml-1.5" icon={<Sparkles size={14} />} disabled={!canSpeak} onClick={onSpeak} aria-label="Generate this line">Generate</Button>}
            {busy && <Button size="sm" className="ml-1.5" onClick={async () => { await api(`/jobs/${l.job!.id}/cancel`, {}).catch(() => {}); s.reloadJobs() }}>Cancel</Button>}</div></div>
        <p className="mt-2 text-[15px] leading-relaxed">{l.text}</p>
        {l.job?.status === 'failed' && <p className="mt-2 text-xs text-bad">{l.job.error}</p>}
        {busy && <div className="mt-3 space-y-1.5"><p className="text-xs text-dim">{l.job!.status === 'queued' ? 'Waiting in the queue' : l.job!.message}</p><Progress value={l.job!.progress} label={`Progress of ${l.dialogue_id}`} /></div>}
        {l.asset && <div className="mt-3 flex items-center gap-3.5"><PlayButton small url={url} label={l.dialogue_id} /><Waveform url={url} peaks={peaksUrl(l.asset)} duration={l.asset.duration} height={34} label={l.dialogue_id} /><Position url={url} duration={l.asset.duration} /></div>}
      </div>
    </li>
  )
}

function LineForm({ pid, line, last, none, model, onClose, onSaved }: { pid: string; line?: Line; last?: Line; none: string; model?: Model; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ dialogue_id: line?.dialogue_id ?? '', character: line?.character ?? last?.character ?? '', text: line?.text ?? '', language: line?.language ?? last?.language ?? 'en', emotion: line?.emotion ?? '', scene: line?.scene ?? last?.scene ?? '', voice_id: line?.voice_id ?? (line ? '' : last?.voice_id ?? ''), params: line?.params ?? {} })
  const [error, setError] = useState('')
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p }), text = (k: 'dialogue_id' | 'character' | 'emotion' | 'scene', label: string, ph: string, required = false, hint?: string) => <Field label={label} hint={hint}><input className="field" required={required} value={v[k]} placeholder={ph} onChange={e => set({ [k]: e.target.value })} /></Field>
  const save = async () => { try { await api(line ? `/lines/${line.id}` : `/projects/${pid}/lines`, { ...v, voice_id: v.voice_id || null }, line ? 'PUT' : 'POST'); onSaved(); onClose() } catch (e) { setError((e as Error).message) } }
  return (
    <Dialog title={line ? `Edit ${line.dialogue_id}` : 'Add line'} onClose={onClose}><form className="space-y-5" onSubmit={e => { e.preventDefault(); save() }}>
      <div className="grid grid-cols-2 gap-3">{text('character', 'Character', 'Blacksmith', true)}<Group label="Voice"><VoiceSelect label="Voice" value={v.voice_id} onChange={voice_id => set({ voice_id })} none={none} projectId={pid} /></Group></div>
      <Field label="Text" aside={model && `${v.text.length} of ${model.max_chars}`}><textarea className="field min-h-24 text-[15px] leading-relaxed" required maxLength={2000} value={v.text} placeholder="Welcome, traveler. Looking for a new blade?" onChange={e => set({ text: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">{text('dialogue_id', 'Line ID', 'blacksmith_greeting_001', true, 'Also the file name.')}
        <Field label="Language"><Select value={v.language} onChange={language => set({ language })} options={Object.entries(model?.languages ?? { en: 'English', pl: 'Polish' })} /></Field></div>
      <More label="Notes and speech settings">
        <div className="grid grid-cols-2 gap-3">{text('emotion', 'Emotion note', 'Friendly')}{text('scene', 'Scene', 'Market')}</div>
        <p className="text-xs text-dim">The emotion note is kept with the line and its file. The speech models do not act on it, but Chatterbox offers emotional intensity.</p>
        {model && <><p className="font-semibold">{model.name}</p><ParamControls specs={model.params} values={v.params} onChange={params => set({ params })} /></>}{Object.keys(v.params).length > 0 && <Button size="sm" onClick={() => set({ params: {} })}>Clear these settings</Button>}</More>
      <ErrorNote>{error}</ErrorNote><Actions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{line ? 'Save' : 'Add line'}</Button></Actions>
    </form></Dialog>
  )
}

function Import({ pid, onClose, onDone }: { pid: string; onClose: () => void; onDone: () => void }) {
  const [r, setR] = useState<{ added: number; errors: { row: number; error: string }[] }>(), [error, setError] = useState('')
  const load = async (f?: File) => { if (!f) return; setError(''); setR(undefined); try { setR(await api(`/projects/${pid}/lines/import`, { format: f.name.toLowerCase().endsWith('.json') ? 'json' : 'csv', content: await f.text() })); onDone() } catch (e) { setError((e as Error).message) } }
  return (
    <Dialog title="Import lines" onClose={onClose}>
      <Field label="CSV or JSON file" hint="Save CSV files as UTF-8 so Polish letters survive."><input type="file" accept=".csv,.json" className="field file" onChange={e => load(e.target.files?.[0])} /></Field>
      <div><p className="mb-1.5 text-[13px] font-medium">Example</p><pre className="overflow-x-auto rounded-ctl border border-line bg-well p-3 text-xs text-dim">{'dialogue_id,character,language,emotion,text\nblacksmith_greeting_001,Blacksmith,en,Friendly,"Welcome, traveler."'}</pre></div>
      <ErrorNote>{error}</ErrorNote>
      {r && <div role="status"><p>{r.added === 1 ? '1 line added.' : `${r.added} lines added.`} {r.errors.length > 0 && `${r.errors.length} skipped:`}</p><ul className="max-h-40 overflow-auto text-xs text-bad">{r.errors.map(e => <li key={e.row}>Row {e.row}: {e.error}</li>)}</ul></div>}
      <Actions><Button variant={r ? 'primary' : 'plain'} onClick={onClose}>{r ? 'Done' : 'Close'}</Button></Actions>
    </Dialog>
  )
}
