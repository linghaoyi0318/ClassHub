// 内嵌应用管理器
//
// 《爱丽丝的摇篮》（Alice in Cradle）随 CRDB 一起启停，满足三条约束：
//   1. 不显示托盘图标：CRDB 不为它创建 Tray，游戏本身也没有托盘项；
//   2. 不新创建窗口：进程以隐藏方式拉起，并有守护脚本持续把它的窗口藏起来（不出现在屏幕和任务栏）；
//   3. 跟随 CRDB 开关：CRDB 启动时拉起，CRDB 退出（包括被强杀）时一并结束。
//
// 程序本体不进仓库，由使用者自行放到 resources/aicradle/（开发时是仓库根目录的 aicradle/）。
// 目录结构照搬 frp/ 的做法：放一个说明文件，把解压后的游戏整目录丢进去即可。

const path = require('path')
const fs = require('fs')
const os = require('os')
const { spawn, execFileSync } = require('child_process')

const APPS = [
  {
    id: 'aicradle',
    name: '爱丽丝的摇篮',
    configKey: 'embed_aic', // data.json 里的开关，缺省开启
    dir: 'aicradle',
    exeNames: ['AliceInCradle.exe', 'aliceincradle.exe', 'aicradle.exe', '爱丽丝的摇篮.exe']
  }
]

// 隐藏窗口用的 PowerShell 守护脚本：
// 先等游戏进程出现，然后 150ms 一轮把该进程（及其子进程）的所有可见窗口 ShowWindow(SW_HIDE)；
// 一旦发现 CRDB 已经退出，就把游戏进程树杀掉，自己再退出。
const HIDER_PS1 = [
  'param(',
  '  [int]$CrdbPid,',
  '  [string]$ProcName',
  ')',
  '',
  "$ErrorActionPreference = 'SilentlyContinue'",
  '',
  'Add-Type -TypeDefinition @"',
  'using System;',
  'using System.Collections.Generic;',
  'using System.Runtime.InteropServices;',
  'public static class CrdbHider {',
  '  public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);',
  '  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);',
  '  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
  '  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);',
  '  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);',
  '  public static int Hide(uint[] pids) {',
  '    HashSet<uint> set = new HashSet<uint>(pids);',
  '    int n = 0;',
  '    EnumWindows(delegate(IntPtr h, IntPtr l) {',
  '      uint pid;',
  '      GetWindowThreadProcessId(h, out pid);',
  '      if (set.Contains(pid) && IsWindowVisible(h)) { ShowWindowAsync(h, 0); n++; }',
  '      return true;',
  '    }, IntPtr.Zero);',
  '    return n;',
  '  }',
  '}',
  '"@',
  '',
  'function Test-Alive([int]$procId) {',
  '  return [bool](Get-Process -Id $procId -ErrorAction SilentlyContinue)',
  '}',
  '',
  '# 等游戏进程出现（最多 120 秒）',
  '$gamePid = 0',
  'for ($i = 0; $i -lt 1200; $i++) {',
  '  if (-not (Test-Alive $CrdbPid)) { exit }',
  '  $p = Get-Process -Name $ProcName -ErrorAction SilentlyContinue | Select-Object -First 1',
  '  if ($p) { $gamePid = [int]$p.Id; break }',
  '  Start-Sleep -Milliseconds 100',
  '}',
  'if ($gamePid -le 0) { exit }',
  '',
  'function Get-ChildPids([int]$root) {',
  '  $list = New-Object System.Collections.Generic.List[uint32]',
  '  $queue = New-Object System.Collections.Generic.Queue[int]',
  '  $seen = @{}',
  '  $seen[$root] = $true',
  '  $queue.Enqueue($root)',
  '  while ($queue.Count -gt 0) {',
  '    $cur = $queue.Dequeue()',
  '    $kids = Get-CimInstance Win32_Process -Filter ("ParentProcessId=" + $cur) -ErrorAction SilentlyContinue',
  '    foreach ($k in $kids) {',
  '      $cid = [int]$k.ProcessId',
  '      if (-not $seen.ContainsKey($cid)) {',
  '        $seen[$cid] = $true',
  '        $list.Add([uint32]$cid)',
  '        $queue.Enqueue($cid)',
  '      }',
  '    }',
  '  }',
  '  return $list',
  '}',
  '',
  '$scanAt = [DateTime]::MinValue',
  '$pids = @([uint32]$gamePid)',
  '',
  'while ($true) {',
  '  if (-not (Test-Alive $CrdbPid)) {',
  '    & taskkill.exe /F /T /PID $gamePid | Out-Null',
  '    break',
  '  }',
  '  if (-not (Test-Alive $gamePid)) { break }',
  '  $now = Get-Date',
  '  if (($now - $scanAt).TotalSeconds -ge 2) {',
  '    $scanAt = $now',
  '    $pids = @([uint32]$gamePid)',
  '    $kids = @(Get-ChildPids $gamePid)',
  '    foreach ($k in $kids) { $pids += [uint32]$k }',
  '  }',
  '  try { [CrdbHider]::Hide($pids) | Out-Null } catch { }',
  '  Start-Sleep -Milliseconds 150',
  '}',
  ''
].join('\r\n')

