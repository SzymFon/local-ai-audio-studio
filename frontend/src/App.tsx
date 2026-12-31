import { Boxes, FolderKanban, House, ListMusic, PanelLeftClose, PanelLeftOpen, Settings as SettingsIcon, type LucideIcon } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { IconDefs, Logo, ModuleIcon, MODULES, type Module } from './icons'
import { Dialogues } from './pages/Dialogues'
import { Library } from './pages/Library'
import { Models } from './pages/Models'
import { Overview } from './pages/Overview'
import { Projects } from './pages/Projects'
import { Settings } from './pages/Settings'
import { Sound } from './pages/Sound'
import { Voices } from './pages/Voices'
import { JobCard } from './SoundCard'
import { isActive, useStore } from './store'
import { Dialog, Empty, IconButton, Progress, Select, Tooltips } from './ui'

type Item = [id: string, label: string, icon?: LucideIcon]
const NAV: [string, Item[]][] = [
  ['', [['overview', 'Overview', House]]],
  ['Create', [['sfx', 'Sound Effects'], ['voices', 'Voice Designer'], ['dialogues', 'Dialogues'], ['music', 'Music'], ['ambience', 'Ambience']]],
  ['Library', [['library', 'Asset Library'], ['projects', 'Projects', FolderKanban]]],
  ['System', [['models', 'Model Manager', Boxes], ['settings', 'Settings', SettingsIcon]]],
]
const TITLES = Object.fromEntries(NAV.flatMap(g => g[1]).map(n => [n[0], n[1]]))
const read = () => { const p = location.hash.slice(1); return p in TITLES ? p : 'overview' }
const narrow = matchMedia('(max-width: 899px)')

