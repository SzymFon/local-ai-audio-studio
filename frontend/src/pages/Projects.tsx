import { Check as Tick, FolderKanban, FolderOutput, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, type Asset, type Project } from '../api'
import { useStore } from '../store'
import { Actions, Button, Dialog, Empty, ErrorNote, Field, FolderField, IconButton, More, Page } from '../ui'

const SLOTS: Record<string, [string, string]> = { sfx: ['Sound effects', 'Assets/Audio/SFX'], voices: ['Voices', 'Assets/Audio/Voices'], music: ['Music', 'Assets/Audio/Music'], ambience: ['Ambience', 'Assets/Audio/Ambience'], ui: ['UI sounds', 'Assets/Audio/UI'] }
function ProjectForm({ project, onClose }: { project?: Project; onClose: () => void }) {
  const s = useStore()
  const [name, setName] = useState(project?.name ?? ''), [path, setPath] = useState(project?.unity_path ?? ''), [d, setD] = useState(project?.destinations ?? Object.fromEntries(Object.entries(SLOTS).map(([k, v]) => [k, v[1]]))), [error, setError] = useState('')
  const save = async () => {
    try {
      const p = await api<Project>(project ? `/projects/${project.id}` : '/projects', { name, unity_path: path.trim() || null, destinations: d }, project ? 'PUT' : 'POST')
      await s.reloadProjects(); if (!project) s.setProject(p.id); onClose()
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <Dialog title={project ? `Edit ${project.name}` : 'New project'} onClose={onClose}><form className="space-y-5" onSubmit={e => { e.preventDefault(); save() }}>
      <Field label="Name"><input className="field" autoFocus required maxLength={100} value={name} onChange={e => setName(e.target.value)} /></Field>
      <FolderField label="Unity project folder" hint="Optional. The folder that contains Assets and ProjectSettings." value={path} onChange={setPath} />
      <More label="Export folders">{Object.entries(SLOTS).map(([k, [l]]) => <Field key={k} label={l}><input className="field" required spellCheck={false} value={d[k]} onChange={e => setD({ ...d, [k]: e.target.value })} /></Field>)}</More>
      <ErrorNote>{error}</ErrorNote>
      <Actions><Button onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{project ? 'Save' : 'Create project'}</Button></Actions>
    </form></Dialog>
  )
}
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
export function Projects() {
  const s = useStore(), [form, setForm] = useState<Project | 'new'>()
  const all = async (p: Project) => { const a = await api<Asset[]>(`/assets?project_id=${p.id}&limit=1000`); if (a.length) s.exportSounds(a); else s.notify('This project has no saved sounds yet.') }
  const add = <Button variant="primary" icon={<Plus size={16} />} onClick={() => setForm('new')}>New project</Button>
  return (
    <Page title="Projects" actions={s.projects.length > 0 && add}>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-4 p-6 empty:hidden max-sm:p-4">{s.projects.map(p => {
        const on = s.project?.id === p.id
        return <li key={p.id} className={`card flex flex-col gap-4 p-5 transition-colors ${on ? '!border-ink/50' : 'hover:border-line-strong'}`}>
          <div className="flex items-start gap-3.5"><span className="grid size-11 shrink-0 place-items-center rounded-ctl bg-raised text-dim"><FolderKanban size={21} strokeWidth={1.8} /></span>
            <div className="min-w-0 flex-1"><h2 className="truncate text-md font-semibold">{p.name}</h2><p className="text-dim">{count(p.asset_count, 'saved sound')}, {count(p.line_count, 'dialogue line')}</p></div></div>
          <p className="text-xs text-dim [overflow-wrap:anywhere]">{p.unity_path ?? 'No Unity folder set'}</p>
          <div className="mt-auto flex items-center gap-1">{on ? <span className="mr-auto flex h-8 items-center gap-1.5 font-medium"><Tick size={16} className="text-good" />Current project</span> : <Button size="sm" className="mr-auto" onClick={() => s.setProject(p.id)}>Make current</Button>}
            <IconButton label="Export all sounds" onClick={() => all(p)}><FolderOutput size={16} /></IconButton><IconButton label="Edit project" onClick={() => setForm(p)}><Pencil size={16} /></IconButton>
            <IconButton label={`Delete ${p.name}`} onClick={() => s.confirm({ title: `Delete ${p.name}?`, body: `This deletes the project and its ${count(p.line_count, 'dialogue line')}. Its sounds and voices stay in the library, and the Unity folder is not touched.`, action: 'Delete', run: async () => { await api(`/projects/${p.id}`, undefined, 'DELETE'); s.bump() } })}><Trash2 size={16} /></IconButton></div>
        </li>
      })}</ul>
      {!s.projects.length && <Empty title="No projects yet" actions={add}>A project keeps one game's sounds, voices and dialogue together, and knows where its Unity folder is.</Empty>}
      {form && <ProjectForm project={form === 'new' ? undefined : form} onClose={() => setForm(undefined)} />}
    </Page>
  )
}
