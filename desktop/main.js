// Desktop shell: starts the local backend when it is not running, then shows its UI in a window.
const { app, BrowserWindow, dialog, ipcMain, shell, Menu } = require('electron')
const { spawn, spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const PORT = process.env.AUDIO_STUDIO_PORT || '8765'
const URL_ = `http://127.0.0.1:${PORT}`
const PYTHON = path.join(ROOT, 'backend', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const LOG = path.join(process.env.AUDIO_STUDIO_DATA || path.join(ROOT, 'data'), 'logs', 'server.log')
let backend, win

const get = p => fetch(URL_ + p, { signal: AbortSignal.timeout(2000) }).then(r => r.json()).catch(() => null)
const healthy = async () => (await get('/api/health'))?.app === 'local-ai-audio-studio'

async function startBackend() {
  if (await healthy()) return
  if (!fs.existsSync(PYTHON)) throw new Error('The studio is not set up yet. Run setup.ps1 first.')
  fs.mkdirSync(path.dirname(LOG), { recursive: true })
  const log = fs.openSync(LOG, 'a')
  let ended = false
  backend = spawn(PYTHON, ['-m', 'studio.main'], { cwd: path.join(ROOT, 'backend'), windowsHide: true, stdio: ['ignore', log, log] })
  backend.on('exit', () => { ended = true; backend = undefined })
  backend.on('error', () => { ended = true })
  for (let i = 0; i < 120 && !ended; i++) {
    if (await healthy()) return
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error(`The studio backend did not start. Port ${PORT} may be in use by another program.\n\nDetails: ${LOG}`)
}

function stopBackend() {
  if (!backend) return
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(backend.pid), '/T', '/F'], { windowsHide: true })
  else backend.kill()
  backend = undefined
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 420, minHeight: 500, backgroundColor: '#141519', title: 'Audio Studio', icon: path.join(__dirname, 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  })
  win.loadURL(URL_)
  // Licence pages and API docs open in the normal browser. The window itself never leaves the studio.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e, url) => { if (new URL(url).origin !== URL_) e.preventDefault() })
  let closing = false
  win.on('close', async e => {
    if (closing || !backend) return
    e.preventDefault()
    const jobs = await get('/api/jobs?active=true')
    if (jobs?.length) {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question', buttons: ['Keep working', 'Stop and close'], defaultId: 0, cancelId: 0,
        message: 'Audio is still being generated', detail: 'Closing the studio stops the jobs in the queue.',
      })
      if (response === 0) return
    }
    closing = true
    win.close()
  })
}

ipcMain.handle('pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] })
  return r.canceled ? null : r.filePaths[0]
})

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } })
  Menu.setApplicationMenu(null)
  app.whenReady().then(startBackend).then(createWindow).catch(e => { dialog.showErrorBox('Audio Studio', e.message); app.quit() })
  app.on('window-all-closed', () => app.quit())
  app.on('will-quit', stopBackend)
}
