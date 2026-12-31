// 热更新：下载 zip、解压、覆盖安装目录、重启
const { app, ipcMain, dialog, BrowserWindow } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const https = require('https')
const { spawn } = require('child_process')

const UA = 'CRDB-Updater/1'
const DL_TIMEOUT = 90 * 1000      // 90 秒没数据就超时（不连死）
const state = { active: false, file: '', total: 0, done: 0, err: '' }

function send(ch, ...a) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.webContents && !w.isDestroyed()) w.webContents.send(ch, ...a)
  }
}

function download(url, file, redirects) {
  return new Promise((resolve, reject) => {
    if ((redirects || 0) > 6) return reject(new Error('too many redirects'))
    const req = https.get(url, { headers: { 'User-Agent': UA }, timeout: DL_TIMEOUT }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const loc = new URL(res.headers.location, url).toString()
        res.resume()
        return download(loc, file, (redirects || 0) + 1).then(resolve, reject)
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)) }
      state.total = Number(res.headers['content-length']) || 0
      state.done = 0
      const out = fs.createWriteStream(file)
      let last = 0
      res.on('data', (c) => {
        state.done += c.length
        const now = Date.now()
        if (now - last > 200) { last = now; send('update-progress', state.done, state.total) }
      })
      res.pipe(out)
      res.on('error', reject)
      out.on('error', reject)
      out.on('finish', () => { out.close(() => resolve(state.done)) })
    })
    req.on('timeout', () => { req.destroy(new Error('timeout')) })
    req.on('error', reject)
  })
}

ipcMain.handle('update-download', async (e, url) => {
  if (state.active) return { ok: false, err: '正在下载中' }
  state.active = true; state.err = ''; state.total = 0; state.done = 0
  try {
    const dir = path.join(os.tmpdir(), 'crdb_update')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'crdb2-win.zip')
    await download(url, file, 0)
    state.file = file
    send('update-done', file)
    return { ok: true, file, size: state.done }
  } catch (err) {
    state.err = String((err && err.message) || err)
    send('update-error', state.err)
    return { ok: false, err: state.err }
  } finally {
    state.active = false
  }
})

ipcMain.handle('update-apply', async (e, file) => {
  if (!file || !fs.existsSync(file)) return { ok: false, err: '更新包不存在' }
  try {
    const dir = path.dirname(file)
    const extract = path.join(dir, 'extract')
    try { fs.rmSync(extract, { recursive: true, force: true }) } catch (e2) { /* ignore */ }
    const dst = app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..')
    // 解压用 PowerShell Expand-Archive（Windows 自带）
    const ps = spawn('powershell.exe', ['-NoProfile', '-Command',
      `Expand-Archive -LiteralPath '${file.replace(/'/g, "''")}' -DestinationPath '${extract}' -Force`],
      { windowsHide: true, detached: true, stdio: 'ignore' })
    await new Promise((resolve, reject) => {
      ps.on('exit', (c) => c === 0 ? resolve() : reject(new Error('expand failed ' + c)))
      ps.on('error', reject)
    })
    const src = path.join(extract, 'win-unpacked')
    const root = fs.existsSync(src) ? src : extract
    const bat = path.join(dir, 'crdb_update.bat')
    // 等 CRDB.exe 退出（最多 30 秒），再覆盖、再启动
    const script = `@echo off\r\n` +
      `setlocal enabledelayedexpansion\r\n` +
      `set n=0\r\n` +
      `:wait\r\n` +
      `tasklist /FI "IMAGENAME eq CRDB.exe" 2>nul | find /I "CRDB.exe" >nul\r\n` +
      `if not errorlevel 1 (\r\n` +
      `  set /a n+=1\r\n` +
      `  if !n! LSS 60 (timeout /t 1 /nobreak >nul & goto wait)\r\n` +
      `)\r\n` +
      `robocopy "${root}" "${dst}" /E /IS /IM /COPY:DAT /R:2 /W:1 >nul\r\n` +
      `start "" "${path.join(dst, 'CRDB.exe')}"\r\n` +
      `exit\r\n`
    fs.writeFileSync(bat, script, 'utf8')
    spawn('cmd.exe', ['/c', 'start', '/min', '', bat], {
      detached: true, stdio: 'ignore', windowsHide: true
    }).unref()
    setTimeout(() => { app.quit() }, 1500)
    return { ok: true }
  } catch (err) {
    return { ok: false, err: String((err && err.message) || err) }
  }
})

module.exports = {}
