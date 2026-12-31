import { Check as Tick, ChevronDown, Minus, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type FormEvent, type ReactNode } from 'react'
import type { ParamSpec, Params } from './api'
import { ModuleIcon, type Module } from './icons'

/* ---------- actions ---------- */
type Variant = 'primary' | 'plain' | 'quiet' | 'danger'
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink font-semibold hover:brightness-110 disabled:bg-raised disabled:text-dim',
  plain: 'border border-line bg-raised text-ink hover:bg-hover hover:border-line-strong',
  quiet: 'text-dim hover:bg-raised hover:text-ink',
  danger: 'border border-line bg-raised text-bad hover:bg-bad/15 hover:border-bad/50',
}
export function Button({ variant = 'plain', size = 'md', icon, children, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; icon?: ReactNode }) {
  return (
    <button type="button" {...p} className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-ctl transition disabled:cursor-not-allowed disabled:hover:brightness-100 ${variant === 'primary' ? '' : 'disabled:opacity-45'} ${{ sm: 'h-8 px-3 text-[13px]', md: 'h-10 px-4', lg: 'h-11 px-5 text-[15px]' }[size]} ${VARIANTS[variant]} ${className}`}>
      {icon}{children}
    </button>
  )
}
const ICON_BUTTON = 'grid size-8 shrink-0 place-items-center rounded-ctl transition-colors hover:bg-hover hover:text-ink disabled:opacity-45'
export function IconButton({ label, children, active, className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return <button type="button" aria-label={label} data-tip={label} aria-pressed={active} {...p} className={`${ICON_BUTTON} ${active ? 'text-accent-text' : 'text-dim'} ${className}`}>{children}</button>
}
export function IconLink({ label, children, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { label: string }) {
  return <a aria-label={label} data-tip={label} {...p} className={`${ICON_BUTTON} text-dim`}>{children}</a>
}

export interface MenuItem { label: string; hint?: string; icon?: ReactNode; checked?: boolean; danger?: boolean; onSelect: () => void }
/** A button that opens a list. Uses the browser's popover, so it also works on top of dialogs and closes with Escape. */
export function Menu({ label, items, children, className = '', tip, disabled }: { label: string; items: MenuItem[]; children: ReactNode; className?: string; tip?: boolean; disabled?: boolean }) {
  const id = useId(), button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null)
  const [style, setStyle] = useState<React.CSSProperties>({}), [open, setOpen] = useState(false)
  const place = () => {
    const r = button.current!.getBoundingClientRect(), below = innerHeight - r.bottom, up = below < 280 && r.top > below
    setStyle({
      ...(up ? { bottom: innerHeight - r.top + 6, maxHeight: r.top - 16 } : { top: r.bottom + 6, maxHeight: below - 16 }),
      ...(r.left + 240 > innerWidth ? { right: Math.max(8, innerWidth - r.right) } : { left: r.left }), minWidth: Math.max(200, r.width), maxWidth: 'calc(100vw - 16px)',
    })
  }
  useEffect(() => {
    if (!open) return
    const box = list.current!, all = () => [...box.querySelectorAll<HTMLButtonElement>('button')]
    ;(all().find(b => b.getAttribute('aria-checked') === 'true') ?? all()[0])?.focus()
    const scroll = (e: Event) => { if (!box.contains(e.target as Node)) box.hidePopover() }
    addEventListener('scroll', scroll, true)
    return () => removeEventListener('scroll', scroll, true)
  }, [open])
  const radio = items.some(i => i.checked !== undefined)
  return <>
    <button ref={button} type="button" popoverTarget={id} aria-haspopup="menu" aria-expanded={open} aria-label={label} data-tip={tip ? label : undefined} disabled={disabled} className={className}>{children}</button>
    <div ref={list} id={id} popover="auto" role="menu" aria-label={label} style={style} onBeforeToggle={e => (e as unknown as ToggleEvent).newState === 'open' && place()}
      onToggle={e => setOpen((e as unknown as ToggleEvent).newState === 'open')} onClick={e => e.stopPropagation()}
      onKeyDown={e => {
        const all = [...list.current!.querySelectorAll<HTMLButtonElement>('button')], i = all.indexOf(document.activeElement as HTMLButtonElement)
        const to = { ArrowDown: (i + 1) % all.length, ArrowUp: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key]
        if (to !== undefined) { e.preventDefault(); all[to].focus() }
        if (e.key === 'Tab') list.current!.hidePopover()
      }}
      className="fixed inset-auto m-0 overflow-y-auto rounded-card border border-line bg-panel p-1.5 text-ink shadow-pop">
      {items.map((x, n) => (
        <button key={n} type="button" role={radio ? 'menuitemradio' : 'menuitem'} aria-checked={radio ? !!x.checked : undefined} onClick={() => { list.current!.hidePopover(); x.onSelect() }}
          className={`flex w-full items-center gap-2.5 rounded-ctl px-2.5 py-2 text-left hover:bg-raised focus-visible:bg-raised focus-visible:outline-none ${x.danger ? 'text-bad' : ''}`}>
          {x.icon}<span className="min-w-0 flex-1"><span className="block truncate">{x.label}</span>{x.hint && <span className="block truncate text-xs text-dim">{x.hint}</span>}</span>{x.checked && <Tick size={16} className="text-accent-text" />}
        </button>
      ))}
    </div>
  </>
}

/** One tooltip for the whole app. Any element with data-tip gets it, on hover and on keyboard focus. */
export function Tooltips() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = ref.current!
    let timer = 0, on: Element | null = null
    const hide = () => { clearTimeout(timer); on = null; if (box.matches(':popover-open')) box.hidePopover() }
    const show = (el: HTMLElement) => {
      if (!el.isConnected || !el.dataset.tip) return
      box.textContent = el.dataset.tip
      box.showPopover()
      const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), side = el.dataset.side === 'right'
      const x = side ? r.right + 10 : r.left + r.width / 2 - b.width / 2, y = side ? r.top + r.height / 2 - b.height / 2 : r.top - b.height - 6 < 4 ? r.bottom + 6 : r.top - b.height - 6
      box.style.left = `${Math.min(innerWidth - b.width - 6, Math.max(6, x))}px`; box.style.top = `${y}px`
    }
    const over = (e: Event) => {
      const el = (e.target as Element).closest?.('[data-tip]') as HTMLElement | null
      if (el === on) return
      hide()
      if (el) { on = el; timer = window.setTimeout(show, 350, el) }
    }
    const focus = (e: Event) => { const el = e.target as HTMLElement; hide(); if (el.dataset?.tip && el.matches(':focus-visible')) { on = el; show(el) } }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
    addEventListener('pointerover', over); addEventListener('focusin', focus); addEventListener('focusout', hide); addEventListener('pointerdown', hide); addEventListener('keydown', key); addEventListener('scroll', hide, true)
    return () => { hide(); removeEventListener('pointerover', over); removeEventListener('focusin', focus); removeEventListener('focusout', hide); removeEventListener('pointerdown', hide); removeEventListener('keydown', key); removeEventListener('scroll', hide, true) }
  }, [])
  return <div ref={ref} popover="manual" role="tooltip" className="pointer-events-none fixed inset-auto m-0 max-w-64 rounded-sm border border-line bg-raised px-2 py-1 text-xs text-ink shadow-pop" />
}

/* ---------- form controls ---------- */
export function Field({ label, hint, aside, children }: { label: string; hint?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return <label className="block"><span className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px] font-medium">{label}{aside && <span className="text-xs font-normal text-dim">{aside}</span>}</span>{children}{hint && <span className="mt-1.5 block text-xs text-dim">{hint}</span>}</label>
}
/** Like Field, for a set of controls that together have one label. */
export function Group({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  const id = useId()
  return <div role="group" aria-labelledby={id}><p id={id} className="mb-1.5 text-[13px] font-medium">{label}</p>{children}{hint && <p className="mt-1.5 text-xs text-dim">{hint}</p>}</div>
}
export function Select({ value, onChange, options, ...p }: { value: string; onChange: (v: string) => void; options: (string | [string, string])[]; disabled?: boolean; 'aria-label'?: string }) {
  return (
    <select className="field truncate" value={value} onChange={e => onChange(e.target.value)} {...p}>
      {options.map(o => { const [v, l] = typeof o === 'string' ? [o, o] : o; return <option key={v} value={v}>{l}</option> })}
    </select>
  )
}
export function Check({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex cursor-pointer items-start gap-2.5"><input type="checkbox" className="mt-px shrink-0" checked={checked} onChange={e => onChange(e.target.checked)} /><span>{label}</span></label>
}
export function Switch({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex min-h-8 cursor-pointer items-center justify-between gap-3"><span className="text-[13px] font-medium">{label}</span><input type="checkbox" role="switch" className="switch shrink-0" checked={checked} onChange={e => onChange(e.target.checked)} /></label>
}
export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const step = 'grid h-full w-8 place-items-center text-dim hover:text-ink disabled:opacity-35'
  return (
    <div role="group" aria-label={label} className="flex h-11 shrink-0 items-center rounded-ctl border border-line bg-well">
      <button type="button" className={step} aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus size={14} /></button>
      <span aria-live="polite" className="min-w-14 text-center text-[13px]"><span className="font-semibold tabular-nums">{value}</span> <span className="text-dim">{value === 1 ? label.toLowerCase().replace(/s$/, '') : label.toLowerCase()}</span></span>
      <button type="button" className={step} aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={14} /></button>
    </div>
  )
}
export function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, ReactNode])[] }) {
  return (
    <div role="group" aria-label={label} className="flex w-fit rounded-ctl border border-line bg-well p-0.5">
      {options.map(([id, l]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
        className={`flex h-[34px] items-center gap-2 rounded-[8px] px-3.5 transition-colors ${value === id ? 'bg-hover font-medium text-ink' : 'text-dim hover:text-ink'}`}>{l}</button>)}
    </div>
  )
}
/** Pick one of a few words. */
export function Chips({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: readonly (readonly [string, ReactNode])[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map(([id, l]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors ${value === id ? 'border-accent bg-accent/15 font-medium text-ink' : 'border-line text-dim hover:border-line-strong hover:text-ink'}`}>{l}</button>)}
    </div>
  )
}
/** Words as removable tags. Stored as one comma-separated text, which is what the voice profile keeps. */
export function TagInput({ label, value, onChange, ideas, placeholder }: { label: string; value: string; onChange: (v: string) => void; ideas: string[]; placeholder?: string }) {
  const [text, setText] = useState(''), input = useRef<HTMLInputElement>(null)
  const tags = value.split(',').map(t => t.trim()).filter(Boolean), has = (t: string) => tags.some(x => x.toLowerCase() === t.toLowerCase())
  const add = (raw: string) => { const n = raw.split(',').map(t => t.trim()).filter((t, i, a) => t && !has(t) && a.indexOf(t) === i); if (n.length) onChange([...tags, ...n].join(', ')); setText('') }
  const drop = (i: number) => { onChange(tags.filter((_, n) => n !== i).join(', ')); input.current?.focus() }
  const more = ideas.filter(i => !has(i)).slice(0, 5)
  return (
    <Group label={label}>
      <div onClick={e => e.target === e.currentTarget && input.current?.focus()} className="field flex cursor-text flex-wrap items-center gap-1.5 !px-2 !py-1.5 focus-within:border-accent-text">
        {tags.map((t, i) => <span key={t} className="inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-accent/18 pl-3 pr-1 text-[13px]"><span className="truncate">{t}</span>
          <button type="button" aria-label={`Remove ${t}`} onClick={() => drop(i)} className="grid size-5 place-items-center rounded-full text-dim hover:bg-accent/30 hover:text-ink"><X size={12} /></button></span>)}
        <input ref={input} aria-label={`Add to ${label.toLowerCase()}`} value={text} placeholder={tags.length ? 'Add another' : placeholder} onChange={e => e.target.value.endsWith(',') ? add(e.target.value) : setText(e.target.value)} onBlur={() => add(text)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); add(text) } if (e.key === 'Backspace' && !text && tags.length) drop(tags.length - 1) }}
          className="h-7 min-w-24 flex-1 bg-transparent px-1 focus:outline-none" />
      </div>
      {more.length > 0 && <div className="mt-2 flex flex-wrap gap-x-1 gap-y-1">{more.map(i => <button key={i} type="button" onClick={() => add(i)} className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-xs text-dim hover:bg-raised hover:text-ink"><Plus size={12} />{i}</button>)}</div>}
    </Group>
  )
}
export function Range({ label, value, min, max, step, onChange, unit = '', help }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; unit?: string; help?: string
}) {
  const id = useId()
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const v = parseFloat(text.replace(',', '.'))
    if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)))
    setText(String(value))
  }
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2 text-[13px]">
        <label htmlFor={id} className="font-medium">{label}</label>
        <span className="flex items-center gap-1 text-dim">
          <input aria-label={`${label} value`} inputMode="decimal" value={text} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit() } }}
            className="h-7 w-14 rounded-sm border border-transparent bg-transparent px-1.5 text-right tabular-nums text-ink hover:border-line focus:border-line" />{unit}
        </span>
      </div>
      <input id={id} type="range" className="block w-full" style={{ '--fill': `${max > min ? (value - min) / (max - min) * 100 : 0}%` } as React.CSSProperties} min={min} max={max} step={step} value={value} onChange={e => onChange(+e.target.value)} />
      {help && <p className="mt-1 text-xs text-dim">{help}</p>}
    </div>
  )
}
export function ParamControls({ specs, values, onChange }: { specs: ParamSpec[]; values: Params; onChange: (p: Params) => void }) {
  return <>{specs.map(({ key, default: d, ...s }) => <Range key={key} {...s} value={values[key] ?? d} onChange={v => onChange({ ...values, [key]: v })} />)}</>
}
/** Settings most people can leave alone, folded away. Remembers whether it was open when given an id. */
export function More({ label, id, note, children }: { label: string; id?: string; note?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(() => !!id && localStorage.getItem('open-' + id) === '1')
  return (
    <details className="group/more rounded-card border border-line" open={open} onToggle={e => { const o = e.currentTarget.open; setOpen(o); if (id) localStorage.setItem('open-' + id, o ? '1' : '0') }}>
      <summary className="flex min-h-11 select-none items-center gap-2 rounded-card px-4 font-medium transition-colors hover:bg-raised">{label}{note && <span className="min-w-0 truncate font-normal text-dim">{note}</span>}<ChevronDown size={16} className="ml-auto shrink-0 text-dim transition-transform group-open/more:rotate-180" /></summary>
      <div className="space-y-5 px-4 pb-4 pt-2">{children}</div>
    </details>
  )
}

/* ---------- layout ---------- */
export function Page({ title, module, actions, children }: { title: string; module?: Module; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex min-h-[72px] shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-6 py-3 max-sm:px-4">
        {module && <ModuleIcon module={module} size={34} />}<h1 className="mr-auto text-title font-semibold tracking-tight">{title}</h1><div className="flex flex-wrap items-center gap-2">{actions}</div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto" data-scroll>{children}</div>
    </div>
  )
}
/** Controls on the left with their main action always in view, results on the right. Stacks in narrow windows. */
export function Split({ side, footer, onSubmit, children }: { side: ReactNode; footer?: ReactNode; onSubmit?: () => void; children: ReactNode }) {
  const inner = <>
    <div className="flex-1 space-y-6 p-6 max-sm:p-4 lg:min-h-0 lg:overflow-y-auto">{side}</div>
    {footer && <div className="sticky bottom-0 z-10 space-y-3 border-t border-line bg-panel px-6 py-4 max-sm:px-4">{footer}</div>}
  </>, look = 'flex min-w-0 flex-col border-line bg-panel max-lg:border-b lg:min-h-0 lg:border-r'
  return (
    <div className="lg:grid lg:h-full lg:grid-cols-[minmax(360px,440px)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
      {onSubmit ? <form aria-label="Controls" className={look} onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit() }}
        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.requestSubmit() } }}>{inner}</form> : <section aria-label="Controls" className={look}>{inner}</section>}
      <section aria-label="Results" className="min-w-0 p-6 max-sm:p-4 lg:min-h-0 lg:overflow-y-auto">{children}</section>
    </div>
  )
}
export function Heading({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-3"><h2 className="text-md font-semibold">{children}</h2>{actions}</div>
}
export function Empty({ title, module, actions, children }: { title: string; module?: Module; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-4 py-16 text-center">
      {module && <ModuleIcon module={module} size={64} className="mb-5" />}
      <p className="text-md font-semibold">{title}</p><div className="mt-1.5 text-dim">{children}</div>{actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  )
}
export function ErrorNote({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="rounded-ctl border border-bad/40 bg-bad/10 px-3 py-2 text-bad">{children}</p> : null
}
export function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-hover">
      <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${value * 100}%` }} />
    </div>
  )
}

/* ---------- dialogs ---------- */
export function Dialog({ title, module, onClose, children, wide, drawer }: { title: ReactNode; module?: Module; onClose: () => void; children: ReactNode; wide?: boolean; drawer?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId()
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return (
    <dialog ref={ref} aria-labelledby={id} data-module={module} onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose() } }} onMouseDown={e => e.target === ref.current && onClose()}
      className={`overflow-auto border border-line bg-panel text-ink shadow-pop ${drawer ? 'drawer my-0 ml-auto mr-0 h-dvh max-h-none w-[min(440px,100vw)] max-w-none border-y-0 border-r-0' : `m-auto max-h-[92dvh] w-[calc(100vw-2rem)] rounded-dialog ${wide ? 'max-w-5xl' : 'max-w-lg'}`}`}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-panel px-6 py-4 max-sm:px-4"><h2 id={id} className="min-w-0 truncate text-[18px] font-semibold">{title}</h2><IconButton label="Close" onClick={onClose}><X size={18} /></IconButton></div>
      <div className="space-y-5 px-6 pb-6 pt-5 max-sm:px-4">{children}</div>
    </dialog>
  )
}
/** The buttons that end a dialog. They stay in view while a long dialog scrolls. */
export function Actions({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-0 z-10 -mx-6 -mb-6 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-panel px-6 py-4 max-sm:-mx-4 max-sm:px-4">{children}</div>
}
export interface ConfirmRequest { title: string; body: ReactNode; action: string; run: () => Promise<unknown> | unknown }
export function Confirm({ title, body, action, run, onClose }: ConfirmRequest & { onClose: () => void }) {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  return (
    <Dialog title={title} onClose={onClose}>
      <div className="text-dim">{body}</div><ErrorNote>{error}</ErrorNote>
      <Actions><Button onClick={onClose} autoFocus>Cancel</Button>
        <Button variant="danger" disabled={busy} onClick={async () => { setBusy(true); try { await run(); onClose() } catch (e) { setError((e as Error).message); setBusy(false) } }}>{action}</Button></Actions>
    </Dialog>
  )
}
export function FolderField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  return (
    <div><div className="flex items-end gap-2">
      <div className="flex-1"><Field label={label}><input className="field" value={value} onChange={e => onChange(e.target.value)} placeholder="C:\Games\MyGame" spellCheck={false} /></Field></div>
      {window.studio && <Button onClick={async () => { const p = await window.studio!.pickFolder(); if (p) onChange(p) }}>Browse</Button>}
    </div>{hint && <p className="mt-1.5 text-xs text-dim">{hint}</p>}</div>
  )
}
