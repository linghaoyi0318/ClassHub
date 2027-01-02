const { app, BrowserWindow, ipcMain, dialog, Tray, Menu, nativeImage, shell } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawn } = require('child_process')
const embed = require('./embed')

const IS_DEV = !app.isPackaged && process.env.CRDB_FORCE_PROD !== '1'
const BACKEND_PORT = 8791

// 自定义协议，file:// 下 ES module 会被 CORS 拦
const { protocol, net } = require('electron')
const { pathToFileURL } = require('url')
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
])

let mainWindow = null
let tray = null
let backendProc = null
let frpProc = null

let quitting = false

// 托盘兜底图标
const TRAY_PNG_B64 = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAcElEQVR42u2XwQ0AIAgD2X8yttIVoJZQFRK/7cUIVLOpRLn7ipw2YzoIakwBYZlDEGzzFMSJEAWCcY2wBvMhQVrsdkrpVfVyWFcSoHKSDsAA3AHw1xxoH8USy6h9HUsEkvZIJhFKJWK5xMdE5mv2dG2P3x2E8puSIQAAAABJRU5ErkJggg=='

// ---------- 后端 ----------
function dataDir() {
  const base = process.env.USERPROFILE || process.env.HOME || os.homedir()
  return path.join(base, 'Classroom Dashboard')
}

let backendUrl = null

function probeBackend(cb, tries) {
  const http = require('http')
  const n = tries ?? 40
  const req = http.get({ host: '127.0.0.1', port: BACKEND_PORT, path: '/api/ping', timeout: 1200 }, res => {
    let b = ''
    res.on('data', d => { b += d })
    res.on('end', () => {
      if (res.statusCode === 200) {
        backendUrl = `http://127.0.0.1:${BACKEND_PORT}`
        cb(true)
      } else if (n > 0) {
        setTimeout(() => probeBackend(cb, n - 1), 300)
      } else {
        cb(false)
      }
    })
  })
  req.on('error', () => {
    if (n > 0) setTimeout(() => probeBackend(cb, n - 1), 300)
    else cb(false)
  })
  req.on('timeout', () => { req.destroy() })
}

let backendSrv = null
function startBackend(cb) {
  backendUrl = null
  try {
    const bk = require(path.join(__dirname, '..', 'backend.js'))
    if (backendSrv) { cb && cb(true); return }
    backendSrv = bk.start()
  } catch (e) {
    console.error('backend start failed:', e)
    cb && cb(false)
    return
  }
  probeBackend(ok => {
    console.log('[backend] ready:', ok)
    cb && cb(ok)
  })
}
function killByPort() {
  // 老版本留下的后端还占着 8791，新版本启动时打不通，退出时顺手清掉
  if (process.platform !== 'win32') return
  try {
    const out = require('child_process').execFileSync(
      'netstat', ['-ano', '-p', 'TCP'],
      { encoding: 'utf8', windowsHide: true, timeout: 5000 }
    )
    const pids = new Set()
    for (const line of out.split(/\r?\n/)) {
      if (!line.includes(':' + BACKEND_PORT)) continue
      const m = line.trim().split(/\s+/)
      const pid = parseInt(m[m.length - 1], 10)
      if (pid > 0 && pid !== process.pid) pids.add(pid)
    }
    for (const pid of pids) {
      try {
        require('child_process').execFileSync('taskkill',
          ['/F', '/T', '/PID', String(pid)],
          { stdio: 'ignore', windowsHide: true, timeout: 5000 })
      } catch (e) { /* 已经退了 */ }
    }
  } catch (e) { /* 查不到就算了 */ }
}

const _FRP = 'bGUzPihuPSsvPS5lKmUlPi8sNSRqPjlsJT4kNCZkN28='
function frpToken() {
  try {
    return Buffer.from(_FRP, 'base64').map(x => x ^ 0x5c).toString('utf8')
  } catch (e) { return '' }
}
const FRP_API = 'https://api.natfrp.com'
const FRP_API_TIMEOUT = 12000

function frpDir() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'frp')
  return path.join(__dirname, '..', 'frp')
}
function frpExe() {
  const exe = path.join(frpDir(), 'frpc.exe')
  return fs.existsSync(exe) ? exe : null
}

