import { Blend, FolderOutput, ListFilter, PenLine, Search, Star, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { api, useApi, type Asset, type Kind } from '../api'
import { useDraft } from '../drafts'
import { ModuleIcon, MODULE_OF } from '../icons'
import { SoundCard } from '../SoundCard'
import { useStore } from '../store'
import { Actions, Button, Check, Chips, Dialog, Empty, ErrorNote, Field, IconButton, Page, Range, Select, Switch } from '../ui'

const TYPES: [Kind, string][] = [['sfx', 'Effects'], ['speech', 'Dialogue'], ['music', 'Music'], ['ambience', 'Ambience'], ['voice-design', 'Voice previews']]
const NONE = { q: '', kind: '', category: '', tag: '', folder: '*', project_id: '', favorite: false, all: false }
export function Library() {
  const s = useStore(), [f, setF] = useDraft('library', NONE), [more, setMore] = useDraft('library-filters', false)
  const [picked, setPicked] = useState<Set<string>>(new Set()), [form, setForm] = useState<'edit' | 'join'>()
  const query = new URLSearchParams({ q: f.q, kind: f.kind, category: f.category, tag: f.tag, project_id: f.project_id, favorite: String(f.favorite), saved: f.all ? 'all' : 'true', limit: '300', ...(f.folder !== '*' && { folder: f.folder }) })
  const found = useApi<Asset[]>(`/assets?${query}`, s.version), facets = useApi<{ categories: string[]; tags: string[]; folders: string[] }>('/assets-facets', s.version)
  const list = found.data ?? [], chosen = list.filter(a => picked.has(a.id))
  const set = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPicked(new Set()) }
  const any = (l: string): [string, string] => ['', l], hidden = [f.category, f.tag, f.folder !== '*', f.project_id, f.all].filter(Boolean).length
  const filtered = hidden || f.q || f.kind || f.favorite
  return (
    <Page title="Asset Library" module="library" actions={<>
      <div className="relative w-72 max-sm:w-full"><Search size={16} className="pointer-events-none absolute left-3 top-3 text-dim" /><input type="search" aria-label="Search sounds" className="field !pl-9" value={f.q} onChange={e => set({ q: e.target.value })} placeholder="Search name, description or tag" /></div>
      <Button icon={<ListFilter size={16} />} aria-expanded={more} onClick={() => setMore(!more)}>Filters{hidden > 0 && <span className="grid size-5 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-ink">{hidden}</span>}</Button></>}>
      <div className="mx-auto max-w-[1400px] px-6 pb-6 max-sm:px-4">
        <div className="flex flex-wrap items-center gap-3 pt-5">
          <Chips label="Type" value={f.kind} onChange={kind => set({ kind })} options={[['', 'All'], ...TYPES.map(([k, l]) => [k, <><ModuleIcon module={MODULE_OF[k]} size={17} />{l}</>] as const)]} />
          <IconButton label="Only favourites" active={f.favorite} onClick={() => set({ favorite: !f.favorite })}><Star size={17} fill={f.favorite ? 'currentColor' : 'none'} /></IconButton>
        </div>
        {more && <div className="card mt-4 grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] items-end gap-3 p-4">
          <Field label="Category"><Select value={f.category} onChange={category => set({ category })} options={[any('All categories'), ...(facets.data?.categories ?? [])]} /></Field>
          <Field label="Folder"><Select value={f.folder} onChange={folder => set({ folder })} options={[['*', 'All folders'], ['', 'No folder'], ...(facets.data?.folders ?? [])]} /></Field>
          <Field label="Tag"><Select value={f.tag} onChange={tag => set({ tag })} options={[any('All tags'), ...(facets.data?.tags ?? [])]} /></Field>
          <Field label="Project"><Select value={f.project_id} onChange={project_id => set({ project_id })} options={[any('All projects'), ...s.projects.map(p => [p.id, p.name] as [string, string])]} /></Field>
          <div className="pb-1"><Switch label="Unsaved history" checked={f.all} onChange={all => set({ all })} /></div>
        </div>}
        <div className="sticky top-0 z-10 -mx-2 my-2 flex min-h-14 flex-wrap items-center gap-2 bg-app px-2 py-2">
          <Check label={chosen.length ? `${chosen.length} selected` : list.length === 1 ? '1 sound' : `${list.length} sounds`} checked={!!list.length && chosen.length === list.length} onChange={v => setPicked(new Set(v ? list.map(a => a.id) : []))} />
          {chosen.length > 0 && <><IconButton label="Clear the selection" onClick={() => setPicked(new Set())}><X size={16} /></IconButton><div className="ml-auto flex flex-wrap gap-2">
            {chosen.length === 2 && <Button icon={<Blend size={16} />} onClick={() => setForm('join')}>Join</Button>}
            <Button icon={<PenLine size={16} />} onClick={() => setForm('edit')}>Organise</Button>
            <Button variant="danger" icon={<Trash2 size={16} />} onClick={() => s.confirm({ title: `Delete ${chosen.length === 1 ? chosen[0].name : `${chosen.length} sounds`}?`, body: 'This deletes the sounds and their edited versions from this computer. Files you already exported stay where they are.', action: 'Delete', run: async () => { await api('/assets/delete', { ids: chosen.map(a => a.id) }); setPicked(new Set()); s.bump() } })}>Delete</Button>
            <Button variant="primary" icon={<FolderOutput size={16} />} onClick={() => s.exportSounds(chosen)}>Export</Button>
          </div></>}
        </div>
        <ErrorNote>{found.error}</ErrorNote>
        <ul className="space-y-2.5">{list.map(a => <SoundCard key={a.id} compact asset={a} picked={picked.has(a.id)} lead={<input type="checkbox" aria-label={`Select ${a.name}`} checked={picked.has(a.id)} onChange={e => { const n = new Set(picked); if (e.target.checked) n.add(a.id); else n.delete(a.id); setPicked(n) }} />} />)}</ul>
        {found.data?.length === 0 && (filtered ? <Empty title="No sounds match" actions={<Button onClick={() => set(NONE)}>Clear search and filters</Button>} />
          : <Empty module="library" title="Your library is empty" actions={<Button onClick={() => set({ all: true })}>Show unsaved history</Button>}>Sounds you save and dialogue lines are kept here.</Empty>)}
      </div>
      {form === 'edit' && <Organise assets={chosen} onClose={() => setForm(undefined)} />}{form === 'join' && <Join assets={chosen} onClose={() => setForm(undefined)} />}
    </Page>
  )
}

