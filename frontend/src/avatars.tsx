import { ImageUp, Pencil, UserRound } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { api, type Voice } from './api'
import { Actions, Button, Dialog, ErrorNote, Group } from './ui'

/** What a voice stores: a built-in picture, an uploaded file name, or neither, which shows initials. */
export interface Avatar { preset: string; color: string; image?: string }
/** An avatar being chosen. `upload` is a new square picture that is not saved yet. */
export interface AvatarDraft extends Avatar { upload?: string }
export const NO_AVATAR: AvatarDraft = { preset: '', color: '' }

const COLORS: [string, string][] = [['#4389e8', 'Blue'], ['#9865dd', 'Purple'], ['#d96a9f', 'Pink'], ['#d9a437', 'Amber'], ['#43b49d', 'Teal'], ['#529ab3', 'Cyan'], ['#5b6070', 'Slate'], ['#d8d2c6', 'Sand']]

/* Original pictures, drawn here so they need no files and no network. */
const EYE = '#2b2532'
const body = (cloth: string) => <><path d="M9 64c0-12 9-18 23-18s23 6 23 18z" fill={cloth} /><path d="M32 46c14 0 23 6 23 18H42c0-9-3-15-10-18z" fill="#000" opacity=".12" /></>
const head = (skin: string) => <><rect x="27" y="37" width="10" height="13" rx="5" fill={skin} /><rect x="27" y="40" width="10" height="6" fill="#000" opacity=".14" /><rect x="19" y="16" width="26" height="28" rx="13" fill={skin} /></>
const eyes = <><circle cx="27" cy="31" r="1.9" fill={EYE} /><circle cx="37" cy="31" r="1.9" fill={EYE} /></>
const smile = <path d="M28.500 37.500q3.500 2.600 7 0" stroke={EYE} strokeWidth="1.700" strokeLinecap="round" fill="none" />
const PRESETS: Record<string, [string, ReactNode]> = {
  smith: ['Blacksmith', <>{body('#6b4a35')}{head('#c98d66')}<path d="M18.500 28c0 17 5 24 13.500 24s13.500-7 13.500-24c-2 6-5 7.500-8.500 6.500q-5-2-10 0c-3.500 1-6.500-.5-8.500-6.500z" fill="#5a3524" /><path d="M19 25.500a13 12 0 0 1 26 0z" fill="#c98d66" /><rect x="18.500" y="20.500" width="27" height="5" rx="2.500" fill="#d2523f" />{eyes}<path d="M29 40q3 1.800 6 0" stroke="#e9c3a5" strokeWidth="1.700" strokeLinecap="round" fill="none" /></>],
  knight: ['Knight', <>{body('#8a93a3')}<path d="M33 14C30 5 40 1 49 6c-6 1-9 4-9 10z" fill="#d2523f" /><path d="M17 30a15 15 0 0 1 30 0v11c0 4-7 8-15 8s-15-4-15-8z" fill="#c4cbd6" /><path d="M32 15a15 15 0 0 1 15 15v11c0 4-7 8-15 8z" fill="#000" opacity=".13" /><rect x="21" y="27.500" width="22" height="5" rx="2.500" fill={EYE} /><path d="M32 15v12M27 38v5M32 38v6M37 38v5" stroke="#7d8696" strokeWidth="2" strokeLinecap="round" /></>],
  wizard: ['Wizard', <>{body('#4b3f8f')}{head('#efc7a4')}<path d="M19 30c0 14 4 32 13 32s13-18 13-32c-2 5-5 6-8 5q-5-2-10 0c-3 1-6 0-8-5z" fill="#eceaf2" />{eyes}<path d="M15 21 33 1.500c2 0 4 1.500 4.500 4L49 21z" fill="#5f50b5" /><path d="M33 1.500c2 0 4 1.500 4.500 4L49 21H36z" fill="#000" opacity=".15" /><ellipse cx="32" cy="21.500" rx="20" ry="4" fill="#4b3f8f" /><path d="m30 9 1.200 2.600 2.800.3-2.100 1.900.6 2.800-2.500-1.400-2.500 1.400.6-2.800-2.100-1.900 2.800-.3z" fill="#ffd573" /></>],
  elf: ['Elf', <><rect x="15" y="15" width="34" height="37" rx="15" fill="#e8c56b" />{body('#3f7d5a')}<path d="M20 27 7 20.500C9 31 14 36 21 36zM44 27l13-6.500C55 31 50 36 43 36z" fill="#eabf9c" />{head('#f6d3b3')}<path d="M18.500 30C18 19 24 13 32 13s14 6 13.500 17c-3-7-7-9.500-10-10-3 4-10 4-17 10z" fill="#f2d384" />{eyes}{smile}</>],
  queen: ['Queen', <><rect x="14" y="15" width="36" height="42" rx="17" fill="#3a2430" />{body('#a83b62')}{head('#8f5b41')}<path d="M18.500 30c0-9 5-14 13.500-14s13.500 5 13.500 14c-4-6-8-8-13.500-8s-9.500 2-13.500 8z" fill="#3a2430" /><path d="M20 17.500 17.500 5.500l7.500 5 7-8 7 8 7.500-5L44 17.500q-12 3-24 0z" fill="#f2bd4b" /><circle cx="32" cy="12.500" r="2.200" fill="#d2523f" />{eyes}<path d="M29 37.800q3 2.200 6 0" stroke="#e8879b" strokeWidth="2.200" strokeLinecap="round" fill="none" /></>],
  heroine: ['Adventurer', <><path d="M14 30a18 17 0 0 1 36 0v13c0 4-4 7-8 7H22c-4 0-8-3-8-7z" fill="#b8492c" />{body('#4a6fa0')}{head('#f3cba9')}<path d="M18.500 31C17 19 24 12 33 12c8 0 13 6 12.500 17-7 .5-15-2-19-7-1 4-4 7-8 9z" fill="#d65f39" />{eyes}{smile}<circle cx="24.500" cy="35.500" r="2" fill="#e88f74" opacity=".5" /><circle cx="39.500" cy="35.500" r="2" fill="#e88f74" opacity=".5" /></>],
  bard: ['Bard', <>{body('#2f8a7a')}{head('#dba27c')}<path d="M19 29c-1-7 3-12 13-12s14 5 13 12l-3-6H22z" fill="#6a3f28" />{eyes}<path d="M27.500 36.500q2-2 4.500-.5 2.500-1.500 4.500.5" stroke="#6a3f28" strokeWidth="2.200" strokeLinecap="round" fill="none" /><path d="M30 40q2 1.300 4 0" stroke={EYE} strokeWidth="1.600" strokeLinecap="round" fill="none" /><path d="M13 21c2-10 12-14 22-12 9 1.500 14 6 16 11-12-3-26-3-38 1z" fill="#3aa18f" /><path d="M41 12C42 5 48 1 56 2c-1 8-6 13-13 13z" fill="#ffd573" /><path d="M42 14 52 5" stroke="#c98f2b" strokeWidth="1.500" strokeLinecap="round" /></>],
  rogue: ['Rogue', <>{body('#2f3340')}<path d="M12 50C10 24 20 7 32 7s22 17 20 43c-7 5-33 5-40 0z" fill="#444a5b" /><path d="M32 7c12 0 22 17 20 43-3 2-10 3.500-17 3.700 8-14 6-34-3-46.700z" fill="#000" opacity=".15" /><path d="M19 32c0-9 5-15 13-15s13 6 13 15-5 13-13 13-13-4-13-13z" fill="#d9a483" /><path d="M19 34q13-4 26 0c-.5 8-5 12-13 12s-12.500-4-13-12z" fill="#8d2f3c" />{eyes}<path d="m24 26.500 5 1.500M40 26.500l-5 1.500" stroke={EYE} strokeWidth="1.700" strokeLinecap="round" /></>],
  pirate: ['Pirate', <>{body('#e9e2d4')}{head('#c08259')}<path d="M18.500 26C18 16 24 11 32 11s14 5 13.500 15q-13-5-27 0z" fill="#c8413c" /><path d="M45 21c5-2 8 0 9 3-3 0-4 1-5 4-2-1-4-3-4-7z" fill="#a5302f" /><circle cx="26" cy="17" r="1.500" fill="#fff" /><circle cx="33" cy="15.500" r="1.500" fill="#fff" /><circle cx="39" cy="19" r="1.500" fill="#fff" /><path d="m19 26 26 8" stroke={EYE} strokeWidth="1.700" /><ellipse cx="27" cy="30.500" rx="4.600" ry="4.200" fill={EYE} /><circle cx="37.500" cy="31" r="1.900" fill={EYE} /><path d="M25 38c3-3 5-2 7-1 2-1 4-2 7 1-3 2-5 1.500-7 .5-2 1-4 1.500-7-.5z" fill="#3b2520" /></>],
  elder: ['Elder', <>{body('#7a6a8e')}<circle cx="32" cy="10" r="7" fill="#d5d3dc" />{head('#e9bd9d')}<path d="M18 31c-1-11 5-17 14-17s15 6 14 17c-3-6-6-9-14-9s-11 3-14 9z" fill="#e6e4ec" />{eyes}<circle cx="27" cy="31" r="4.800" stroke="#6b5f7c" strokeWidth="1.700" fill="#fff" fillOpacity=".25" /><circle cx="37" cy="31" r="4.800" stroke="#6b5f7c" strokeWidth="1.700" fill="#fff" fillOpacity=".25" /><path d="M29 39.500q3 2 6 0" stroke={EYE} strokeWidth="1.600" strokeLinecap="round" fill="none" /></>],
  merchant: ['Merchant', <>{body('#b06a2c')}{head('#a56a47')}<path d="M19.500 33c1 11 5 16 12.500 16s11.500-5 12.500-16c-2 3-4 4-7 3.500q-5.500-2-11 0c-3 .5-5-.5-7-3.500z" fill="#2c1e1c" />{eyes}<path d="M29 41q3 2 6 0" stroke="#e7b796" strokeWidth="1.700" strokeLinecap="round" fill="none" /><path d="M16 25C13 13 22 6 32 6s19 7 16 19q-16-6-32 0z" fill="#f0e6d2" /><path d="M17 21C24 11 38 9 47 14M22 10c8 0 18 4 25 12" stroke="#cdbd9c" strokeWidth="2" fill="none" /><circle cx="32" cy="17" r="3.200" fill="#43b49d" /></>],
  robot: ['Robot', <>{body('#5f7f93')}<path d="M32 14V6" stroke="#93b3c4" strokeWidth="3" /><circle cx="32" cy="5.500" r="3.500" fill="#ffb84d" /><rect x="12" y="25" width="40" height="10" rx="4" fill="#5f7f93" /><rect x="16" y="13" width="32" height="32" rx="9" fill="#a9c8d8" /><path d="M39 13a9 9 0 0 1 9 9v14a9 9 0 0 1-9 9z" fill="#000" opacity=".1" /><rect x="20" y="21" width="24" height="12" rx="6" fill="#22303a" /><circle cx="27" cy="27" r="2.800" fill="#6cf0e0" /><circle cx="37" cy="27" r="2.800" fill="#6cf0e0" /><path d="M26 39h12" stroke="#5f7f93" strokeWidth="2.600" strokeLinecap="round" strokeDasharray="0 4" /></>],
  goblin: ['Goblin', <>{body('#7b5a3a')}<path d="M21 26 3 21c2 9 9 15 18 15zM43 26l18-5c-2 9-9 15-18 15z" fill="#6d9a45" />{head('#84b655')}<path d="M27 18q5-5 3-9 6 3 6 9z" fill="#2f3a26" /><circle cx="26.500" cy="30" r="3.600" fill="#ffe27a" /><circle cx="37.500" cy="30" r="3.600" fill="#ffe27a" /><circle cx="27" cy="30.500" r="1.600" fill={EYE} /><circle cx="37" cy="30.500" r="1.600" fill={EYE} /><path d="M25.500 38q6.500 3.500 13 0" stroke={EYE} strokeWidth="1.800" strokeLinecap="round" fill="none" /><path d="m28 38.800 1.300-3.300 1.500 3.700zM34 39.200l1.300-3.500 1.400 3.100z" fill="#fff" /></>],
  ghost: ['Ghost', <><path d="M13 30a19 19 0 0 1 38 0v29c0 2-2.500 2.500-4 1l-4-4-5.500 5q-1.500 1.300-3 0L32 58l-3 3q-1.500 1.300-3 0L21 56l-4 4c-1.500 1.500-4 1-4-1z" fill="#f1f3fb" /><path d="M40 13a19 19 0 0 1 11 17v29c0 2-2.500 2.500-4 1l-4-4-3 2.700z" fill="#7e87b5" opacity=".28" /><ellipse cx="26" cy="29" rx="3" ry="4.200" fill={EYE} /><ellipse cx="38" cy="29" rx="3" ry="4.200" fill={EYE} /><ellipse cx="32" cy="39" rx="3.600" ry="4.600" fill={EYE} /></>],
  skeleton: ['Skeleton', <>{body('#383c49')}<path d="M32 9c10 0 16 7 16 16 0 6-2 9-5 11v6c0 3-2 5-5 5H26c-3 0-5-2-5-5v-6c-3-2-5-5-5-11 0-9 6-16 16-16z" fill="#ece8dc" /><path d="M32 9c10 0 16 7 16 16 0 6-2 9-5 11v6c0 3-2 5-5 5h-3c5-12 5-27-3-38z" fill="#000" opacity=".08" /><circle cx="25" cy="27" r="5" fill={EYE} /><circle cx="39" cy="27" r="5" fill={EYE} /><circle cx="25.500" cy="27.500" r="1.500" fill="#6cf0e0" /><circle cx="38.500" cy="27.500" r="1.500" fill="#6cf0e0" /><path d="m32 32-2 4h4z" fill={EYE} /><path d="M27.500 41v5M32 41v5M36.500 41v5" stroke="#b7b09d" strokeWidth="1.800" strokeLinecap="round" /></>],
}