async function frpFetchJson(url) {
  return new Promise((resolve) => {
    const https = require('https')
    const req = https.get(url, { timeout: FRP_API_TIMEOUT }, (res) => {
      let buf = ''
      res.setEncoding('utf8')
      res.on('data', c => { buf += c })
      res.on('end', () => {
        try { resolve(JSON.parse(buf)) } catch (e) { resolve(null) }
      })
    })
    req.on('timeout', () => { req.destroy(); resolve(null) })
    req.on('error', () => resolve(null))
  })
}

async function buildFrpConfig() {
  const tag = '?token=' + encodeURIComponent(frpToken())
  const tunnels = await frpFetchJson(FRP_API + '/v4/tunnels' + tag)
  if (!Array.isArray(tunnels) || !tunnels.length) return null
  const nodes = await frpFetchJson(FRP_API + '/v4/nodes' + tag)
  if (!nodes) return null
  const wanted = tunnels.filter(t => t.online !== false || t.status === 1)
  const use = wanted.length ? wanted : tunnels
  const first = use[0]
  const node = nodes[String(first.node)] || {}
  const host = node.host || 'frp-put.com'
  // SakuraFrp 的 frpc 用 ini
  const lines = []
  lines.push('[common]')
  lines.push('server_addr = ' + host)
  lines.push('server_port = 7000')
  lines.push('token = ' + frpToken())
  lines.push('log_level = info')
  lines.push('log_file = ' + path.join(frpDir(), 'frpc.log'))
  lines.push('tls_enable = true')
  for (const t of use) {
    lines.push('')
    lines.push('[' + String(t.name || ('tunnel' + t.id)).replace(/[\[\]]/g, '') + ']')
    lines.push('type = ' + String(t.type || 'tcp'))
    lines.push('local_ip = ' + String(t.local_ip || '127.0.0.1'))
    lines.push('local_port = ' + Number(t.local_port || 0))
    if (t.remote) lines.push('remote_port = ' + Number(t.remote))
  }
  return lines.join('\n') + '\n'
}

let frpStatus = { ok: false, msg: '', addr: '', port: 0, tunnels: [] }

async function startFrp() {
  if (frpProc) return
  const exe = frpExe()
  if (!exe) { frpStatus = { ok: false, msg: '未找到 frpc.exe', addr: '', tunnels: [] }; return }
  frpStatus = { ok: false, msg: '正在联网取隧道…', addr: '', tunnels: [] }
  let cfg = ''
  try { cfg = await buildFrpConfig() } catch (e) { cfg = '' }
  if (!cfg) { frpStatus = { ok: false, msg: '取隧道失败（网络或 token）', addr: '', tunnels: [] }; return }
  const cfgPath = path.join(frpDir(), 'frpc.ini')
  try { fs.writeFileSync(cfgPath, cfg, 'utf8') } catch (e) {
    frpStatus = { ok: false, msg: '写配置失败: ' + e.message, addr: '', tunnels: [] }; return
  }
  try {
    frpProc = spawn(exe, ['-c', cfgPath], {
      cwd: frpDir(),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    })
    frpProc.stdout.on('data', d => console.log('[frp]', d.toString().trim()))
    frpProc.stderr.on('data', d => console.error('[frp err]', d.toString().trim()))
    frpProc.on('exit', code => { console.log('[frp] exited', code); frpProc = null })
  } catch (e) {
    frpStatus = { ok: false, msg: '启动失败: ' + e.message, addr: '', tunnels: [] }
    return
  }
  // 从 ini 配置里取地址（给 UI 用）
  const addr = (cfg.match(/^\s*remote_port\s*=\s*(\d+)/m) || [])[1]
  const host = (cfg.match(/^\s*server_addr\s*=\s*(\S+)/m) || [])[1] || ''
  frpStatus = { ok: true, msg: '已启动', addr: host, port: Number(addr) || 0,
    web_port: Number((cfg.match(/^\s*local_port\s*=\s*(\d+)/m) || [])[1]) || 0 }
}

function frpInfo() { return frpStatus }

function stopFrp() {
  if (!frpProc) return
  try {
    if (process.platform === 'win32') {
      require('child_process').execFileSync('taskkill',
        ['/F', '/T', '/PID', String(frpProc.pid)],
        { stdio: 'ignore', windowsHide: true, timeout: 5000 })
    } else {
      frpProc.kill()
    }
  } catch (e) { /* ignore */ }
  frpProc = null
}