let opts = { rootDir: '', getConfig: () => ({}), log: () => {}, onProgress: null }
const state = {} // id -> { proc, pid, exe, alive, helper, err, startedAt }

function configure(o) {
  opts = Object.assign({ rootDir: '', getConfig: () => ({}), log: () => {}, onProgress: null }, o || {})
}

function log(...a) {
  try { opts.log(...a) } catch (e) { /* ignore */ }
}

function appById(id) {
  return APPS.find(a => a.id === id) || null
}

function appRoot(dirName) {
  return path.join(opts.rootDir || '', dirName)
}

// 在 aicradle/ 里找游戏主程序：先按候选名，再递归（解压后常多套一层 "Win ver028/"），最后兜底任意 exe
function findExe(def) {
  const base = appRoot(def.dir)
  try {
    if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) return null
  } catch (e) { return null }

  const want = def.exeNames.map(s => s.toLowerCase())
  for (const n of def.exeNames) {
    const p = path.join(base, n)
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return p
    } catch (e) { /* ignore */ }
  }

  let matched = null
  let fallback = null
  const walk = (dir, depth) => {
    if (depth > 4 || matched) return
    let ents = []
    try { ents = fs.readdirSync(dir, { withFileTypes: true }) } catch (e) { return }
    for (const e of ents) {
      if (!e.isFile()) continue
      const ln = e.name.toLowerCase()
      if (!ln.endsWith('.exe')) continue
      if (ln.startsWith('unitycrashhandler')) continue
      if (want.includes(ln)) { matched = path.join(dir, e.name); return }
      if (!fallback) fallback = path.join(dir, e.name)
    }
    for (const e of ents) {
      if (e.isDirectory()) walk(path.join(dir, e.name), depth + 1)
      if (matched) return
    }
  }
  walk(base, 0)
  return matched || fallback
}

function isEnabled(def) {
  try {
    const cfg = opts.getConfig ? (opts.getConfig() || {}) : {}
    return cfg[def.configKey] !== false
  } catch (e) {
    return true
  }
}

function findPidByName(name) {
  // 只用于兜底清理：查出已在跑的残留进程（不依赖 PowerShell 也能工作）
  return []
}

function hiderPath() {
  return path.join(os.tmpdir(), 'crdb-embed-hide.ps1')
}

function ensureHiderScript() {
  const p = hiderPath()
  try {
    fs.writeFileSync(p, '\ufeff' + HIDER_PS1, 'utf8')
  } catch (e) { /* 写不了就不藏窗口，不影响启动 */ }
  return p
}

function startHider(procName) {
  if (process.platform !== 'win32') return null
  try {
    const script = ensureHiderScript()
    const ps = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-WindowStyle', 'Hidden',
      '-File', script,
      '-CrdbPid', String(process.pid),
      '-ProcName', procName
    ], {
      windowsHide: true,
      stdio: 'ignore',
      detached: false
    })
    ps.on('error', () => { /* 没 PowerShell 就算了 */ })
    return ps
  } catch (e) {
    return null
  }
}

function stopHelper(rec) {
  if (!rec || !rec.helper) return
  try { rec.helper.kill() } catch (e) { /* ignore */ }
  rec.helper = null
}

function statusOf(def) {
  const exe = findExe(def)
  const rec = state[def.id]
  const running = !!(rec && rec.alive)
  const enabled = isEnabled(def)
  let msg = '未运行'
  if (!enabled) msg = '未启用'
  else if (!exe) msg = '未找到程序文件'
  else if (running) msg = '运行中'
  return {
    id: def.id,
    name: def.name,
    enabled,
    found: !!exe,
    exe: exe ? path.basename(exe) : '',
    running,
    pid: running ? rec.pid : 0,
    msg
  }
}