const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
const initials = (name: string) => { const w = name.trim().split(/[\s_-]+/).filter(Boolean); return ((w[0]?.[0] ?? '') + (w.length > 1 ? w[1][0] : '')).toUpperCase() }
const dark = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return r * .299 + g * .587 + b * .114 < 110 }

export function AvatarView({ name, avatar, url, size = 40, className = '' }: { name: string; avatar?: AvatarDraft | null; url?: string; size?: number; className?: string }) {
  const color = avatar?.color || COLORS[hash(name) % 6][0], src = avatar?.upload ?? (avatar?.image ? url : undefined), picture = avatar?.preset ? PRESETS[avatar.preset]?.[1] : undefined
  return (
    <span aria-hidden="true" style={{ width: size, height: size, background: color, borderRadius: Math.round(size * .3), fontSize: size * .38, color: dark(color) ? '#fff' : '#0b0c10' }}
      className={`grid shrink-0 select-none place-items-center overflow-hidden font-semibold leading-none ${className}`}>
      {src ? <img src={src} alt="" className="size-full object-cover" /> : picture ? <svg viewBox="0 0 64 64" className="size-full">{picture}</svg> : initials(name) || <UserRound size={size * .5} />}
    </span>
  )
}
/** The saved picture of a voice, or a neutral placeholder when a character uses the model's default voice. */
export function VoiceAvatar({ voice: v, size = 40 }: { voice?: Pick<Voice, 'id' | 'name' | 'avatar'>; size?: number }) {
  if (!v) return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: Math.round(size * .3) }} className="grid shrink-0 place-items-center bg-raised text-dim"><UserRound size={size * .5} /></span>
  return <AvatarView name={v.name} avatar={v.avatar} url={v.avatar?.image && `/api/voices/${v.id}/avatar?v=${v.avatar.image}`} size={size} />
}

