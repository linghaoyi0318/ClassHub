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

let opts = { rootDir: '', getConfig: () => ({}), log: () => {} }
const state = {} // id -> { proc, pid, exe, alive, helper, err, startedAt }

function configure(o) {
  opts = Object.assign({ rootDir: '', getConfig: () => ({}), log: () => {} }, o || {})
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
  configure,
  findExe,
  infoAll,
  startAll,
  stopAll,
  reload,
  appById
}
