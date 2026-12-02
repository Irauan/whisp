// The Electron main script of the dev-only route (ADR 0019 item 3).
//   electron scripts/proto/window.cjs <url of /__prototype> --aether-profile=<fake profile folder>
// It opens one window on the dev server, without preload: the page gets only the fake bridge of the
// route. Its data folder is the fake profile folder, an empty temporary folder of the caller, so
// Electron never writes into the real Aether data folder. The caller deletes the folder.
const { existsSync } = require('node:fs')
const { isAbsolute } = require('node:path')
const { app, BrowserWindow } = require('electron')

const url = process.argv.find((arg) => /^http:\/\/127\.0\.0\.1:\d+\/__prototype\?/.test(arg))
if (!url) {
  console.error('proto: the window needs the URL of the dev-only route on 127.0.0.1.')
  process.exit(2)
}

const PROFILE = '--aether-profile='
const profile = process.argv.find((arg) => arg.startsWith(PROFILE))?.slice(PROFILE.length)
if (!profile || !isAbsolute(profile) || !existsSync(profile)) {
  console.error('proto: the window needs an existing absolute folder for the fake profile.')
  process.exit(2)
}
app.setPath('userData', profile)
app.setPath('sessionData', profile)

void app.whenReady().then(() => {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    backgroundColor: '#070709',
    title: 'Aether prototype',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false }
  })
  window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => {
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })
  void window.loadURL(url)
})

app.on('window-all-closed', () => app.quit())