function Organise({ assets, onClose }: { assets: Asset[]; onClose: () => void }) {
  const s = useStore(), [v, setV] = useState({ name: '', category: '', folder: '', tags: '', project_id: '*' }), [error, setError] = useState('')
  const field = (k: 'name' | 'category' | 'folder' | 'tags', label: string, hint?: string) => <Field label={label} hint={hint}><input className="field" value={v[k]} placeholder="Leave unchanged" onChange={e => setV({ ...v, [k]: e.target.value })} /></Field>
  const save = async () => {
    try {
      await api('/assets', { ids: assets.map(a => a.id), ...(v.name && { name: v.name }), ...(v.category && { category: v.category }), ...(v.folder && { folder: v.folder }), ...(v.tags && { tags: v.tags.split(',').map(t => t.trim()).filter(Boolean) }), ...(v.project_id !== '*' && { project_id: v.project_id || null }) }, 'PATCH')
      s.bump(); onClose()
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <Dialog title={assets.length === 1 ? `Organise ${assets[0].name}` : `Organise ${assets.length} sounds`} onClose={onClose}><form className="space-y-5" onSubmit={e => { e.preventDefault(); save() }}>
      {field('name', 'New name', assets.length > 1 ? 'A number is added to each: name_01, name_02.' : undefined)}
      <div className="grid grid-cols-2 gap-3">{field('category', 'Category')}{field('folder', 'Folder')}</div>{field('tags', 'Tags', 'Separate with commas. This replaces the current tags.')}
      <Field label="Project"><Select value={v.project_id} onChange={project_id => setV({ ...v, project_id })} options={[['*', 'Leave unchanged'], ['', 'None'], ...s.projects.map(p => [p.id, p.name] as [string, string])]} /></Field>
      <ErrorNote>{error}</ErrorNote><Actions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Save</Button></Actions></form></Dialog>
  )
}
function Join({ assets, onClose }: { assets: Asset[]; onClose: () => void }) {
  const s = useStore(), max = Math.min(...assets.map(a => a.duration)) * 0.9
  const [order, setOrder] = useState(assets), [seconds, setSeconds] = useState(Math.min(0.5, +max.toFixed(2))), [name, setName] = useState(`${assets[0].name}_joined`.slice(0, 100)), [error, setError] = useState('')
  const save = async () => { try { const a = await api<Asset>('/audio/crossfade', { first: order[0].id, second: order[1].id, seconds, name, project_id: assets[0].project_id }); s.bump(); onClose(); s.edit(a.id) } catch (e) { setError((e as Error).message) } }
  return (
    <Dialog title="Join with crossfade" onClose={onClose}><form className="space-y-5" onSubmit={e => { e.preventDefault(); save() }}>
      <div className="flex items-center gap-3 rounded-card border border-line bg-well p-4"><ol className="min-w-0 flex-1 list-decimal space-y-1 pl-5">{order.map(a => <li key={a.id} className="break-words">{a.name}</li>)}</ol><Button size="sm" onClick={() => setOrder([order[1], order[0]])}>Swap</Button></div>
      <Range label="Crossfade" unit="s" min={0} max={+Math.min(10, max).toFixed(2)} step={0.05} value={seconds} onChange={setSeconds} />
      <Field label="Name"><input className="field" required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></Field>
      <ErrorNote>{error}</ErrorNote><Actions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Create a new sound</Button></Actions></form></Dialog>
  )
}