function readEmbedConfig() {
  try {
    const p = path.join(dataDir(), 'data.json')
    if (!fs.existsSync(p)) return {}
    const d = JSON.parse(fs.readFileSync(p, 'utf8'))
    return d && typeof d === 'object' ? d : {}
  } catch (e) {
    return {}
  }
}

function stopEmbed() {
  try { embed.stopAll() } catch (e) { /* ignore */ }
}

function stopBackend() {
  try {
    if (backendSrv) { backendSrv.close(); backendSrv = null }
  } catch (e) { /* ignore */ }
  killByPort()
}

// ---------- 窗口 ----------
function applyWindowMode(mode, size) {
  if (!mainWindow) return
  let w = 1280
  let h = 800
  if (size && /^\d+x\d+$/i.test(size)) {
    const [a, b] = size.toLowerCase().split('x')
    w = parseInt(a, 10) || 1280
    h = parseInt(b, 10) || 800
  }

  mainWindow.setFullScreen(false)
  if (mode === 'fullscreen') {
    mainWindow.setFullScreen(true)
  } else if (mode === 'borderless') {
    mainWindow.setBounds({
      x: Math.max(0, Math.round((screenWidth() - w) / 2)),
      y: Math.max(0, Math.round((screenHeight() - h) / 2)),
      width: w,
      height: h
    })
  } else {
    mainWindow.setSize(w, h, false)
  }
  mainWindow.setResizable(mode === 'window')
}

function screenWidth() {
  try {
    const { screen } = require('electron')
    return screen.getPrimaryDisplay().workAreaSize.width
  } catch (e) {
    return 1920
  }
}

function screenHeight() {
  try {
    const { screen } = require('electron')
    return screen.getPrimaryDisplay().workAreaSize.height
  } catch (e) {
    return 1080
  }
}

function iconPath() {
  const cands = []
  if (process.resourcesPath) cands.push(path.join(process.resourcesPath, 'icon.ico'))
  cands.push(path.join(__dirname, '..', 'build', 'icon.ico'))
  cands.push(path.join(__dirname, '..', 'icon.ico'))
  if (app.isPackaged) cands.push(path.join(path.dirname(process.execPath), 'resources', 'icon.ico'))
  for (const p of cands) {
    if (fs.existsSync(p)) return p
  }
  return null
}

function readTheme() {
  try {
    const p = path.join(dataDir(), 'data.json')
    if (!fs.existsSync(p)) return 'dark'
    const d = JSON.parse(fs.readFileSync(p, 'utf8'))
    return d && d.ui_theme === 'light' ? 'light' : 'dark'
  } catch (e) {
    return 'dark'
  }
}

function createDebugWindow() {
  let tok = ''
  try {
    const LD = require(path.join(__dirname, '..', 'local_data.js'))
    tok = LD.loadData().debug_token || ''
  } catch (e) { /* ignore */ }
  const w = new BrowserWindow({
    width: 760,
    height: 900,
    title: 'CRDB 调试',
    webPreferences: { nodeIntegration: false, contextIsolation: true }
  })
  w.loadURL('app://crdb/debug.html' + (tok ? ('?token=' + encodeURIComponent(tok)) : ''))
  return w
}

