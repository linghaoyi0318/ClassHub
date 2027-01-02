// HTTP 后端（原 backend.py 的 JS 版）
const http = require('http')
const fs = require('fs')
const path = require('path')
const LD = require('./local_data.js')

const APP_VERSION = '2.8.9'
const PORT = 8791
const REPO = 'linghaoyi0318/Classroom-Dashboard'

function sendJson(res, obj, code) {
  const raw = Buffer.from(JSON.stringify(obj), 'utf8')
  res.writeHead(code || 200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': raw.length,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
  })
  res.end(raw)
}

// ---------- dayView / todayView ----------
function dayView(d, day) {
  const rot = d.rotation || {}
  const ds = LD.fmtDate(day)
  const out = {
    date: ds,
    weekday: LD.isoweekday(day),
    is_sunday: LD.isoweekday(day) === 7,
    class_name: d.class_name || '',
    time_slots: d.time_slots || [],
    check_time: d.check_time || '',
    group_index: null,
    group_no: null,
    group_total: (rot.groups || []).length,
    members: [],
    tasks: { '扫': [], '拖': [], '倒': [] },
    grid: d.grid || [],
    grid_box: d.grid_box || { r0: 0, c0: 0, r1: 9, c1: 9 },
    swap: (d.swap || {})[ds] || []
  }
  const cwd = parseInt(((d.cleanup || {}).weekday), 10) || 3
  if (LD.isoweekday(day) === cwd) {
    const cg = LD.cleanupForDay(d, day)
    if (cg) {
      out.cleanup_group = cg.group
      out.cleanup_tasks = cg.tasks
      out.cleanup_index = cg.index
    }
  }
  const pen = LD.penaltyFor(d, day)
  if (pen) {
    out.is_penalty = true
    out.penalty = pen
    let pt = {
      '扫': ((pen.tasks || {})['扫'] || []).slice(),
      '拖': ((pen.tasks || {})['拖'] || []).slice(),
      '倒': ((pen.tasks || {})['倒'] || []).slice()
    }
    pt = LD.applySwap(d, pt, day)
    out.tasks = pt
    out.members = (pen.members || []).slice()
    out.group_no = null
    out.group_index = null
    return out
  }
  const r = LD.todayTasks(rot, day, d.penalties)
  if (r.idx === null) return out
  const t = LD.applySwap(d, r.tasks, day)
  out.group_index = r.idx
  out.group_no = r.idx + 1
  out.members = r.members
  out.tasks = t
  return out
}

function todayView(data) {
  const d = data || LD.loadData()
  const today = LD.debugToday(d)
  const out = dayView(d, today)
  out.tomorrow = dayView(d, LD.addDays(today, 1))
  out.tomorrow.swap = []
  out.debug_date = LD._DEBUG_DAY ? LD.fmtDate(LD._DEBUG_DAY) : (d.debug_date || null)
  out.quote = LD.quoteForDay(d, today)
  return out
}