/** Send the chosen avatar to the studio. Pictures are kept in the local data folder. */
export async function saveAvatar(id: string, a: AvatarDraft, before?: Avatar | null) {
  if (a.upload) {
    const f = new FormData()
    f.set('file', await (await fetch(a.upload)).blob(), 'avatar'); f.set('color', a.color)
    return api(`/voices/${id}/avatar`, f)
  }
  if (before?.image && !a.image) await api(`/voices/${id}/avatar`, undefined, 'DELETE')
  if (a.preset || a.color || before) return api(`/voices/${id}/avatar`, { preset: a.preset, color: a.color }, 'PUT')
}

/** Crop to a centred square and shrink, so any photo becomes a small local file without its metadata. */
async function square(file: File, side = 384): Promise<string> {
  const img = await createImageBitmap(file).catch(() => { throw new Error('That file could not be read as a picture. Use PNG, JPEG or WebP.') })
  const c = document.createElement('canvas'), n = Math.min(img.width, img.height)
  c.width = c.height = side
  c.getContext('2d')!.drawImage(img, (img.width - n) / 2, (img.height - n) / 2, n, n, 0, 0, side, side)
  img.close()
  return c.toDataURL('image/webp', .9)
}

export function AvatarPicker({ name, value, url, onSave, onClose }: { name: string; value: AvatarDraft; url?: string; onSave: (a: AvatarDraft) => Promise<unknown> | void; onClose: () => void }) {
  const [a, setA] = useState(value), [error, setError] = useState(''), [busy, setBusy] = useState(false), file = useRef<HTMLInputElement>(null)
  const pick = async (f?: File) => { if (!f) return; setError(''); try { const upload = await square(f); setA(o => ({ preset: '', color: o.color, upload })) } catch (e) { setError((e as Error).message) } }
  const has = a.preset || a.upload || a.image, shade = a.color || COLORS[hash(name) % 6][0]
  return (
    <Dialog title="Avatar" onClose={onClose}>
      <div className="flex items-center gap-5" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}>
        <AvatarView name={name} avatar={a} url={url} size={88} />
        <div className="space-y-2"><div className="flex flex-wrap gap-2"><Button icon={<ImageUp size={16} />} onClick={() => file.current!.click()}>Upload a picture</Button>{has && <Button variant="quiet" onClick={() => setA({ preset: '', color: a.color })}>Remove picture</Button>}</div>
          <p className="text-xs text-dim">Pictures stay on this computer. Large ones are cropped to a square.</p></div>
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden aria-label="Avatar picture file" onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      <Group label="Characters"><div className="grid grid-cols-5 gap-2 sm:grid-cols-8">{Object.entries(PRESETS).map(([id, [label]]) => (
        <button key={id} type="button" aria-label={label} data-tip={label} aria-pressed={a.preset === id} onClick={() => setA({ preset: id, color: a.color })} className={`grid aspect-square place-items-center rounded-card border-2 p-0.5 transition-colors ${a.preset === id ? 'border-accent-text' : 'border-transparent hover:border-line-strong'}`}>
          <AvatarView name={label} avatar={{ preset: id, color: shade }} size={44} /></button>
      ))}</div></Group>
      <Group label="Background"><div className="flex flex-wrap items-center gap-2">{COLORS.map(([c, label]) => (
        <button key={c} type="button" aria-label={label} data-tip={label} aria-pressed={shade === c} onClick={() => setA({ ...a, color: c })} style={{ background: c }} className={`size-8 rounded-full ring-offset-3 ring-offset-panel ${shade === c ? 'ring-2 ring-ink' : 'hover:ring-2 hover:ring-line-strong'}`} />
      ))}
        <label className="ml-1 flex h-8 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-[13px] text-dim hover:text-ink"><input type="color" value={shade} onChange={e => setA({ ...a, color: e.target.value })} className="size-5 cursor-pointer rounded-full border-0 bg-transparent p-0" />Custom</label></div></Group>
      <ErrorNote>{error}</ErrorNote>
      <Actions><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy} onClick={async () => { setBusy(true); try { await onSave(a); onClose() } catch (e) { setError((e as Error).message); setBusy(false) } }}>Use this avatar</Button></Actions>
    </Dialog>
  )
}
/** An avatar that opens the picker. */
export function AvatarButton({ name, value, url, size = 64, onSave }: { name: string; value: AvatarDraft; url?: string; size?: number; onSave: (a: AvatarDraft) => Promise<unknown> | void }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" aria-label={`Change avatar${name ? ` of ${name}` : ''}`} data-tip="Change avatar" onClick={() => setOpen(true)} className="group relative shrink-0 rounded-[30%]">
      <AvatarView name={name} avatar={value} url={url} size={size} />
      <span className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full border border-line bg-raised text-dim transition-colors group-hover:bg-accent group-hover:text-accent-ink"><Pencil size={12} /></span>
    </button>
    {open && <AvatarPicker name={name} value={value} url={url} onSave={onSave} onClose={() => setOpen(false)} />}
  </>
}