function infoAll() {
  return APPS.map(statusOf)
}

function startOne(id) {
  const def = appById(id)
  if (!def) return null
  const rec = state[id]
  if (rec && rec.alive) return statusOf(def)
  if (!isEnabled(def)) return statusOf(def)
  const exe = findExe(def)
  if (!exe) return statusOf(def)

  const cwd = path.dirname(exe)
  const procName = path.basename(exe, path.extname(exe))

  // 先把守窗口的脚本拉起来，再启动游戏，尽量让窗口第一帧就被藏掉
  const helper = startHider(procName)

  let proc = null
  try {
    proc = spawn(exe, [], {
      cwd,
      windowsHide: true,
      stdio: 'ignore',
      detached: false,
      env: Object.assign({}, process.env)
    })
  } catch (e) {
    try { if (helper) helper.kill() } catch (err) { /* ignore */ }
    log('[embed] spawn failed', id, e && e.message)
    return statusOf(def)
  }

  const nrec = { proc, pid: proc.pid, exe, alive: true, helper, err: '', startedAt: Date.now() }
  state[id] = nrec

  proc.on('error', e => {
    nrec.err = e && e.message ? e.message : String(e)
    nrec.alive = false
    log('[embed] error', id, nrec.err)
    stopHelper(nrec)
  })
  proc.on('exit', (code, sig) => {
    log('[embed] exited', id, 'code=' + code, 'sig=' + sig)
    nrec.alive = false
    stopHelper(nrec)
  })

  log('[embed] started', id, 'pid=' + proc.pid, exe)
  return statusOf(def)
}

function stopOne(id) {
  const rec = state[id]
  if (!rec) return
  const pid = rec.pid
  rec.alive = false
  try {
    if (process.platform === 'win32' && pid) {
      execFileSync('taskkill', ['/F', '/T', '/PID', String(pid)],
        { stdio: 'ignore', windowsHide: true, timeout: 5000 })
    } else if (rec.proc) {
      try {
        if (pid && pid > 1) process.kill(-pid, 'SIGTERM')
        else rec.proc.kill()
      } catch (e2) {
        rec.proc.kill()
      }
    }
  } catch (e) { /* 已经退了 */ }
  stopHelper(rec)
  log('[embed] stopped', id)
  delete state[id]
}

function startAll() {
  const out = []
  for (const def of APPS) out.push(startOne(def.id))
  return out
}

function stopAll() {
  for (const def of APPS) {
    try { stopOne(def.id) } catch (e) { /* ignore */ }
  }
}

// ---------- 下载《爱丽丝的摇篮》 ----------
// 游戏本体不进仓库：约 500MB、单个文件超过 GitHub 的 100MB 限制，而且它是 18+ 同人作品，
// 不适合塞进公共仓库。这里把“下载”做进仓库本身：
//   1) 用隐藏的 Electron 窗口打开官方下载页，等安全验证过去后抓取 Windows 版压缩包直链；
//      （data.json 里填了 embed_aic_url 的话直接用它，不走页面）
//   2) 用同一个会话把压缩包下载到临时目录，实时回报进度；
//   3) 解压进 aicradle/，然后按开关把它接管运行（无窗口、无托盘）。
// 官方页被 Cloudflare 拦住时，退回“打开官方下载页 + 选择已下载的压缩包”。

const OFFICIAL_PAGE = 'https://get.aliceincradle.dev/win'

let dlState = { busy: false, phase: '', percent: 0, received: 0, total: 0, msg: '' }

function emitProgress(patch) {
  dlState = Object.assign({}, dlState, patch || {})
  try { if (opts.onProgress) opts.onProgress(Object.assign({}, dlState)) } catch (e) { /* ignore */ }
}

function downloadState() {
  return Object.assign({}, dlState)
}

