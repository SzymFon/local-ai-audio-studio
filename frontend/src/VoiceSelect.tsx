import { ChevronDown } from 'lucide-react'
import { useStore } from './store'
import { Menu } from './ui'
import { VoiceAvatar } from './avatars'

/** Pick a saved voice by face and name. `none` is the label of "no voice", `mixed` replaces the current value. */
export function VoiceSelect({ label, value, onChange, projectId, none = 'Default voice', mixed }: { label: string; value: string; onChange: (id: string) => void; projectId?: string; none?: string; mixed?: string }) {
  const s = useStore(), voice = mixed ? undefined : s.voice(value)
  const list = s.voices.filter(v => !v.project_id || v.project_id === projectId || v.id === value)
  return (
    <Menu label={`${label}: ${mixed ?? voice?.name ?? none}`} className="field flex items-center gap-2.5 !py-1 !pl-1.5 text-left" items={[
      { label: none, icon: <VoiceAvatar size={28} />, checked: !mixed && !value, onSelect: () => onChange('') },
      ...list.map(v => ({ label: v.name, hint: v.profile.description || undefined, icon: <VoiceAvatar voice={v} size={28} />, checked: !mixed && v.id === value, onSelect: () => onChange(v.id) })),
    ]}><VoiceAvatar voice={voice} size={28} /><span className={`min-w-0 flex-1 truncate ${voice ? '' : 'text-dim'}`}>{mixed ?? voice?.name ?? none}</span><ChevronDown size={15} className="shrink-0 text-dim" /></Menu>
  )
}
