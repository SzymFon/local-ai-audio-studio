import { Moon, Sun } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { api, useApi, type System } from '../api'
import { useDraft } from '../drafts'
import { useStore } from '../store'
import { setTheme, useTheme } from '../theme'
import { Button, ErrorNote, Field, Page, Range, Segmented, Select } from '../ui'

interface S { idle_unload_seconds: number; cpu_threads: number; default_format: string; default_sample_rate: number }
const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="card p-6"><h2 className="mb-5 text-md font-semibold">{title}</h2><div className="space-y-6">{children}</div></section>
export function Settings() {
  const s = useStore(), theme = useTheme(), loaded = useApi<S>('/settings'), sys = useApi<System>('/system')
  const [changed, setChanged] = useDraft<Partial<S>>('settings', {}), [error, setError] = useState('')
  const v = loaded.data && { ...loaded.data, ...changed }, set = (p: Partial<S>) => setChanged(o => ({ ...o, ...p })), dirty = !!loaded.data && (Object.keys(changed) as (keyof S)[]).some(k => changed[k] !== loaded.data![k])
  const save = async () => { try { await api('/settings', v, 'PATCH'); await loaded.reload(); setChanged({}); setError(''); s.notify('Settings saved') } catch (e) { setError((e as Error).message) } }
  return (
    <Page title="Settings">
      <form className="mx-auto flex min-h-full max-w-2xl flex-col" onSubmit={e => { e.preventDefault(); save() }}>
        <div className="flex-1 space-y-4 p-6 max-sm:p-4">
          <Section title="Appearance"><div className="flex flex-wrap items-center justify-between gap-3"><span className="text-[13px] font-medium">Theme</span>
            <Segmented label="Theme" value={theme} onChange={setTheme} options={[['dark', <><Moon size={16} />Dark</>], ['light', <><Sun size={16} />Light</>]]} /></div></Section>
          <ErrorNote>{loaded.error}</ErrorNote>
          {v && <>
            <Section title="Performance">
              <Range label="Remove an unused model from memory after" unit="min" value={Math.round(v.idle_unload_seconds / 6) / 10} min={0.5} max={60} step={0.5} onChange={x => set({ idle_unload_seconds: Math.round(x * 60) })} help="Longer waits make the next sound start sooner. Shorter waits free the graphics card for your game editor." />
              <Range label="Processor threads for sound and music" value={v.cpu_threads} min={1} max={sys.data?.cpu_threads ?? 16} step={1} onChange={x => set({ cpu_threads: Math.round(x) })} help="Used the next time a Stable Audio model loads. The number of physical cores usually works best." />
            </Section>
            <Section title="Export defaults"><div className="grid gap-4 sm:grid-cols-2">
              <Field label="Format"><Select value={v.default_format} onChange={x => set({ default_format: x })} options={[['wav', 'WAV, 16-bit'], ['ogg', 'OGG Vorbis']]} /></Field>
              <Field label="Sample rate"><Select value={String(v.default_sample_rate)} onChange={x => set({ default_sample_rate: +x })} options={[['0', 'Keep the original'], ['22050', '22.05 kHz'], ['44100', '44.1 kHz'], ['48000', '48 kHz']]} /></Field></div></Section>
          </>}
          <Section title="Storage and connections"><dl className="space-y-4">
            <div><dt className="text-xs text-dim">Sounds, voices, avatars and models are stored in</dt><dd className="[overflow-wrap:anywhere]">{sys.data?.data_dir}</dd></div>
            <div><dt className="text-xs text-dim">Local API for other tools</dt><dd><a className="link" href="/docs" target="_blank">{location.origin}/docs</a>. It accepts connections from this computer only.</dd></div>
          </dl></Section>
        </div>
        {(dirty || error) && <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-app px-6 py-4"><div className="mr-auto">{error ? <ErrorNote>{error}</ErrorNote> : <span className="text-dim">You have unsaved changes</span>}</div>
          <Button onClick={() => { setChanged({}); setError('') }}>Discard</Button><Button type="submit" variant="primary">Save settings</Button></div>}
      </form>
    </Page>
  )
}
