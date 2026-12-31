import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, useApi, type Asset, type Job, type Kind, type Model, type OtherModel, type Project, type Voice } from './api'
import { useDraft } from './drafts'
import { Editor } from './Editor'
import { ExportDialog } from './ExportDialog'
import { Confirm, type ConfirmRequest } from './ui'

interface Store {
  models: Model[]; otherModels: OtherModel[]; modelsReady: boolean; reloadModels: () => void
  projects: Project[]; project: Project | undefined; setProject: (id: string) => void; reloadProjects: () => Promise<void>
  voices: Voice[]; voicesError: string; voice: (id?: string | null) => Voice | undefined
  jobs: Job[]; reloadJobs: () => void
  /** Changes whenever sounds may have changed. Pass it to useApi to stay current. */
  version: number; bump: () => void
  edit: (id: string) => void; exportSounds: (assets: Asset[]) => void; confirm: (c: ConfirmRequest) => void
  notify: (text: string, bad?: boolean) => void
  online: boolean
  /** Failed jobs the user has put away. */
  dismissed: string[]; dismiss: (id: string) => void
}
const Ctx = createContext<Store>(null!)
export const useStore = () => useContext(Ctx)
export const isActive = (j?: { status: string } | null) => j?.status === 'queued' || j?.status === 'running'

export function StoreProvider({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0)
  const bump = useCallback(() => setVersion(v => v + 1), [])
  const [projectId, setProjectId] = useState(localStorage.getItem('project') ?? '')
  const [editing, setEditing] = useState(''), [exporting, setExporting] = useState<Asset[]>(), [confirming, setConfirm] = useState<ConfirmRequest>()
  const [note, setNote] = useState<{ text: string; bad?: boolean }>()

  const projects = useApi<Project[]>('/projects', version)
  const voices = useApi<Voice[]>('/voices', version)
  const [dismissed, setDismissed] = useDraft<string[]>('dismissed', [])
  const toast = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const jobs = useApi<Job[]>('/jobs?limit=40', version, busy ? 700 : 4000)
  const [installing, setInstalling] = useState(false)
  const models = useApi<{ models: Model[]; not_integrated: OtherModel[] }>('/models', 0, installing ? 1000 : 10000)

  // A finished take adds a sound, so compare the number of results as well as the status.
  const seen = useRef('')
  useEffect(() => {
    if (!jobs.data) return
    setBusy(jobs.data.some(isActive))
    const mark = jobs.data.map(j => `${j.id}${isActive(j)}${j.result?.asset_ids?.length ?? 0}`).join()
    if (seen.current && seen.current !== mark) bump()
    seen.current = mark
  }, [jobs.data, bump])
  useEffect(() => setInstalling(!!models.data?.models.some(m => m.status === 'installing')), [models.data])
  // Shown as a popover, so a message is visible on top of an open dialog too.
  useEffect(() => { const t = toast.current!; if (t.matches(':popover-open')) t.hidePopover(); if (note) t.showPopover() }, [note])
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(undefined), note.bad ? 8000 : 4000); return () => clearTimeout(t) } }, [note])

  const setProject = (id: string) => { localStorage.setItem('project', id); setProjectId(id) }
  return (
    <Ctx value={{
      models: models.data?.models ?? [], otherModels: models.data?.not_integrated ?? [], modelsReady: !!models.data, reloadModels: models.reload,
      projects: projects.data ?? [], project: projects.data?.find(p => p.id === projectId), setProject, reloadProjects: projects.reload,
      voices: voices.data ?? [], voicesError: voices.error, voice: id => voices.data?.find(v => v.id === id),
      dismissed, dismiss: id => setDismissed(d => [...d.slice(-50), id]),
      jobs: jobs.data ?? [], reloadJobs: jobs.reload, version, bump, edit: setEditing, exportSounds: setExporting, confirm: setConfirm,
      notify: (text, bad) => setNote({ text, bad }), online: !jobs.error,
    }}>
      {children}
      {editing && <Editor id={editing} onClose={() => setEditing('')} />}
      {exporting && <ExportDialog assets={exporting} onClose={() => setExporting(undefined)} />}
      {confirming && <Confirm {...confirming} onClose={() => setConfirm(undefined)} />}
      <div ref={toast} popover="manual" role="status" className={`pointer-events-none fixed inset-auto bottom-6 left-1/2 m-0 w-max max-w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 rounded-card border bg-raised px-4 py-2.5 shadow-pop ${note?.bad ? 'border-bad/50 text-bad' : 'border-line text-ink'}`}>{note?.text}</div>
    </Ctx>
  )
}

/** Installed models of a kind, with the user's last choice remembered. */
export function useModel(kind: Kind) {
  const { models } = useStore()
  const fitting = models.filter(m => m.kinds.includes(kind)), installed = fitting.filter(m => m.status === 'installed')
  const key = 'model-' + (kind === 'sfx' ? 'effects' : kind) // 'model-sfx' held choices made before MOSS-SoundEffect became the default
  const [id, setId] = useState(localStorage.getItem(key) ?? '')
  return { model: installed.find(m => m.id === id) ?? installed[0], installed, fitting, choose: (v: string) => { localStorage.setItem(key, v); setId(v) } }
}

/** Repeat a generation exactly as before, with a new random seed. */
export function regenerate(a: Asset) {
  const { name, category, tags, params, prompt, negative_prompt, duration, loop, loop_crossfade, text, language, voice_id, instruct } = a.params
  return api<Job>(`/generate/${a.kind}`, {
    model_id: a.model_id, project_id: a.project_id, name, category, tags, params, ...(text !== undefined ? { text, language, voice_id, instruct } : { prompt, negative_prompt, duration, loop, loop_crossfade }),
  })
}

/** Send a failed or cancelled job again with the same settings. */
export function retry(j: Job) {
  const { line_id, ...p } = j.params
  return line_id ? api('/dialogue/generate', { line_ids: [line_id], model_id: j.model_id, params: p.params }) : api(`/generate/${j.kind}`, { ...p, model_id: j.model_id, project_id: j.project_id })
}