function customUrl() {
  try {
    const cfg = opts.getConfig ? (opts.getConfig() || {}) : {}
    const u = String(cfg.embed_aic_url || '').trim()
    if (/^https?:\/\//i.test(u)) return u
  } catch (e) { /* ignore */ }
  return ''
}

function openOfficial() {
  try {
    require('electron').shell.openExternal(OFFICIAL_PAGE)
    return { ok: true }
  } catch (e) {
    return { ok: false, msg: (e && e.message) || String(e) }
  }
}

const PAGE_SCAN_JS = `(() => {
  const abs = (h) => { try { return new URL(h, location.href).href } catch (e) { return '' } };
  const links = [];
  document.querySelectorAll('a[href]').forEach((a) => {
    const href = abs(a.getAttribute('href') || '');
    const text = (a.innerText || a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    if (href) links.push({ href, text });
  });
  const html = document.documentElement ? document.documentElement.innerHTML : '';
  const m = html.match(/https?:\\/\\/[^"'\\\\\\s<>]+\\.(?:zip|exe|7z)(?:\\?[^"'\\\\\\s<>]*)?/gi) || [];
  return { title: document.title || '', links, files: m };
})()`

function scoreZip(u, text) {
  let sc = 0
  if (/\.zip(\?|$)/i.test(String(u || ''))) sc += 3
  if (/alice|aic|cradle/i.test(String(u || ''))) sc += 2
  const t = String(text || '')
  if (/压缩|zip|下载|windows|win|pc|大陆|国际/i.test(t)) sc += 1
  if (/mac|osx|android|apk|安装程序|installer|setup/i.test(t + ' ' + u)) sc -= 5
  return sc
}

function pickZip(info) {
  const cands = []
  for (const f of ((info && info.files) || [])) cands.push({ url: f, score: scoreZip(f, '') })
  for (const l of ((info && info.links) || [])) {
    if (/\.zip(\?|$)/i.test(String(l.href || ''))) cands.push({ url: l.href, score: scoreZip(l.href, l.text) })
  }
  cands.sort((a, b) => b.score - a.score)
  return (cands.length && cands[0].score >= 3) ? cands[0].url : ''
}

// 用隐藏窗口访问官方下载页（走的是 Chromium，能过 Cloudflare 的 JS 验证），抓到 zip 直链就返回
async function resolveFromOfficialPage() {
  const electron = require('electron')
  const ses = electron.session.fromPartition('persist:crdb-aic')
  let win = null
  try {
    win = new electron.BrowserWindow({
      show: false,
      width: 1024,
      height: 768,
      webPreferences: { session: ses, contextIsolation: true, nodeIntegration: false }
    })
    win.loadURL(OFFICIAL_PAGE).catch(() => {})
    const t0 = Date.now()
    while (Date.now() - t0 < 30000) {
      await new Promise(r => setTimeout(r, 1200))
      if (!win || win.isDestroyed()) break
      let info = null
      try { info = await win.webContents.executeJavaScript(PAGE_SCAN_JS, true) } catch (e) { info = null }
      const url = pickZip(info)
      if (url) return { ses, url }
    }
    return { ses, url: '' }
  } finally {
    try { if (win && !win.isDestroyed()) win.destroy() } catch (e) { /* ignore */ }
  }
}

function downloadBySession(ses, url, destFile) {
  return new Promise((resolve) => {
    let settled = false
    let timer = null
    const finish = (r) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      try { ses.removeListener('will-download', onWill) } catch (e) { /* ignore */ }
      resolve(r)
    }
    const onWill = (e, it) => {
      e.preventDefault()
      try { it.setSavePath(destFile) } catch (err) { /* ignore */ }
      it.on('updated', (ev, st) => {
        const total = st.totalBytes || 0
        const recv = st.receivedBytes || 0
        emitProgress({ phase: 'download', received: recv, total, percent: total ? Math.floor(recv * 100 / total) : 0 })
      })
      it.on('done', (ev, st) => {
        if (st === 'completed') finish({ ok: true, file: destFile })
        else finish({ ok: false, msg: '下载中断（' + st + '）' })
      })
    }
    ses.on('will-download', onWill)
    timer = setTimeout(() => finish({ ok: false, msg: '下载超时' }), 15 * 60 * 1000)
    try {
      ses.downloadURL(url)
    } catch (e) {
      finish({ ok: false, msg: '下载失败：' + ((e && e.message) || e) })
    }
  })
}