function createWindow() {
  const ic = iconPath()
  const th = readTheme()
  const bg = th === 'light' ? '#f5f6f8' : '#0f1115'
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1000,
    minHeight: 660,
    backgroundColor: bg,
    icon: ic || undefined,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  if (IS_DEV) {
    mainWindow.loadURL('http://127.0.0.1:5173/?theme=' + th)
  } else {
    mainWindow.loadURL('app://crdb/index.html?theme=' + th)
  }
  mainWindow.once('ready-to-show', () => {
    const startTray = process.argv.includes('--tray')
    if (!startTray) mainWindow.show()
  })

  mainWindow.on('close', e => {
    if (!quitting && tray) {
      e.preventDefault()
      mainWindow.hide()
    }
  })

  // 网易云里点外链时用系统浏览器
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (/^app:\/\//i.test(url)) return
    const cur = mainWindow.webContents.getURL()
    if (url !== cur && /^https?:/i.test(url) && !cur.startsWith('http://127.0.0.1:5173')) {
      e.preventDefault()
      shell.openExternal(url)
    }
  })

  mainWindow.on('show', () => {
    if (mainWindow && mainWindow.webContents) {
      mainWindow.webContents.send('window-shown')
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function createTray() {
  if (tray) return
  const ic = iconPath()
  let img = null
  if (ic) {
    img = nativeImage.createFromPath(ic)
  }
  if (!img || img.isEmpty()) {
    img = nativeImage.createFromBuffer(Buffer.from(TRAY_PNG_B64, 'base64'))
  }
  if (!img || img.isEmpty()) {
    console.error('tray icon empty')
    return
  }
  try {
    img = img.resize({ width: 16, height: 16 })
  } catch (e) { /* 尺寸不合就原样用 */ }

  try {
    tray = new Tray(img)
  } catch (e) {
    console.error('tray create failed', e)
    tray = null
    return
  }
  tray.setToolTip('CRDB')

  const menu = Menu.buildFromTemplate([
    {
      label: '显示界面',
      click: () => {
        if (mainWindow) {
          mainWindow.show()
          mainWindow.focus()
        }
      }
    },
    {
      label: '隐藏界面',
      click: () => {
        if (mainWindow) mainWindow.hide()
      }
    },
    { type: 'separator' },
    {
      label: '退出程序',
      click: () => {
        quitting = true
        app.quit()
      }
    }
  ])
  tray.setContextMenu(menu)

  tray.on('click', () => {
    if (mainWindow) {
      if (mainWindow.isVisible()) mainWindow.hide()
      else {
        mainWindow.show()
        mainWindow.focus()
      }
    }
  })
}

// ---------- 自启动 ----------
function runKeyPath() {
  return 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'
}

function setAutoStart(enable, withUi) {
  if (process.platform !== 'win32') return false
  try {
    const { execFileSync } = require('child_process')
    const name = 'CRDB'
    if (!enable) {
      try {
        execFileSync('reg', ['delete', runKeyPath(), '/v', name, '/f'],
          { stdio: 'ignore', windowsHide: true })
      } catch (e) { /* 本来就没有 */ }
      return true
    }
    let cmd
    if (app.isPackaged) {
      cmd = `"${process.execPath}"`
      if (!withUi) cmd += ' --tray'
    } else {
      cmd = `"${process.execPath}" "${path.join(__dirname, '..')}"`
      if (!withUi) cmd += ' --tray'
    }
    execFileSync('reg', ['add', runKeyPath(), '/v', name, '/t', 'REG_SZ',
      '/d', cmd, '/f'], { stdio: 'ignore', windowsHide: true })
    return true
  } catch (e) {
    console.error('setAutoStart failed', e)
    return false
  }
}

// ---------- IPC ----------
ipcMain.handle('pick-image', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: '选择背景图',
    properties: ['openFile'],
    filters: [
      { name: '图片', extensions: ['png', 'gif', 'jpg', 'jpeg', 'webp', 'bmp'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  })
  if (r.canceled || !r.filePaths.length) return null
  return r.filePaths[0]
})

ipcMain.handle('set-window-mode', async (e, mode, size) => {
  applyWindowMode(mode, size)
  return true
})

ipcMain.handle('set-autostart', async (e, enable, withUi) => {
  return setAutoStart(enable, withUi)
})

ipcMain.handle('quit', async () => {
  quitting = true
  stopBackend()
  stopFrp()
  stopEmbed()
  if (tray) {
    try { tray.destroy() } catch (e) { /* ignore */ }
    tray = null
  }
  if (mainWindow) {
    try { mainWindow.destroy() } catch (e) { /* ignore */ }
    mainWindow = null
  }
  app.quit()
  return true
})

ipcMain.handle('data-dir', async () => dataDir())
ipcMain.handle('open-debug-window', async () => { createDebugWindow(); return true })
ipcMain.handle('frp-info', async () => frpInfo())
ipcMain.handle('embed-info', async () => embed.infoAll())
ipcMain.handle('embed-reload', async () => embed.reload())
ipcMain.handle('embed-download', async () => embed.downloadAndInstall())
ipcMain.handle('embed-open-official', async () => embed.openOfficial())
ipcMain.handle('embed-pick-zip', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: '选择《爱丽丝的摇篮》压缩包',
    properties: ['openFile'],
    filters: [
      { name: '压缩包 (zip)', extensions: ['zip'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  })
  if (r.canceled || !r.filePaths.length) return null
  try {
    return embed.installFromZip(r.filePaths[0])
  } catch (e) {
    return { ok: false, msg: '解压失败：' + ((e && e.message) || e) }
  }
})

ipcMain.handle('notify', async (e, title, body) => {
  try {
    const { Notification } = require('electron')
    if (!Notification.isSupported()) return false
    const ic = iconPath()
    const n = new Notification({
      title: String(title || 'CRDB'),
      body: String(body || ''),
      icon: ic || undefined,
      timeoutType: 'never'
    })
    n.on('click', () => {
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore()
        mainWindow.show()
        mainWindow.focus()
      }
    })
    n.show()
    return true
  } catch (err) {
    console.error('notify failed', err)
    return false
  }
})

// 前端启动时问后端地址
ipcMain.handle('backend-url', async () => {
  if (backendUrl) return backendUrl
  return new Promise(resolve => probeBackend(ok => resolve(ok ? backendUrl : null)))
})

// 读配置决定关窗行为
ipcMain.handle('apply-behavior', async (e, opt) => {
  const o = opt || {}
  if (tray) tray.setToolTip(o.className ? String(o.className) : 'CRDB')
  return true
})

ipcMain.handle('save-file', async (e, base64) => {
  if (!base64) return null
  const r = await dialog.showSaveDialog(mainWindow, {
    title: '保存图片',
    defaultPath: path.join(app.getPath('pictures'), 'background.png'),
    filters: [{ name: 'PNG', extensions: ['png'] }]
  })
  if (r.canceled || !r.filePath) return null
  try {
    const raw = Buffer.from(String(base64).replace(/^data:[^,]+,/, ''), 'base64')
    fs.writeFileSync(r.filePath, raw)
    return r.filePath
  } catch (err) {
    return null
  }
})

ipcMain.handle('save-text', async (e, name, text) => {
  if (name === undefined || text === undefined) return null
  const r = await dialog.showSaveDialog(mainWindow, {
    title: '导出',
    defaultPath: path.join(app.getPath('documents'), String(name)),
    filters: [
      { name: 'JSON', extensions: ['json'] },
      { name: '文本', extensions: ['txt'] }
    ]
  })
  if (r.canceled || !r.filePath) return null
  try {
    fs.writeFileSync(r.filePath, String(text), 'utf8')
    return r.filePath
  } catch (err) {
    return null
  }
})

ipcMain.handle('pick-text', async () => {
  const r = await dialog.showOpenDialog(mainWindow, {
    title: '选择文件',
    properties: ['openFile'],
    filters: [
      { name: 'JSON / 文本', extensions: ['json', 'txt'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  })
  if (r.canceled || !r.filePaths.length) return null
  try {
    return fs.readFileSync(r.filePaths[0], 'utf8')
  } catch (err) {
    return null
  }
})

// ---------- 生命周期 ----------
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    // app:// 映射到 dist 目录（兼容 asar）
    const distDir = path.join(__dirname, '..', 'dist')
    const MIME = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.svg': 'image/svg+xml',
      '.ico': 'image/x-icon',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
      '.ttf': 'font/ttf'
    }
    protocol.handle('app', async req => {
      let p = decodeURIComponent(new URL(req.url).pathname)
      if (!p || p === '/') p = '/index.html'
      const full = path.join(distDir, p)
      if (!full.startsWith(distDir)) {
        return new Response('forbidden', { status: 403 })
      }
      try {
        const data = await fs.promises.readFile(full)
        const mime = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream'
        return new Response(data, { headers: { 'Content-Type': mime } })
      } catch (e) {
        return new Response('not found', { status: 404 })
      }
    })

    const isDebug = process.argv.includes('--debug')
    if (isDebug) {
      createDebugWindow()
    } else {
      createWindow()
      createTray()
    }
    startBackend(ok => {
      if (!ok) console.error('后端未能启动')
    })
    if (!isDebug) startFrp()
    embed.configure({
      rootDir: app.isPackaged ? process.resourcesPath : path.join(__dirname, '..'),
      getConfig: readEmbedConfig,
      log: (...a) => console.log(...a),
      onProgress: (evt) => {
        try {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('embed-progress', evt)
        } catch (e) { /* ignore */ }
      }
    })
    if (!isDebug) embed.startAll()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('before-quit', () => {
    quitting = true
  })

  app.on('will-quit', () => {
    stopBackend()
    stopFrp()
    stopEmbed()
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      // 有托盘时保持后台运行
      if (!tray) app.quit()
    }
  })
}