// ---------- 检查更新（4 源并发） ----------
function verTuple(v) {
  const out = String(v || '').trim().replace(/^[vV]+/, '').split('.').map((x) => { const n = parseInt(x, 10); return isNaN(n) ? 0 : n })
  while (out.length < 3) out.push(0)
  return out.slice(0, 3)
}
function cmpVer(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}
function releaseUrls() {
  const base = 'api.github.com/repos/' + REPO + '/releases/latest'
  return [
    ['github', 'https://' + base],
    ['ghproxy.net', 'https://ghproxy.net/https://' + base],
    ['gh-proxy', 'https://gh-proxy.com/https://' + base],
    ['gh-proxy.cc', 'https://gh-proxy.cc/https://' + base]
  ]
}
function fetchJson(url, timeoutMs) {
  return new Promise((resolve) => {
    const https = require('https')
    const t0 = Date.now()
    const req = https.get(url, { timeout: timeoutMs || 2500, headers: { 'User-Agent': 'CRDB/' + APP_VERSION, 'Accept': 'application/vnd.github+json' } }, (r) => {
      let b = ''
      r.setEncoding('utf8')
      r.on('data', (c) => { b += c })
      r.on('end', () => {
        try { resolve({ ok: true, obj: JSON.parse(b), ms: Date.now() - t0 }) }
        catch (e) { resolve({ ok: false, ms: null, err: 'json' }) }
      })
    })
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, ms: null, err: 'timeout' }) })
    req.on('error', (e) => resolve({ ok: false, ms: null, err: String(e).slice(0, 80) }))
  })
}
async function checkUpdate() {
  const info = { ok: false, current: APP_VERSION, latest: '', has_update: false, url: '', notes: '', asset: '', mirror: '', mirrors: [], ms: null }
  const urls = releaseUrls()
  const results = await Promise.all(urls.map(async ([name, u]) => {
    const r = await fetchJson(u, 2500)
    return { name, ...r }
  }))
  let first = null
  for (const r of results) {
    info.mirrors.push(r.ok ? { name: r.name, ok: true, ms: r.ms } : { name: r.name, ok: false, ms: r.ms, err: r.err })
    if (r.ok && !first) first = r
  }
  info.mirrors.sort((a, b) => (Number(!a.ok) - Number(!b.ok)) || ((a.ms || 999999) - (b.ms || 999999)))
  if (!first) { info.error = '所有源都连不上'; return info }
  const o = first.obj || {}
  const tag = String(o.tag_name || '')
  info.latest = tag
  info.url = String(o.html_url || '')
  info.notes = String(o.body || '')
  for (const a of (o.assets || [])) {
    if (String(a.name || '').toLowerCase().endsWith('.zip')) { info.asset = String(a.browser_download_url || ''); break }
  }
  info.has_update = cmpVer(verTuple(tag), verTuple(APP_VERSION)) > 0
  info.mirror = first.name
  info.ms = first.ms
  info.ok = true
  // 下载源：镜像 + github 直连，现场测下载速度
  const dl = []
  if (info.asset) {
    dl.push({ name: 'ghproxy.net', url: 'https://ghproxy.net/' + info.asset })
    dl.push({ name: 'gh-proxy', url: 'https://gh-proxy.com/' + info.asset })
    dl.push({ name: 'gh-proxy.cc', url: 'https://gh-proxy.cc/' + info.asset })
    dl.push({ name: 'github', url: info.asset })
  }
  if (!dl.length) { info.downloads = []; return info }
  const probed = await Promise.all(dl.map(async (x) => {
    const r = await probeUrl(x.url, 6000)
    return { ...x, ok: r.ok, probe_ms: r.ms, kbps: r.kbps }
  }))
  // 镜像优先（github 直连国内太慢，永远放最后），同组里按下载速度排；失败的放最后
  const rank = (x) => (x.name === 'github' ? 1 : 0)
  probed.sort((a, b) => (Number(!a.ok) - Number(!b.ok)) || (rank(a) - rank(b)) || (b.kbps - a.kbps))
  info.downloads = probed.map(x => ({ name: x.name, url: x.url, ok: x.ok, kbps: x.kbps }))
  return info
}
// 测下载速度：下 256KB 看用时
function probeUrl(url, timeoutMs) {
  return new Promise((resolve) => {
    const https = require('https')
    const t0 = Date.now()
    let got = 0
    const limit = 262144
    const req = https.get(url, {
      timeout: timeoutMs || 6000,
      headers: { 'User-Agent': 'CRDB-Probe/' + APP_VERSION, 'Range': 'bytes=0-' + (limit - 1) }
    }, (r) => {
      if (r.statusCode >= 400) { r.resume(); resolve({ ok: false, kbps: 0, ms: Date.now() - t0 }); return }
      r.on('data', (c) => {
        got += c.length
        if (got >= limit) {
          const ms = Date.now() - t0
          r.destroy()
          resolve({ ok: true, kbps: Math.round(got / 1024 / (ms / 1000)), ms })
        }
      })
      r.on('end', () => {
        const ms = Date.now() - t0
        resolve({ ok: got > 0, kbps: got ? Math.round(got / 1024 / Math.max(0.001, ms / 1000)) : 0, ms })
      })
    })
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, kbps: 0, ms: Date.now() - t0 }) })
    req.on('error', () => resolve({ ok: false, kbps: 0, ms: Date.now() - t0 }))
  })
}