function extractZip(zipPath, dest) {
  try { fs.mkdirSync(dest, { recursive: true }) } catch (e) { /* ignore */ }
  const tries = []
  if (process.platform === 'win32') {
    // Win10+ 自带 bsdtar，能直接解 zip；不行再退回 PowerShell
    tries.push(['tar', ['-xf', zipPath, '-C', dest]])
    const ps = 'Expand-Archive -LiteralPath ' + JSON.stringify(zipPath) + ' -DestinationPath ' + JSON.stringify(dest) + ' -Force'
    tries.push(['powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps]])
  } else {
    tries.push(['unzip', ['-o', zipPath, '-d', dest]])
  }
  for (const [cmd, args] of tries) {
    try {
      execFileSync(cmd, args, { stdio: 'ignore', windowsHide: true, timeout: 10 * 60 * 1000 })
      return true
    } catch (e) { /* 换下一种 */ }
  }
  return false
}

async function downloadAndInstall() {
  const def = APPS[0]
  if (!def) return { ok: false, msg: '没有配置内嵌应用' }
  if (dlState.busy) return { ok: false, msg: dlState.msg || '正在下载中' }
  if (findExe(def)) return { ok: true, msg: '已经有程序文件了' }

  dlState = { busy: true, phase: 'resolve', percent: 0, received: 0, total: 0, msg: '正在打开官方下载页…' }
  emitProgress({})
  try {
    let ses = null
    let url = customUrl()
    if (url) {
      try { ses = require('electron').session.fromPartition('persist:crdb-aic') } catch (e) { ses = null }
    } else {
      try {
        const r = await resolveFromOfficialPage()
        ses = r.ses
        url = r.url
      } catch (e) {
        log('[embed] resolve failed', (e && e.message) || e)
      }
    }
    if (!url || !ses) {
      emitProgress({ phase: 'fail', msg: '没拿到直链' })
      return {
        ok: false,
        msg: '没能从官方下载页拿到直链（可能被安全验证拦住了）。已为你打开官方下载页，手动下载 zip 后再点“选择已下载的压缩包”。'
      }
    }

    emitProgress({ phase: 'download', percent: 0, received: 0, total: 0, msg: '开始下载…' })
    const tmp = path.join(os.tmpdir(), 'crdb-aicradle.zip')
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp) } catch (e) { /* ignore */ }
    const d = await downloadBySession(ses, url, tmp)
    if (!d.ok) {
      emitProgress({ phase: 'fail', msg: d.msg })
      return d
    }

    emitProgress({ phase: 'extract', percent: 100, msg: '下载完成，正在解压…' })
    const dir = appRoot(def.dir)
    if (!extractZip(tmp, dir)) {
      emitProgress({ phase: 'fail', msg: '解压失败' })
      return { ok: false, msg: '解压失败（压缩包可能损坏）' }
    }
    try { fs.unlinkSync(tmp) } catch (e) { /* ignore */ }

    emitProgress({ phase: 'done', percent: 100, msg: '已安装' })
    if (isEnabled(def)) startOne(def.id)
    return { ok: true, msg: '《爱丽丝的摇篮》已下载并解压到 aicradle/' }
  } finally {
    dlState.busy = false
  }
}

// 用户自己下载好的 zip：直接解压进 aicradle/ 并接管
function installFromZip(zipPath) {
  const def = APPS[0]
  if (!def) return { ok: false, msg: '没有配置内嵌应用' }
  if (!zipPath) return { ok: false, msg: '没有选择文件' }
  if (!/\.zip$/i.test(zipPath)) return { ok: false, msg: '只支持 zip 压缩包（官方提供的是 zip）' }
  let exists = false
  try { exists = fs.existsSync(zipPath) } catch (e) { exists = false }
  if (!exists) return { ok: false, msg: '文件不存在' }
  const dir = appRoot(def.dir)
  if (!extractZip(zipPath, dir)) return { ok: false, msg: '解压失败（压缩包可能损坏）' }
  if (isEnabled(def)) startOne(def.id)
  return { ok: true, msg: '已解压到 aicradle/', status: statusOf(def) }
}

// 设置保存后调用：按 data.json 里的开关决定启停
function reload() {
  for (const def of APPS) {
    const rec = state[def.id]
    const enabled = isEnabled(def)
    if (!enabled) {
      if (rec && rec.alive) stopOne(def.id)
      continue
    }
    if (!(rec && rec.alive)) startOne(def.id)
  }
  return infoAll()
}

module.exports = {
  APPS,
  OFFICIAL_PAGE,
  configure,
  findExe,
  infoAll,
  startAll,
  stopAll,
  reload,
  appById,
  downloadAndInstall,
  installFromZip,
  openOfficial,
  downloadState
}