export function App() {
  const s = useStore()
  const [page, setPage] = useState(read), [queue, setQueue] = useState(false)
  const [folded, setFolded] = useState(localStorage.getItem('sidebar') === 'small'), [tight, setTight] = useState(narrow.matches)
  const small = folded || tight
  useEffect(() => { const f = () => setPage(read()), g = () => setTight(narrow.matches); addEventListener('hashchange', f); narrow.addEventListener('change', g); return () => { removeEventListener('hashchange', f); narrow.removeEventListener('change', g) } }, [])
  // On the root element, so dialogs and messages take the module's colour as well.
  useLayoutEffect(() => { document.title = `${TITLES[page]} - Audio Studio`; document.documentElement.dataset.module = (MODULES as readonly string[]).includes(page) ? page : '' }, [page])
  const fold = () => { localStorage.setItem('sidebar', folded ? 'full' : 'small'); setFolded(!folded) }
  return (
    <div className="flex h-dvh">
      <IconDefs /><Tooltips />
      <a href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')!.focus() }} className="sr-only rounded-ctl bg-raised px-4 py-2 focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50">Skip to content</a>
      <nav aria-label="Main" className={`flex shrink-0 flex-col border-r border-line bg-panel transition-[width] ${small ? 'w-[68px]' : 'w-[236px]'}`}>
        <div className={`flex shrink-0 items-center gap-2.5 ${small ? 'flex-col pb-2 pt-4' : 'h-[72px] pl-5 pr-3'}`}>
          <Logo size={30} />{!small && <span className="flex-1 font-display text-md font-semibold tracking-tight">Audio Studio</span>}
          {!tight && <IconButton label={small ? 'Expand the sidebar' : 'Collapse the sidebar'} data-side={small ? 'right' : undefined} onClick={fold}>{small ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</IconButton>}
        </div>
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 pb-3">
          {NAV.map(([group, items]) => (
            <div key={group} className={group ? small ? 'mt-2 border-t border-line pt-2' : 'mt-5' : ''}>
              {group && !small && <h2 id={`nav-${group}`} className="mb-1 px-2.5 text-xs font-medium text-dim">{group}</h2>}
              <ul aria-label={group || undefined} className="space-y-0.5">{items.map(([id, label, Icon]) => {
                const on = page === id
                return <li key={id} data-module={Icon ? '' : id}><a href={`#${id}`} aria-label={small ? label : undefined} data-tip={small ? label : undefined} data-side="right" aria-current={on ? 'page' : undefined}
                  className={`flex h-10 items-center gap-3 rounded-ctl transition-colors ${small ? 'justify-center' : 'px-2.5'} ${on ? Icon ? 'bg-hover font-semibold text-ink' : 'bg-accent/18 font-semibold text-ink' : 'text-dim hover:bg-raised hover:text-ink'}`}>
                  <span className="grid w-6 shrink-0 place-items-center">{Icon ? <Icon size={19} strokeWidth={1.8} /> : <ModuleIcon module={id as Module} size={24} />}</span>{!small && <span className="truncate">{label}</span>}</a></li>
              })}</ul>
            </div>
          ))}
        </div>
        <Foot small={small} openQueue={() => setQueue(true)} />
      </nav>
      <main id="main" tabIndex={-1} key={page} className="flex min-w-0 flex-1 flex-col focus-visible:outline-none">
        {!s.online && <p role="alert" className="shrink-0 border-b border-bad/40 bg-bad/10 px-6 py-2.5 text-bad">The studio engine is not responding. Restart the app if this does not clear.</p>}
        <div className="min-h-0 flex-1">
          {page === 'sfx' || page === 'music' || page === 'ambience' ? <Sound kind={page} />
            : page === 'voices' ? <Voices /> : page === 'dialogues' ? <Dialogues /> : page === 'library' ? <Library /> : page === 'projects' ? <Projects />
            : page === 'models' ? <Models /> : page === 'settings' ? <Settings /> : <Overview />}
        </div>
      </main>
      {queue && <Queue onClose={() => setQueue(false)} />}
    </div>
  )
}

/** Bottom of the sidebar: what is being made, which project it goes to, and whether the engine is up. */
function Foot({ small, openQueue }: { small: boolean; openQueue: () => void }) {
  const s = useStore(), active = s.jobs.filter(isActive), running = active.find(j => j.status === 'running'), loaded = s.models.find(m => m.loaded)
  const state = !s.online ? 'Engine offline' : active.length ? 'Working' : 'Engine ready', dot = !s.online ? 'bg-bad' : active.length ? 'bg-accent-text breathe' : 'bg-good'
  const detail = loaded ? `${state}, ${loaded.name} in memory` : state
  const project = <Select aria-label="Current project" value={s.project?.id ?? ''} onChange={s.setProject} options={[['', 'No project'], ...s.projects.map(p => [p.id, p.name] as [string, string])]} />
  const row = 'flex h-10 w-full items-center gap-3 rounded-ctl text-dim transition-colors hover:bg-raised hover:text-ink'
  return (
    <div data-module="" className="shrink-0 space-y-2 border-t border-line p-3">
      <button type="button" onClick={openQueue} aria-label={`Generation queue, ${active.length} active`} data-tip={small ? 'Generation queue' : undefined} data-side="right" className={`relative ${row} ${small ? 'justify-center' : 'px-2.5'}`}>
        <span className="grid w-6 place-items-center"><ListMusic size={19} strokeWidth={1.8} /></span>{!small && <span className="flex-1 text-left">Queue</span>}
        {active.length > 0 && <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1.5 text-xs font-semibold tabular-nums text-app ${small ? 'absolute right-0 top-0' : ''}`}>{active.length}</span>}
      </button>
      {running && <Progress value={running.progress} label="Current generation" />}
      {small ? <span className="relative mx-auto grid size-10 place-items-center rounded-ctl border border-line bg-well font-semibold focus-within:outline-2 focus-within:outline-ink" data-tip={`Project: ${s.project?.name ?? 'none'}`} data-side="right">
        <span aria-hidden="true">{s.project?.name[0]?.toUpperCase() ?? <FolderKanban size={17} className="text-dim" />}</span><span className="absolute inset-0 opacity-0 [&>select]:h-full">{project}</span></span>
        : <label className="block"><span className="mb-1 block px-1 text-xs text-dim">Project</span>{project}</label>}
      <a href="#models" aria-label={small ? detail : undefined} data-tip={small ? detail : undefined} data-side="right" className={`flex min-h-8 items-center gap-2.5 rounded-ctl py-1 text-xs text-dim hover:text-ink ${small ? 'justify-center' : 'px-1.5'}`}>
        <span className={`size-2 shrink-0 rounded-full ${dot}`} />{!small && <span className="min-w-0"><span className="block text-ink">{state}</span>{loaded && <span className="block truncate">{loaded.name}</span>}</span>}</a>
    </div>
  )
}

function Queue({ onClose }: { onClose: () => void }) {
  const s = useStore(), active = s.jobs.filter(isActive).reverse(), done = s.jobs.filter(j => !isActive(j)).slice(0, 15)
  return (
    <Dialog title="Generation queue" drawer onClose={onClose}>
      {active.length > 0 && <section><h3 className="mb-2 font-semibold">In progress</h3><ul className="space-y-2.5">{active.map(j => <JobCard key={j.id} job={j} />)}</ul></section>}
      {done.length > 0 && <section><h3 className="mb-2 font-semibold">Finished</h3><ul className="space-y-2.5">{done.map(j => <JobCard key={j.id} job={j} />)}</ul></section>}
      {!s.jobs.length && <Empty title="Nothing here yet">Sounds appear here while they are being made.</Empty>}
    </Dialog>
  )
}