// ---------- 路由 ----------
function readBody(req) {
  return new Promise((resolve) => {
    let b = ''
    req.on('data', (c) => { b += c })
    req.on('end', () => {
      try { resolve(b ? JSON.parse(b) : {}) } catch (e) { resolve({}) }
    })
  })
}
function debugOk(q, body) {
  let tok = q.token || (body && body.token) || ''
  if (!tok) return false
  const d = LD.loadData()
  return tok === String(d.debug_token || '')
}

async function handleGet(req, res, p, q) {
  if (p === '/api/ping') return sendJson(res, { ok: true, version: APP_VERSION, data_dir: LD.ensureDir() })
  if (p === '/api/data') return sendJson(res, LD.loadData())
  if (p === '/api/today') return sendJson(res, todayView())
  if (p === '/api/messages') return sendJson(res, { messages: LD.loadMsgs() })
  if (p === '/api/debug/state') {
    if (!debugOk(q)) return sendJson(res, { ok: false, error: '未配对' }, 403)
    const d = LD.loadData()
    return sendJson(res, { ok: true, debug_date: d.debug_date || null, real_date: LD.todayDateStr() })
  }
  if (p === '/api/preview') {
    let day = LD.toDate(q.date || '') || LD.todayDateObj()
    const d = LD.loadData()
    const rot = d.rotation || {}
    const r = LD.todayTasks(rot, day, d.penalties)
    return sendJson(res, {
      date: LD.fmtDate(day), is_sunday: LD.isoweekday(day) === 7,
      group_no: r.idx === null ? null : r.idx + 1,
      members: r.members, tasks: r.tasks
    })
  }
  if (p === '/api/check_update') return sendJson(res, await checkUpdate())
  if (p === '/api/background' || p === '/api/settings_background') {
    const f = p.endsWith('settings_background') ? LD.SET_BG_FILE : LD.BG_FILE
    if (!fs.existsSync(f)) return sendJson(res, { ok: false, reason: 'no background' })
    const b64 = fs.readFileSync(f).toString('base64')
    return sendJson(res, { ok: true, data: 'data:image/png;base64,' + b64 })
  }
  if (p === '/api/w/data') {
    const d = LD.loadData()
    return sendJson(res, { class_name: d.class_name || '', faq: d.faq || [], rules: d.rules || [], time_slots: d.time_slots || [], check_time: d.check_time || '' })
  }
  if (p === '/api/w/messages') return sendJson(res, { messages: LD.loadMsgs() })
  if (p === '/api/w/today') {
    const tv = todayView()
    const keep = {}
    for (const k of ['class_name', 'date', 'is_sunday', 'group_no', 'group_total', 'tasks', 'members', 'cleanup_tasks', 'is_penalty']) if (k in tv) keep[k] = tv[k]
    return sendJson(res, keep)
  }
  if (p === '/') {
    const raw = Buffer.from(WEB_HTML, 'utf8')
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': raw.length })
    return res.end(raw)
  }
  sendJson(res, { error: 'not found' }, 404)
}

async function handlePost(req, res, p, q) {
  const body = await readBody(req)
  if (await handlePostQuick(res, p, q, body)) return
  if (await handlePostMore(req, res, p, q, body)) return
  sendJson(res, { error: 'not found' }, 404)
}

