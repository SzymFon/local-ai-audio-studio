import { Download, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { api, gb, KINDS, type Model } from '../api'
import { ModuleIcon, MODULE_OF } from '../icons'
import { useStore } from '../store'
import { Actions, Button, Check, Dialog, ErrorNote, Heading, IconButton, More, Page, Progress } from '../ui'

export function Models() {
  const s = useStore()
  const [asking, setAsking] = useState<Model>(), [ok, setOk] = useState(false), [error, setError] = useState('')
  const run = async (f: () => Promise<unknown>) => { try { await f() } catch (e) { s.notify((e as Error).message, true) } s.reloadModels() }
  const install = async () => {
    try { await api(`/models/${asking!.id}/install`, { accept_license: true }); setAsking(undefined); s.reloadModels() } catch (e) { setError((e as Error).message) }
  }
  const ask = (m: Model) => { setOk(false); setError(''); setAsking(m) }
  const have = s.models.filter(m => m.status === 'installed'), rest = s.models.filter(m => m.status !== 'installed')
  const grid = (list: Model[]) => <ul className="grid items-start gap-4 xl:grid-cols-2">{list.map(m => <ModelCard key={m.id} model={m} run={run} ask={() => ask(m)} />)}</ul>
  return (
    <Page title="Model Manager" actions={s.models.some(m => m.loaded) && <Button onClick={() => run(() => api('/models/unload', {}))}>Free the memory now</Button>}>
      <div className="mx-auto max-w-[1400px] space-y-9 p-6 max-sm:p-4">
        {have.length > 0 && <section><Heading>Installed</Heading>{grid(have)}</section>}
        {rest.length > 0 && <section><Heading>Available</Heading>{grid(rest)}</section>}
        <More label="How models use this computer"><p className="max-w-2xl text-dim">Models load when a job needs them and leave memory after a quiet period. Only one is in memory at a time. Downloads come from the publishers' official pages and are checked against their published checksums.</p></More>
        {s.otherModels.length > 0 && <More label="Not supported yet" note={String(s.otherModels.length)}><ul className="space-y-4">{s.otherModels.map(m => <li key={m.id} className="max-w-3xl"><a className="link" href={m.url} target="_blank" rel="noreferrer">{m.name}</a> <span className="text-dim">by {m.developer}, {gb(m.size)}, {m.license.name}. {m.reason}</span></li>)}</ul></More>}
        <p className="text-xs text-dim">Stable Audio models: Powered by Stability AI.</p>
      </div>
      {asking && <Dialog title={`Install ${asking.name}`} onClose={() => setAsking(undefined)}>
        <p>Up to {gb(asking.size)} will be downloaded from <a className="link" href={`https://huggingface.co/${asking.repo}`} target="_blank" rel="noreferrer">huggingface.co/{asking.repo}</a>. The first model of each type also sets up its own Python packages.</p>
        <div className="space-y-1 rounded-card border border-line bg-well p-4"><p className="font-semibold">{asking.license.name}</p><p className="text-dim">{asking.license.summary}</p><a className="link" href={asking.license.url} target="_blank" rel="noreferrer">Read the licence</a></div>
        <Check label="I have read and accept this licence" checked={ok} onChange={setOk} />
        <ErrorNote>{error}</ErrorNote>
        <Actions><Button onClick={() => setAsking(undefined)}>Cancel</Button><Button variant="primary" disabled={!ok} onClick={install}>Install</Button></Actions>
      </Dialog>}
    </Page>
  )
}

function ModelCard({ model: m, run, ask }: { model: Model; run: (f: () => Promise<unknown>) => void; ask: () => void }) {
  const s = useStore(), modules = [...new Set(m.kinds.map(k => MODULE_OF[k]))]
  const remove = () => s.confirm({ title: `Remove ${m.name}?`, body: `This frees up to ${gb(m.size)} of disk space. Files shared with another installed model stay. Your sounds are kept, and you can install the model again.`, action: 'Remove', run: async () => { await api(`/models/${m.id}`, undefined, 'DELETE'); s.reloadModels() } })
  const facts: [string, React.ReactNode][] = [
    ['Needs', m.device === 'cpu' ? `Processor, about ${m.ram_gb} GB of memory` : `NVIDIA card, about ${m.vram_gb} GB of graphics memory (estimate)`], ['This computer', m.compatibility], ['Commercial use', m.license.commercial === 'yes' ? 'Allowed' : 'Allowed with conditions'],
    ['Licence', <><a className="link" href={m.license.url} target="_blank" rel="noreferrer">{m.license.name}</a>. {m.license.summary}</>], ...(m.notes ? [['Notes', m.notes] as [string, string]] : []),
  ]
  return (
    <li className="card space-y-4 p-5">
      <div className="flex items-start gap-3.5">
        <span className="flex shrink-0 -space-x-2.5 pt-0.5">{modules.slice(0, 1).map(x => <ModuleIcon key={x} module={x} size={34} />)}</span>
        <div className="min-w-0 flex-1"><h3 className="text-md font-semibold">{m.name}</h3><p className="text-xs text-dim">{m.developer}, {gb(m.size)}</p></div>
        {m.status === 'installed' ? <div className="flex items-center gap-1"><span className="flex items-center gap-2 rounded-full bg-raised px-3 py-1 text-xs"><span className={`size-2 rounded-full ${m.loaded ? 'bg-good' : 'bg-line-strong'}`} />{m.loaded ? 'In memory' : 'Ready'}</span><IconButton label={`Remove ${m.name}`} onClick={remove}><Trash2 size={16} /></IconButton></div>
          : m.status === 'installing' ? <Button size="sm" onClick={() => run(() => api(`/models/${m.id}/cancel-install`, {}))}>Cancel</Button>
          : <Button size="sm" variant="primary" icon={<Download size={15} />} disabled={!m.compatible} onClick={ask}>{m.status === 'failed' ? 'Try again' : 'Install'}</Button>}
      </div>
      <p>{m.description}</p>
      <p className="text-dim">Used for {m.kinds.map(k => KINDS[k].toLowerCase()).join(', ')}.</p>
      {!m.compatible && <p className="text-bad">{m.compatibility}</p>}
      {m.status === 'installing' && <div className="space-y-1.5"><p className="flex justify-between gap-3 text-xs text-dim"><span className="truncate">{m.message || 'Installing'}</span><span className="tabular-nums">{Math.round(m.progress * 100)}%</span></p><Progress value={m.progress} label={`Installing ${m.name}`} /></div>}
      {m.status === 'failed' && <ErrorNote>Installation failed. {m.message}</ErrorNote>}
      <More label="Requirements and licence"><dl className="space-y-3">{facts.map(([k, v]) => <div key={k}><dt className="text-xs text-dim">{k}</dt><dd>{v}</dd></div>)}</dl></More>
    </li>
  )
}
