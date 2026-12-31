import { useEffect, useState } from 'react'
import { api, ApiError, type Asset } from './api'
import { useStore } from './store'
import { Actions, Button, Check, Dialog, ErrorNote, Field, FolderField, More, Select } from './ui'

export function ExportDialog({ assets, onClose }: { assets: Asset[]; onClose: () => void }) {
  const { projects, project } = useStore()
  const unity = projects.filter(p => p.unity_path)
  const [target, setTarget] = useState((project?.unity_path ? project : unity[0])?.id ?? 'folder')
  const [folder, setFolder] = useState(localStorage.getItem('export-folder') ?? '')
  const [format, setFormat] = useState('wav'), [rate, setRate] = useState('0'), [channels, setChannels] = useState('0'), [version, setVersion] = useState('latest')
  const [error, setError] = useState(''), [conflicts, setConflicts] = useState<string[]>([]), [sure, setSure] = useState(false)
  const [files, setFiles] = useState<string[]>(), [busy, setBusy] = useState(false)
  useEffect(() => { api('/settings').then(s => { setFormat(s.default_format); setRate(String(s.default_sample_rate)) }, () => {}) }, [])
  useEffect(() => { setConflicts([]); setSure(false); setError('') }, [target, folder, format])

  const run = async () => {
    setBusy(true); setError('')
    try {
      const r = await api('/export', {
        asset_ids: assets.map(a => a.id), ...(target === 'folder' ? { folder } : { project_id: target }), format, version,
        sample_rate: +rate || null, channels: +channels || null, overwrite: sure && conflicts.length > 0,
      })
      if (target === 'folder') localStorage.setItem('export-folder', folder)
      setFiles(r.files)
    } catch (e) {
      const c = (e as ApiError).conflicts
      if (c) { setConflicts(c); setSure(false) } else setError((e as Error).message)
    }
    setBusy(false)
  }
  const title = assets.length === 1 ? `Export ${assets[0].name}` : `Export ${assets.length} sounds`
  if (files) return (
    <Dialog title={title} onClose={onClose}>
      <p>{files.length === 1 ? 'Exported 1 file.' : `Exported ${files.length} files.`}</p>
      <ul className="max-h-64 space-y-1 overflow-auto text-xs text-dim">{files.map(f => <li key={f} className="break-all">{f}</li>)}</ul>
      <Actions><Button variant="primary" onClick={onClose}>Done</Button></Actions>
    </Dialog>
  )
  return (
    <Dialog title={title} onClose={onClose}>
      <Field label="Destination"><Select value={target} onChange={setTarget} options={[...unity.map(p => [p.id, `${p.name} (Unity)`] as [string, string]), ['folder', 'Another folder']]} /></Field>
      {target === 'folder' ? <FolderField label="Folder" value={folder} onChange={setFolder} />
        : <p className="text-dim">Each sound goes to the folder for its type, as set in Projects. File names come from the sound names, so dialogue keeps its line ID.</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Format"><Select value={format} onChange={setFormat} options={[['wav', 'WAV, 16-bit'], ['ogg', 'OGG Vorbis']]} /></Field>
        <Field label="Sample rate"><Select value={rate} onChange={setRate} options={[['0', 'Keep'], ['22050', '22.05 kHz'], ['32000', '32 kHz'], ['44100', '44.1 kHz'], ['48000', '48 kHz']]} /></Field>
      </div>
      <More label="More options"><div className="grid grid-cols-2 gap-3">
        <Field label="Channels"><Select value={channels} onChange={setChannels} options={[['0', 'Keep'], ['1', 'Mono'], ['2', 'Stereo']]} /></Field>
        <Field label="Version"><Select value={version} onChange={setVersion} options={[['latest', 'Latest edit'], ['original', 'Original']]} /></Field>
      </div></More>
      <ErrorNote>{error}</ErrorNote>
      {conflicts.length > 0 && <div role="alert" className="space-y-2 rounded-card border border-bad/40 p-4">
        <p>These files already exist. Nothing has been written yet.</p>
        <ul className="max-h-32 overflow-auto text-xs text-dim">{conflicts.map(c => <li key={c} className="break-all">{c}</li>)}</ul>
        <Check label="Replace these files" checked={sure} onChange={setSure} />
      </div>}
      <Actions><Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={busy || (target === 'folder' && !folder) || (conflicts.length > 0 && !sure)} onClick={run}>{busy ? 'Exporting' : conflicts.length ? 'Replace and export' : 'Export'}</Button></Actions>
    </Dialog>
  )
}
