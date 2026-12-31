import { gb, useApi, type Asset, type System } from '../api'
import { ModuleIcon, type Module } from '../icons'
import { JobCard, SoundCard } from '../SoundCard'
import { isActive, useStore } from '../store'
import { Button, Empty, ErrorNote, Heading, Page } from '../ui'

const TILES: [Module, string, string][] = [
  ['sfx', 'Sound Effects', 'Hits, steps and spells'], ['voices', 'Voice Designer', 'Invent a character voice'], ['dialogues', 'Dialogues', 'Give a script its cast'],
  ['music', 'Music', 'Themes and loops'], ['ambience', 'Ambience', 'Places that sound alive'],
]
export function Overview() {
  const s = useStore()
  const sys = useApi<System>('/system', 0, 10000), recent = useApi<Asset[]>('/assets?saved=all&limit=6', s.version)
  const d = sys.data, active = s.jobs.filter(isActive).reverse(), none = s.modelsReady && !s.models.some(m => m.status === 'installed')
  const problems = d ? [!d.gpu && 'No NVIDIA card was found. Speech models need one.', !d.ffmpeg && 'FFmpeg was not found. OGG export and voice uploads need it.'].filter(Boolean) as string[] : []
  const meters: [string, string, number][] = d ? [
    ...(d.gpu ? [['Graphics memory', `${(d.gpu.vram_used_mb / 1024).toFixed(1)} of ${(d.gpu.vram_total_mb / 1024).toFixed(0)} GB in use`, d.gpu.vram_used_mb / d.gpu.vram_total_mb] as [string, string, number]] : []),
    ['Memory', `${gb(d.ram_total - d.ram_available)} of ${gb(d.ram_total)} in use`, 1 - d.ram_available / d.ram_total],
  ] : []
  return (
    <Page title="Overview">
      <div className="mx-auto max-w-[1400px] space-y-9 p-6 max-sm:p-4">
        {none && <div className="card flex flex-wrap items-center gap-4 p-5"><div className="min-w-0 flex-1 basis-64"><p className="text-md font-semibold">Install a model to begin</p><p className="text-dim">Models are downloaded once and run on this computer.</p></div><Button variant="primary" onClick={() => { location.hash = 'models' }}>Open Model Manager</Button></div>}
        <section aria-label="Create"><Heading>What do you want to make?</Heading>
          <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,170px),1fr))] gap-3">{TILES.map(([id, label, text]) => (
            <li key={id} data-module={id}><a href={`#${id}`} className="card group flex h-full flex-col p-5 transition-colors hover:border-accent/70 hover:bg-raised">
              <ModuleIcon module={id} size={52} className="transition-transform group-hover:-translate-y-0.5" /><span className="mt-4 text-md font-semibold">{label}</span><span className="text-dim">{text}</span></a></li>
          ))}</ul></section>
        {active.length > 0 && <section><Heading>In progress</Heading><ul className="space-y-2.5">{active.map(j => <JobCard key={j.id} job={j} />)}</ul></section>}
        <section><Heading actions={<a href="#library" className="link">Open the library</a>}>Recent sounds</Heading>
          <ErrorNote>{recent.error}</ErrorNote>
          <ul className="space-y-2.5">{recent.data?.map(a => <SoundCard key={a.id} asset={a} compact />)}</ul>
          {recent.data?.length === 0 && <Empty title="No sounds yet">Pick something to make above, and it appears here.</Empty>}</section>
        <section><Heading>This computer</Heading><ErrorNote>{sys.error}</ErrorNote>
          {problems.map(p => <p key={p} className="mb-3 text-bad">{p}</p>)}
          {d && <dl className="card grid grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))] gap-x-8 gap-y-5 p-5">
            {meters.map(([k, v, part]) => <div key={k}><dt className="text-xs text-dim">{k}</dt><dd>{v}<div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-hover"><div className="h-full rounded-full bg-dim" style={{ width: `${part * 100}%` }} /></div></dd></div>)}
            {([['Graphics card', d.gpu?.name ?? 'None'], ['Free disk space', gb(d.disk_free)], ['Model in memory', s.models.find(m => m.id === d.loaded_model)?.name ?? 'None']] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-dim">{k}</dt><dd>{v}</dd></div>)}
          </dl>}</section>
      </div>
    </Page>
  )
}