async function handlePostQuick(res, p, q, body) {
  if (p === '/api/login') return sendJson(res, { ok: LD.checkAdmin(String(body.password || '')) })
  if (p === '/api/set_password') {
    const pw = String(body.password || '')
    if (!pw) return sendJson(res, { ok: false, error: '密码不能为空' })
    const d = LD.loadData(); d.admin_hash = LD.hashPw(pw); LD.saveData(d)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/onboarded') { const d = LD.loadData(); d.onboarded = true; LD.saveData(d); return sendJson(res, { ok: true }) }
  if (p === '/api/debug/date') {
    if (!debugOk(q, body)) return sendJson(res, { ok: false, error: '未配对' }, 403)
    const ok = LD.setDebugDate(body.date || '')
    const d = LD.loadData()
    sendJson(res, { ok, debug_date: d.debug_date || null })
    return true
  }
  if (p === '/api/debug/pair') {
    const d = LD.loadData()
    const code = String(Math.floor(Math.random() * 1000000)).padStart(6, '0')
    d.debug_token = code; LD.saveData(d)
    sendJson(res, { ok: true, token: code })
    return true
  }
  if (p === '/api/debug/unpair') { const d = LD.loadData(); d.debug_token = ''; LD.saveData(d); return sendJson(res, { ok: true }) }
  if (p === '/api/debug/clear_password') {
    if (!debugOk(q, body)) return sendJson(res, { ok: false, error: '未配对' }, 403)
    const d = LD.loadData(); d.admin_hash = ''; LD.saveData(d)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/debug/set_password') {
    if (!debugOk(q, body)) return sendJson(res, { ok: false, error: '未配对' }, 403)
    const pw = String(body.password || '')
    if (!pw) return sendJson(res, { ok: false, error: '密码不能为空' })
    const d = LD.loadData(); d.admin_hash = LD.hashPw(pw); LD.saveData(d)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/save') {
    const data = body.data
    if (!data || typeof data !== 'object') return sendJson(res, { ok: false, error: '缺少 data' }, 400)
    const cur = LD.loadData()
    Object.assign(cur, data)
    const m = LD.migrate(cur)
    LD.cleanOldSwap(m)
    LD.saveData(m)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/swap') {
    const a = String(body.a || ''), b = String(body.b || '')
    const ds = String(body.date || LD.todayDateStr())
    if (!a || !b || a === b) return sendJson(res, { ok: false, error: '要选两个不同的人' })
    const d = LD.loadData()
    d.swap = d.swap || {}
    const arr = d.swap[ds] || []
    arr.push([a, b]); d.swap[ds] = arr
    LD.saveData(d)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/swap_clear') {
    const ds = String(body.date || LD.todayDateStr())
    const d = LD.loadData(); if (d.swap) delete d.swap[ds]; LD.saveData(d)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/message') {
    const text = String(body.text || '').trim()
    if (!text) return sendJson(res, { ok: false, error: '内容为空' })
    const st = new Date().toTimeString().slice(0, 5)
    const dt = new Date()
    const stamp = String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0') + ' ' + st
    LD.addMsg('[' + stamp + '] ' + text, !!body.web)
    sendJson(res, { ok: true, messages: LD.loadMsgs() })
    return true
  }
  if (p === '/api/w/msg') {
    const text = String(body.text || '').trim()
    if (!text) return sendJson(res, { ok: false, error: '内容为空' })
    const dt = new Date()
    const stamp = String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0') + ' ' + dt.toTimeString().slice(0, 5)
    LD.addMsg('[' + stamp + '] ' + text, true)
    sendJson(res, { ok: true, messages: LD.loadMsgs() })
    return true
  }
  if (p === '/api/message_delete') {
    const msgs = LD.loadMsgs()
    const i = parseInt(body.index, 10)
    if (isNaN(i) || i < 0 || i >= msgs.length) return sendJson(res, { ok: false, error: '越界' })
    msgs.splice(i, 1); LD.saveMsgs(msgs)
    sendJson(res, { ok: true, messages: msgs })
    return true
  }
  if (p === '/api/cleanup_set') {
    const gr = body.groups
    if (!Array.isArray(gr)) return sendJson(res, { ok: false, error: '格式不对' })
    const out = []
    for (const it of gr) {
      if (!it || typeof it !== 'object') continue
      const gname = String(it.group || '').trim()
      const tasks = []
      for (const tk of (it.tasks || [])) {
        if (!tk || typeof tk !== 'object') continue
        const tn = String(tk.task || '').trim()
        const raw = tk.members || []
        let members
        if (raw.length && typeof raw[0] === 'string') members = raw.map((x) => String(x).trim()).filter(Boolean)
        else members = raw.filter(Array.isArray).map((c) => c.map((x) => String(x).trim()).filter(Boolean))
        if (tn || (members && members.length)) tasks.push({ task: tn, members })
      }
      if (gname || tasks.length) out.push({ group: gname, tasks })
    }
    const d = LD.loadData()
    const old = d.cleanup || {}
    const base_date = body.base_date || old.base_date || ''
    let base_index = body.base_index; if (base_index === undefined || base_index === null) base_index = old.base_index || 0
    let wd = body.weekday; if (wd === undefined || wd === null) wd = old.weekday || 3
    wd = parseInt(wd, 10); if (isNaN(wd) || wd < 1 || wd > 7) wd = 3
    d.cleanup = { groups: out, base_date, base_index: parseInt(base_index, 10) || 0, weekday: wd }
    LD.saveData(d)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/reset') { LD.saveData(LD.migrate(LD.defaultData())); return sendJson(res, { ok: true }) }
  return false
}

// 追加的 POST 路由（插到 handlePost 前）
async function handlePostMore(req, res, p, q, body) {
  if (p === '/api/penalty_set') {
    const ds = String(body.date || '')
    const day = LD.toDate(ds)
    if (!day) return sendJson(res, { ok: false, error: '日期不对' })
    const tasks = body.tasks || {}
    if (!tasks || typeof tasks !== 'object') return sendJson(res, { ok: false, error: '分工格式不对' })
    const clean = { '扫': [], '拖': [], '倒': [] }
    const seen = new Set()
    for (const k of ['扫', '拖', '倒']) {
      for (let nm of (tasks[k] || [])) {
        nm = String(nm).trim()
        if (nm && !seen.has(nm)) { clean[k].push(nm); seen.add(nm) }
      }
    }
    if (!seen.size) return sendJson(res, { ok: false, error: '至少选一个人' })
    const d = LD.loadData()
    d.penalties = d.penalties || {}
    d.penalties[LD.fmtDate(day)] = { tasks: clean, members: Array.from(seen) }
    LD.saveData(d)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/penalty_clear') {
    const ds = String(body.date || '')
    const d = LD.loadData()
    let pen = d.penalties || {}
    if (ds) delete pen[ds]; else pen = {}
    d.penalties = pen
    LD.saveData(d)
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/import_roster') {
    const text = String(body.text || '')
    const groups = []
    for (let line of text.split('\n')) {
      line = line.trim()
      if (!line) continue
      if (line.includes('|')) line = line.split('|')[1] || ''
      for (const sep of ['，', '、', ';', '；']) line = line.split(sep).join(',')
      let parts = []
      for (const chunk of line.split(',')) parts = parts.concat(chunk.split(/\s+/))
      const members = parts.map((x) => x.trim()).filter(Boolean)
      if (members.length) groups.push(members)
    }
    if (!groups.length) return sendJson(res, { ok: false, error: '没读到任何名单' })
    const d = LD.loadData()
    d.rotation = d.rotation || {}
    d.rotation.groups = groups
    LD.saveData(d)
    sendJson(res, { ok: true, groups })
    return true
  }
  if (p === '/api/export') {
    const kind = String(body.kind || 'all')
    const d = LD.loadData()
    const out = { crdb: 1, type: kind }
    if (kind === 'roster' || kind === 'all') out.rotation = d.rotation
    if (kind === 'all') { out.data = d }
    sendJson(res, { ok: true, data: out })
    return true
  }
  if (p === '/api/template') {
    const kind = String(body.kind || 'roster')
    let t
    if (kind === 'roster') {
      t = { crdb: 1, type: 'roster',
        groups: [['A1', 'A2', 'A3', 'A4', 'A5'], ['B1', 'B2', 'B3', 'B4'], ['C1', 'C2', 'C3', 'C4', 'C5'], ['D1', 'D2', 'D3', 'D4']],
        base_date: LD.fmtDate(LD.todayDateObj()), base_index: 1 }
    } else {
      const d = LD.defaultData()
      t = { crdb: 1, type: 'settings', settings: {
        class_name: d.class_name || '', ui_text: d.ui_text || {}, time_slots: d.time_slots || [],
        check_time: d.check_time || '', rule_code: d.rule_code || '', grid: d.grid || [],
        grid_box: d.grid_box || {}, penalties: {}, faq: [], rules: [],
        web_pw: '1234', web_port: 25565, ui_theme: 'dark',
        win_mode: 'fullscreen', win_size: '1280x800' } }
    }
    sendJson(res, { ok: true, kind, data: JSON.stringify(t, null, 2) })
    return true
  }
  if (p === '/api/background_clear') {
    const scope = String(body.scope || '')
    const target = scope === 'settings' ? LD.SET_BG_FILE : LD.BG_FILE
    try { if (fs.existsSync(target)) fs.unlinkSync(target) } catch (e) { /* ignore */ }
    if (scope !== 'settings') {
      const d = LD.loadData()
      d.bg_image = ''
      LD.saveData(d)
    }
    sendJson(res, { ok: true })
    return true
  }
  if (p === '/api/import_file') {
    const text = String(body.text || '')
    const kind = String(body.kind || '')
    let obj = null
    try { obj = JSON.parse(text) } catch (e) { obj = null }
    if (obj === null) {
      // .txt：一组一行
      const groups = []
      for (let line of text.split(/\r?\n/)) {
        line = line.trim()
        if (!line) continue
        if (line.includes('|')) line = line.split('|').slice(1).join('|')
        line = line.replace(/[，、;；]/g, ',')
        const mem = []
        for (const chunk of line.split(',')) mem.push(...chunk.split(/\s+/))
        const clean = mem.map(x => x.trim()).filter(Boolean)
        if (clean.length) groups.push(clean)
      }
      if (!groups.length) { sendJson(res, { ok: false, error: '文件不是 JSON，也没读到名单' }); return true }
      const d = LD.loadData()
      d.rotation = d.rotation || {}
      d.rotation.groups = groups
      LD.saveData(d)
      sendJson(res, { ok: true, did: ['roster'] })
      return true
    }
    if (typeof obj !== 'object' || Array.isArray(obj)) { sendJson(res, { ok: false, error: '格式不对' }); return true }
    const d = LD.loadData()
    const k = kind || String(obj.type || '')
    const did = []
    if ((k === 'roster' || k === 'all') && Array.isArray(obj.groups)) {
      const groups = []
      for (const g of obj.groups) {
        if (!Array.isArray(g)) continue
        const mem = g.map(x => String(x).trim()).filter(Boolean)
        if (mem.length) groups.push(mem)
      }
      if (groups.length) {
        d.rotation = d.rotation || {}
        d.rotation.groups = groups
        if (obj.base_date) d.rotation.base_date = String(obj.base_date)
        if (typeof obj.base_index === 'number') d.rotation.base_index = obj.base_index
        did.push('roster')
      }
    }
    if ((k === 'roster' || k === 'all') && obj.rotation && Array.isArray(obj.rotation.groups)) {
      const mem = obj.rotation.groups.map(g => (Array.isArray(g) ? g.map(x => String(x).trim()).filter(Boolean) : [])).filter(g => g.length)
      if (mem.length) { d.rotation = d.rotation || {}; d.rotation.groups = mem; did.push('roster') }
    }
    if ((k === 'settings' || k === 'all') && obj.settings && typeof obj.settings === 'object') {
      const s = obj.settings
      for (const key of ['class_name', 'ui_text', 'time_slots', 'check_time', 'rule_code', 'grid', 'grid_box', 'penalties', 'faq', 'rules', 'web_pw', 'web_port', 'ui_theme', 'win_mode', 'win_size']) {
        if (key in s) d[key] = s[key]
      }
      did.push('settings')
    }
    if (!did.length) { sendJson(res, { ok: false, error: '文件里没有可导入的内容' }); return true }
    LD.saveData(LD.migrate(d))
    sendJson(res, { ok: true, did })
    return true
  }
  return false
}

// ---------- 网页端 HTML ----------
const WEB_HTML = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
  + '<meta name="viewport" content="width=device-width,initial-scale=1"><title>CRDB</title>'
  + '<style>body{margin:0;font-family:"Microsoft YaHei","PingFang SC",sans-serif;background:#111;color:#e6e6e6}'
  + '.top{padding:16px;font-size:22px;font-weight:700;border-bottom:1px solid #333}'
  + '.tabs{display:flex;gap:4px;padding:8px 16px;border-bottom:1px solid #333}'
  + '.tab{padding:6px 14px;cursor:pointer;border:1px solid #333;border-radius:4px}'
  + '.tab.on{background:#e6e6e6;color:#111}.page{padding:16px}'
  + '.row{padding:6px 0;font-size:18px}.dim{color:#888;font-size:14px}'
  + '.msg{padding:4px 0;border-bottom:1px solid #222;font-size:15px}'
  + 'textarea{background:#1a1a1a;color:#e6e6e6;border:1px solid #333;padding:8px;border-radius:4px;width:100%;box-sizing:border-box}'
  + 'button{padding:8px 18px;border:1px solid #555;background:#222;color:#e6e6e6;border-radius:4px;cursor:pointer}</style></head><body>'
  + '<div class="top" id="title">加载中…</div>'
  + '<div class="tabs"><div class="tab on" data-t="labor">劳动</div><div class="tab" data-t="qa">问答</div>'
  + '<div class="tab" data-t="board">留言板</div><div class="tab" data-t="rules">规定</div></div>'
  + '<div class="page" id="page"></div><script>'
  + 'let tab="labor";function api(p,o){return fetch(p,o||{}).then(r=>r.json())}'
  + 'document.querySelectorAll(".tab").forEach(el=>el.onclick=()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.remove("on"));el.classList.add("on");tab=el.dataset.t;load()});'
  + 'async function load(){const pg=document.getElementById("page");'
  + 'if(tab==="labor"){const t=await api("/api/w/today");document.getElementById("title").textContent=(t.class_name||"")+" · 今日扫地";'
  + 'let h="";if(t.cleanup_tasks&&t.cleanup_tasks.length){'
  + 'h+="<div class=dim>大扫除</div>";t.cleanup_tasks.forEach(it=>{h+="<div class=row>"+it.task+"："+(it.members||[]).join("，")+"</div>"});}'
  + 'else{if(t.group_no)h+="<div class=dim>第 "+t.group_no+" 组</div>";const tk=t.tasks||{};'
  + '["扫","拖","倒"].forEach(k=>{h+="<div class=row>"+k+"："+((tk[k]||[]).join("，")||"—")+"</div>"});}'
  + 'pg.innerHTML=h}else if(tab==="qa"||tab==="rules"){const d=await api("/api/w/data");const arr=tab==="qa"?d.faq:d.rules;'
  + 'document.getElementById("title").textContent=(d.class_name||"");pg.innerHTML=(arr||[]).map(x=>"<div class=row>"+x.q+"</div><div class=dim>"+x.a+"</div>").join("")}'
  + 'else{const m=await api("/api/w/messages");pg.innerHTML=m.messages.map(x=>"<div class=msg>"+x+"</div>").join("")'
  + '+"<textarea id=txt rows=2 placeholder=写点留言></textarea><button onclick=send()>发送</button>"}}'
  + 'async function send(){const t=document.getElementById("txt").value.trim();if(!t)return;'
  + 'await api("/api/w/msg",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:t})});document.getElementById("txt").value="";load()}'
  + 'load();setInterval(load,30000)</script></body></html>'

// ---------- 启动 ----------
function start() {
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x')
      const p = u.pathname
      const q = {}
      u.searchParams.forEach((v, k) => { q[k] = v })
      if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end() }
      if (req.method === 'GET') return await handleGet(req, res, p, q)
      if (req.method === 'POST') return await handlePost(req, res, p, q)
      sendJson(res, { error: 'method' }, 405)
    } catch (e) {
      try { sendJson(res, { ok: false, error: String(e) }, 500) } catch (e2) { /* ignore */ }
    }
  })
  server.listen(PORT, '127.0.0.1', () => console.log('CRDB backend on 127.0.0.1:' + PORT))
  // 网页端（25565）
  try {
    const d = LD.loadData()
    const wp = parseInt(d.web_port, 10) || 25565
    const web = http.createServer(async (req, res) => {
      try {
        const u = new URL(req.url, 'http://x')
        const p = u.pathname
        if (req.method === 'GET') return await handleGet(req, res, p, {})
        if (req.method === 'POST') return await handlePost(req, res, p, {})
        sendJson(res, { error: 'method' }, 405)
      } catch (e) {
        try { sendJson(res, { ok: false, error: String(e) }, 500) } catch (e2) { /* ignore */ }
      }
    })
    web.listen(wp, '0.0.0.0', () => console.log('CRDB web on 0.0.0.0:' + wp))
  } catch (e) { console.error('[web] start failed:', e) }
  return server
}

module.exports = { start, dayView, todayView, checkUpdate, APP_VERSION, PORT }

if (require.main === module) { start() }
