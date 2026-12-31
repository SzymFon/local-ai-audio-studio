import type { Model } from './api'
import { useStore } from './store'
import { Field, Select } from './ui'

type Pick = { model?: Model; installed: Model[]; fitting: Model[]; choose: (id: string) => void }
export function ModelPicker({ pick }: { pick: Pick }) {
  if (!pick.model) return null
  return <Field label="Model" hint={pick.model.notes}><Select value={pick.model.id} onChange={pick.choose} options={pick.installed.map(m => [m.id, m.name])} /></Field>
}
/** Shown up front only when nothing that can do the job is installed. */
export function ModelMissing({ pick }: { pick: Pick }) {
  const { modelsReady } = useStore()
  if (!modelsReady || pick.model) return null
  return <div className="rounded-card border border-line bg-raised p-4"><p className="font-semibold">Install a model first</p><p className="mt-1 text-dim">{pick.fitting.map(m => m.name).join(' or ')} can do this. <a className="link" href="#models">Open Model Manager</a></p></div>
}
