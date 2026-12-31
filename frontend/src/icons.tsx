import type { Kind } from './api'

/** Original picture icons. Each is built from three tones of its module colour plus a soft highlight, which gives the slightly raised look. */
export type Module = 'sfx' | 'voices' | 'dialogues' | 'music' | 'ambience' | 'library'
export const MODULES = ['sfx', 'voices', 'dialogues', 'music', 'ambience', 'library'] as const
export const MODULE_OF: Record<Kind, Module> = { sfx: 'sfx', music: 'music', ambience: 'ambience', speech: 'dialogues', 'voice-design': 'voices' }
/** light, base, deep */
const TONES: Record<Module, [string, string, string]> = {
  sfx: ['#8fc0ff', '#4389e8', '#2459ae'], voices: ['#cfaaff', '#9865dd', '#643aa8'], dialogues: ['#ffabcf', '#d96a9f', '#a03d70'],
  music: ['#ffd985', '#d9a437', '#9c6c14'], ambience: ['#93ecd8', '#43b49d', '#1f7867'], library: ['#9fdcf0', '#529ab3', '#2b6579'],
}

/** Gradients shared by every icon on the page. Render once. */
export function IconDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true"><defs>
      {MODULES.map(m => { const [hi, base, lo] = TONES[m]; return [
        <linearGradient key={m + 1} id={`ic-${m}`} x1=".2" y1="0" x2=".7" y2="1"><stop offset="0" stopColor={hi} /><stop offset=".5" stopColor={base} /><stop offset="1" stopColor={lo} /></linearGradient>,
        <linearGradient key={m + 2} id={`ic-${m}-deep`} x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stopColor={base} /><stop offset="1" stopColor={lo} /></linearGradient>,
        <linearGradient key={m + 3} id={`ic-${m}-hi`} x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor={hi} /></linearGradient>,
      ] })}
    </defs></svg>
  )
}

const shine = { stroke: '#fff', strokeOpacity: .7, strokeWidth: 1.6, strokeLinecap: 'round' as const, fill: 'none' }
const PICTURES: Record<Module, (f: string, deep: string, hi: string) => React.ReactNode> = {
  sfx: (f, deep, hi) => <>
    <path d="M22.5 11.2a7 7 0 0 1 0 9.6" stroke={hi} strokeWidth="3" strokeLinecap="round" fill="none" />
    <path d="M25.8 7a12.6 12.6 0 0 1 0 18" stroke={f} strokeWidth="3" strokeLinecap="round" fill="none" />
    <rect x="2" y="10.5" width="10" height="11" rx="3.5" fill={deep} />
    <path d="M7.5 11.4 15.2 5a2.2 2.2 0 0 1 3.6 1.7v18.6a2.2 2.2 0 0 1-3.6 1.7l-7.7-6.4z" fill={f} />
    <path d="M10.6 11.8l4.6-3.8" {...shine} />
  </>,
  voices: (f, deep, hi) => <>
    <path d="M6.8 14.5v1a9.2 9.2 0 0 0 18.4 0v-1" stroke={deep} strokeWidth="3" strokeLinecap="round" fill="none" />
    <path d="M16 25v2.5" stroke={deep} strokeWidth="3.4" strokeLinecap="round" /><rect x="9.5" y="26.2" width="13" height="4" rx="2" fill={f} />
    <rect x="10" y="1.8" width="12" height="20" rx="6" fill={f} />
    <path d="M17.6 9h4.4M17.6 12.6h4.4" stroke={hi} strokeWidth="1.8" strokeLinecap="round" opacity=".85" />
    <path d="M13 7.6v5.6" {...shine} />
  </>,
  dialogues: (f, deep, hi) => <>
    <path d="M15.5 3H25a5 5 0 0 1 5 5v6.6a5 5 0 0 1-5 5h-.2v3.2c0 .9-1 1.3-1.6.7L19.4 19.600H15.500a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5z" fill={deep} />
    <path d="M7 9h10.500a5 5 0 0 1 5 5v5.600a5 5 0 0 1-5 5h-4.700l-4.400 4c-.6.6-1.600.1-1.600-.7v-3.300A5 5 0 0 1 2 19.600V14a5 5 0 0 1 5-5z" fill={f} />
    <circle cx="7.600" cy="17" r="1.700" fill={hi} /><circle cx="12.300" cy="17" r="1.700" fill={hi} /><circle cx="17" cy="17" r="1.700" fill={hi} />
    <path d="M6.500 11.800h5" {...shine} />
  </>,
  music: (f, deep) => <>
    <path d="M11.500 24V8.500M25.500 20.500V5" stroke={deep} strokeWidth="3.400" strokeLinecap="round" />
    <path d="M9.800 7.400a2.600 2.600 0 0 1 2-2.500l12.300-2.800a2.500 2.500 0 0 1 3.100 2.400v4.400L9.800 12.800z" fill={f} />
    <ellipse cx="8" cy="24.600" rx="5.600" ry="4.600" transform="rotate(-14 8 24.600)" fill={f} /><ellipse cx="22" cy="21" rx="5.600" ry="4.600" transform="rotate(-14 22 21)" fill={f} />
    <path d="M12.600 7.500l7-1.600M5.400 23.200c.5-.9 1.300-1.500 2.300-1.700M19.400 19.600c.5-.9 1.300-1.500 2.300-1.700" {...shine} />
  </>,
  ambience: (f, deep, hi) => <>
    <circle cx="21.500" cy="10" r="7" fill={hi} />
    <path d="M9 22.500a6.800 6.800 0 0 1-.7-13.500 8.200 8.200 0 0 1 15.300 2.200A5.700 5.700 0 0 1 23.500 22.500z" fill={f} />
    <path d="M10 26v2M16 25.600v3.800M22 26v2" stroke={deep} strokeWidth="3" strokeLinecap="round" />
    <path d="M10.800 10.200a5.200 5.200 0 0 1 3.600-2.400" {...shine} />
  </>,
  library: (f, deep, hi) => <>
    <path d="M3 8.500A3.500 3.500 0 0 1 6.500 5h5.300c1 0 1.900.4 2.600 1.100l1.700 1.900h9.400A3.500 3.500 0 0 1 29 11.500V22H3z" fill={deep} />
    <rect x="2" y="11.500" width="28" height="16" rx="4" fill={f} />
    <path d="M10 18v3M14 16v7M18 17.200v4.600M22 18.400v2.200" stroke={hi} strokeWidth="2.200" strokeLinecap="round" />
    <path d="M6 14.300h7" {...shine} />
  </>,
}
export function ModuleIcon({ module: m, size = 24, className }: { module: Module; size?: number; className?: string }) {
  return <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" className={`shrink-0 ${className ?? ''}`}>{PICTURES[m](`url(#ic-${m})`, `url(#ic-${m}-deep)`, `url(#ic-${m}-hi)`)}</svg>
}

/** The app mark: one waveform in the colours of the five creative modules. */
export function Logo({ size = 32 }: { size?: number }) {
  return <img src="/icon.svg" alt="" width={size} height={size} className="shrink-0" />
}
