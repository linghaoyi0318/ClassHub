// 数据层（原 local_data.py 的 JS 版）
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const os = require('os')

const APP_DIR = 'Classroom Dashboard'
const ADMIN_SALT = 'DutyRoster2026'
const ADMIN_HASH = ''
const WEB_PW_DEFAULT = '1234'
const GRID_ROWS = 12
const GRID_COLS = 20

function dataDir() {
  const base = process.env.USERPROFILE || process.env.HOME || os.homedir()
  return path.join(base, APP_DIR)
}
function ensureDir() {
  try {
    fs.mkdirSync(dataDir(), { recursive: true })
    return dataDir()
  } catch (e) {
    return path.dirname(process.argv[1] || '.')
  }
}
const DATA_FILE = path.join(ensureDir(), 'data.json')
const MSG_FILE = path.join(ensureDir(), 'messages.txt')
const BG_FILE = path.join(ensureDir(), 'background.png')
const SET_BG_FILE = path.join(ensureDir(), 'settings_background.png')

function blankGrid() {
  const out = []
  for (let i = 0; i < GRID_ROWS; i++) {
    const row = []
    for (let j = 0; j < GRID_COLS; j++) row.push('')
    out.push(row)
  }
  return out
}

const ROTATION_GROUPS = [["A1", "A2", "A3", "A4", "A5", "A6"], ["A7", "A8", "A9", "A10", "A11"], ["A12", "A13", "A14", "A15", "A16", "A17"], ["A18", "A19", "A20", "A21", "A22"], ["A23", "A24", "A25", "A26", "A27", "A28"], ["A29", "A30", "A31", "A32", "A33", "A34"], ["A35", "A36", "A37", "A38", "A39", "A40"], ["A41", "A42", "A43", "A44", "A45"]]

const CLEANUP_SEED = [{"group": "1组", "tasks": [{"task": "教室扫地（要扫座位）", "members": ["B1", "B2", "B3", "B4"]}, {"task": "教室拖地", "members": ["B5", "B6", "B7"]}, {"task": "清理桌椅1、2、3/4列垃圾并摆放整齐", "members": ["B8"]}, {"task": "清理桌椅5、6、7、8列垃圾并摆放整齐", "members": ["B9"]}, {"task": "讲桌（抹擦、摆放）", "members": ["B10"]}, {"task": "饮水机（湿擦）、多媒体（干擦）", "members": ["B11"]}, {"task": "黑板（湿擦+干擦）", "members": ["B12"]}, {"task": "窗台、窗槽（整洁无灰尘、整齐摆放物品）", "members": ["B13", "B14"]}, {"task": "倒垃圾，卫生角整齐摆放工具", "members": ["B15"]}]}, {"group": "2组", "tasks": [{"task": "教室扫地（要扫座位）", "members": ["B16", "B17", "B18", "B19"]}, {"task": "教室拖地", "members": ["B20", "B21", "B22"]}, {"task": "清理桌椅1、2、3/4列垃圾并摆放整齐", "members": ["B23"]}, {"task": "清理桌椅5、6、7、8列垃圾并摆放整齐", "members": ["B24"]}, {"task": "讲桌（抹擦、摆放）", "members": ["B25"]}, {"task": "饮水机（湿擦）、多媒体（干擦）", "members": ["B26"]}, {"task": "黑板（湿擦+干擦）", "members": ["B27"]}, {"task": "窗台、窗槽（整洁无灰尘、整齐摆放物品）", "members": ["B28", "B29"]}, {"task": "倒垃圾，卫生角整齐摆放工具", "members": ["B30"]}]}, {"group": "3组", "tasks": [{"task": "教室扫地（要扫座位）", "members": ["B31", "B32", "B33", "B34"]}, {"task": "教室拖地", "members": ["B35", "B36", "B37"]}, {"task": "清理桌椅1、2、3/4列垃圾并摆放整齐", "members": ["B38"]}, {"task": "清理桌椅5、6、7、8列垃圾并摆放整齐", "members": ["B39"]}, {"task": "讲桌（抹擦、摆放）", "members": ["B40"]}, {"task": "饮水机（湿擦）、多媒体（干擦）", "members": ["B41"]}, {"task": "黑板（湿擦+干擦）", "members": ["B42"]}, {"task": "窗台、窗槽（整洁无灰尘、整齐摆放物品）", "members": ["B43", "B44"]}, {"task": "倒垃圾，卫生角整齐摆放工具", "members": ["B45"]}]}]

function seedRotation() {
  return {
    groups: JSON.parse(JSON.stringify(ROTATION_GROUPS)),
    base_date: "2026-12-12",
    base_index: 1
  }
}

// ---------- 默认数据 ----------
let _DEBUG_DAY = null

function defaultData() {
  return {
    class_name: '高二二班',
    ui_text: {
      page_labor_title: '今日扫地',
      page_qa_title: '问答',
      page_board_title: '留言板',
      page_rules_title: '规定',
      page_settings_title: '设置',
      nav_labor: '劳动',
      nav_qa: 'Q&A',
      nav_board: '留言板',
      nav_rules: '规定',
      nav_settings: '设置',
      label_time: '当前时间',
      label_check: '检查时间'
    },
    time_slots: [
      { name: '上午', range: '7:15-7:25' },
      { name: '中午', range: '12:10-12:20' },
      { name: '下午', range: '17:40-17:45' }
    ],
    check_time: '17:45',
    rotation: seedRotation(),
    swap: {},
    penalties: {},
    cleanup: { groups: JSON.parse(JSON.stringify(CLEANUP_SEED)), base_date: '2026-12-30', base_index: 0, weekday: 3 },
    grid: blankGrid(),
    grid_box: { r0: 0, c0: 0, r1: GRID_ROWS - 1, c1: GRID_COLS - 1 },
    win_mode: 'fullscreen',
    win_size: '1280x800',
    autostart_app: false,
    autostart_ui: true,
    tray_hide: true,
    font_size: 21,
    bg_opacity: 100,
    alarm: { enabled: false, time: '17:30' },
    grid_layers: [],
    grid_layer_active: 0,
    ui_theme: 'dark',
    bg_image: '',
    web_pw: WEB_PW_DEFAULT,
    web_port: 25565,
    faq: [
      { q: '值日怎么排的？', a: '按组轮换，每天一组。按人数分工。' },
      { q: '临时有事怎么办？', a: '找当天的同学在设置里做一次「人员调换」，只对当天有效。' }
    ],
    rules: [
      { q: '打扫时间', a: '7:15-7:25、12:10-12:20、17:40-17:45，检查时间 17:45。' },
      { q: '打扫要求', a: '地面扫干净、拖干净，垃圾倒掉，桌椅摆整齐。' }
    ],
    quotes: [
      '少年有梦，不应止于心动，更应付诸行动。',
      '每天进步一点点，一年后就是 37.8 倍。',
      '不是因为看到了希望才坚持，而是坚持了才看到希望。',
      '种一棵树最好的时间是十年前，其次是现在。',
      '你所有的努力，终将变成你想要的样子。',
      '今天的扫地，明天的干净。',
      '认真做事的人，运气都不会太差。',
      '把简单的事做好，就是不简单。',
      '每一个不曾起舞的日子，都是对生命的辜负。',
      '路虽远，行则将至；事虽难，做则必成。'
    ],
    festival: '',
    debug_date: '',
    onboarded: false,
    debug_token: '',
    admin_hash: ''
  }
}

// ---------- 日期工具 ----------
function parseDate(s) {
  // 'YYYY-MM-DD' -> {y,m,d} 或 null
  if (!s || typeof s !== 'string') return null
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  return { y: +m[1], m: +m[2], d: +m[3] }
}
function toDate(s) {
  const o = parseDate(s)
  if (!o) return null
  return new Date(Date.UTC(o.y, o.m - 1, o.d))
}
function fmtDate(dt) {
  if (!dt) return ''
  const p = (n) => String(n).padStart(2, '0')
  return dt.getUTCFullYear() + '-' + p(dt.getUTCMonth() + 1) + '-' + p(dt.getUTCDate())
}
function addDays(dt, n) {
  return new Date(dt.getTime() + n * 86400000)
}
function daysBetween(d1, d2) {
  return Math.round((d2.getTime() - d1.getTime()) / 86400000)
}
function isoweekday(dt) {
  const w = dt.getUTCDay() // 0=Sun
  return w === 0 ? 7 : w
}
function todayDateStr() {
  const now = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate())
}
function todayDateObj() {
  const s = todayDateStr()
  const o = parseDate(s)
  return new Date(Date.UTC(o.y, o.m - 1, o.d))
}

function debugToday(data) {
  if (_DEBUG_DAY) return _DEBUG_DAY
  try {
    const d = data || loadData()
    const ds = String(d.debug_date || '')
    if (ds) {
      const o = toDate(ds)
      if (o) return o
    }
  } catch (e) { /* ignore */ }
  return todayDateObj()
}

function setDebugDate(ds) {
  const d = loadData()
  if (!ds) {
    _DEBUG_DAY = null
    d.debug_date = ''
    saveData(d)
    return true
  }
  const o = toDate(String(ds))
  if (!o) return false
  _DEBUG_DAY = o
  d.debug_date = fmtDate(o)
  saveData(d)
  return true
}

// ---------- 迁移 ----------
function migrate(d) {
  const base = defaultData()
  for (const k of Object.keys(base)) {
    if (!(k in d)) d[k] = base[k]
  }
  if (typeof d.admin_hash !== 'string') d.admin_hash = ''
  d.onboarded = !!d.onboarded
  if (!d.ui_text || typeof d.ui_text !== 'object') d.ui_text = Object.assign({}, base.ui_text)
  else for (const k of Object.keys(base.ui_text)) if (!(k in d.ui_text)) d.ui_text[k] = base.ui_text[k]

  let rot = d.rotation
  if (!rot || typeof rot !== 'object') rot = seedRotation()
  if (!Array.isArray(rot.groups)) rot.groups = []
  rot.groups = rot.groups.filter((g) => Array.isArray(g) && g.length)
  if (!rot.groups.length) rot = seedRotation()
  if (!rot.base_date) rot.base_date = '2026-12-12'
  if (rot.base_index === undefined) rot.base_index = 1
  d.rotation = rot
  delete d.tasks

  for (const key of ['faq', 'rules', 'time_slots']) {
    if (!Array.isArray(d[key])) d[key] = base[key]
  }

  if (!d.swap || typeof d.swap !== 'object') d.swap = {}
  if (!d.penalties || typeof d.penalties !== 'object') d.penalties = {}
  if (!Array.isArray(d.quotes) || !d.quotes.length) d.quotes = base.quotes

  let g = d.grid
  if (!Array.isArray(g) || g.length !== GRID_ROWS || g.some((r) => !Array.isArray(r) || r.length !== GRID_COLS)) {
    const old = Array.isArray(g) ? g : []
    const ng = blankGrid()
    for (let i = 0; i < Math.min(old.length, GRID_ROWS); i++) {
      const row = Array.isArray(old[i]) ? old[i] : []
      for (let j = 0; j < Math.min(row.length, GRID_COLS); j++) {
        if (typeof row[j] === 'string') ng[i][j] = row[j]
      }
    }
    d.grid = ng
  }
  if (!d.grid_box || typeof d.grid_box !== 'object') d.grid_box = { r0: 0, c0: 0, r1: GRID_ROWS - 1, c1: GRID_COLS - 1 }

  if (!['window', 'borderless', 'fullscreen'].includes(d.win_mode)) d.win_mode = 'fullscreen'
  let fs = parseInt(d.font_size, 10); if (isNaN(fs)) fs = 21
  d.font_size = Math.max(15, Math.min(30, fs))
  let op = parseInt(d.bg_opacity, 10); if (isNaN(op)) op = 100
  d.bg_opacity = Math.max(0, Math.min(100, op))
  if (!d.alarm || typeof d.alarm !== 'object') d.alarm = { enabled: false, time: '17:30' }
  if (d.alarm.enabled === undefined) d.alarm.enabled = false
  if (!d.alarm.time) d.alarm.time = '17:30'

  if (!Array.isArray(d.grid_layers)) d.grid_layers = []
  if (d.grid_layers.length) {
    const n = d.grid_layers.length
    let ai = parseInt(d.grid_layer_active, 10); if (isNaN(ai)) ai = 0
    if (ai < 0 || ai >= n) ai = 0
    d.grid_layer_active = ai
    const cur = d.grid_layers[ai]
    if (cur && typeof cur === 'object') {
      if (Array.isArray(cur.grid)) d.grid = cur.grid
      if (cur.box && typeof cur.box === 'object') d.grid_box = cur.box
    }
  }

  // cleanup 默认为空
  let c = d.cleanup
  if (!c || typeof c !== 'object') c = {}
  if (!Array.isArray(c.groups)) c.groups = []
  if (!c.groups.length) c.groups = JSON.parse(JSON.stringify(CLEANUP_SEED))
  if (!c.base_date) c.base_date = '2026-12-30'
  if (c.base_index === undefined) c.base_index = 0
  if (c.weekday === undefined) c.weekday = 3
  // 旧「5组×3列」转「3组×9任务」
  let needMig = false
  if (c.groups.length) {
    const tks = (c.groups[0] || {}).tasks || []
    if (tks.length && typeof tks[0] === 'object') {
      const ms = tks[0].members || []
      if (ms.length && Array.isArray(ms[0])) needMig = true
    }
  }
  if (needMig) {
    const allT = []
    for (const gg of c.groups) for (const tk of (gg.tasks || [])) allT.push(tk)
    let cols = 0
    for (const tk of allT) {
      const ms = tk.members || []
      if (Array.isArray(ms) && ms.length && Array.isArray(ms[0])) cols = Math.max(cols, ms.length)
    }
    if (cols > 0) {
      const ng = []
      for (let i = 0; i < cols; i++) {
        const tasks = []
        for (const tk of allT) {
          const ms = tk.members || []
          const take = (i < ms.length && Array.isArray(ms[i])) ? ms[i] : []
          tasks.push({ task: tk.task || '', members: take.slice() })
        }
        ng.push({ group: (i + 1) + '组', tasks })
      }
      c.groups = ng
    }
  }
  d.cleanup = c

  // web_port 旧值 8080 → 25565
  const wp = parseInt(d.web_port, 10)
  if (!isNaN(wp) && wp === 8080) d.web_port = 25565
  if (!d.web_port) d.web_port = 25565

  return d
}

// ---------- 读写 ----------
function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    const d = migrate(defaultData())
    saveData(d)
    return d
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8').replace(/^\uFEFF/, '')
    return migrate(JSON.parse(raw))
  } catch (e) {
    const d = migrate(defaultData())
    saveData(d)
    return d
  }
}
function saveData(d) {
  const tmp = DATA_FILE + '.tmp'
  try {
    fs.writeFileSync(tmp, JSON.stringify(d, null, 2), 'utf8')
    fs.renameSync(tmp, DATA_FILE)
  } catch (e) {
    try { if (fs.existsSync(tmp)) fs.unlinkSync(tmp) } catch (e2) { /* ignore */ }
  }
}
function loadMsgs() {
  if (!fs.existsSync(MSG_FILE)) return []
  try {
    return fs.readFileSync(MSG_FILE, 'utf8').split('\n').filter((x) => x.trim()).map((x) => x.replace(/\n$/, ''))
  } catch (e) { return [] }
}
function addMsg(t, web) {
  t = String(t).replace(/\n/g, ' ').trim()
  if (!t) return
  if (web) t = t + '（来自于网页端）'
  try { fs.appendFileSync(MSG_FILE, t + '\n', 'utf8') } catch (e) { /* ignore */ }
}
function saveMsgs(lines) {
  const tmp = MSG_FILE + '.tmp'
  try {
    fs.writeFileSync(tmp, lines.map((x) => String(x).replace(/\n$/, '')).join('\n') + '\n', 'utf8')
    fs.renameSync(tmp, MSG_FILE)
  } catch (e) { /* ignore */ }
}

// ---------- 密码 ----------
function hashPw(pw) {
  return crypto.createHash('sha256').update(ADMIN_SALT + String(pw), 'utf8').digest('hex')
}
const DEFAULT_PW = '1234'
const OLD_SALTS = ['DutyRoster2026', 'placeholder-salt']
function checkAdmin(pw) {
  const d = loadData()
  const h = String(d.admin_hash || '') || ADMIN_HASH
  if (!h) return String(pw) === DEFAULT_PW
  pw = String(pw)
  if (hashPw(pw) === h) return true
  for (const salt of OLD_SALTS) {
    if (crypto.createHash('sha256').update(salt + pw, 'utf8').digest('hex') === h) return true
  }
  return false
}
function checkWeb(pw) {
  const d = loadData()
  return pw === String(d.web_pw ?? WEB_PW_DEFAULT)
}

// ---------- 轮换 + 分工 ----------
function activeDaysBetween(d1, d2) {
  return daysBetween(d1, d2)
}
function countPenaltiesBetween(penalties, d1, d2) {
  let n = 0
  for (const k of Object.keys(penalties || {})) {
    const d = toDate(k)
    if (!d) continue
    if (d > d1 && d <= d2) n++
  }
  return n
}
function todayGroupIndex(rot, today, penalties) {
  const groups = (rot && rot.groups) || []
  if (!groups.length) return null
  today = today || todayDateObj()
  const base = toDate(rot.base_date || '') || today
  const bi = rot.base_index || 0
  let delta = activeDaysBetween(base, today)
  if (penalties) {
    try { delta -= countPenaltiesBetween(penalties, base, today) } catch (e) { /* ignore */ }
  }
  return ((bi + delta) % groups.length + groups.length) % groups.length
}
function penaltyFor(data, day) {
  day = day || todayDateObj()
  const p = (data.penalties || {})[fmtDate(day)]
  return p || null
}

// 扫/拖/倒 的分工规则（原 DEFAULT_RULE_CODE 的 JS 版）
function splitMembers(members) {
  const n = members.length
  if (n === 0) return { '扫': [], '拖': [], '倒': [] }
  if (n === 1) return { '扫': [], '拖': [], '倒': members.slice() }
  if (n === 2) return { '扫': [], '拖': [members[0]], '倒': [members[1]] }
  if (n === 3) return { '扫': [members[0]], '拖': [members[1]], '倒': [members[2]] }
  const dao = [members[n - 1]]
  let tuo, sao
  if (n === 4) { tuo = members.slice(1, 3); sao = [members[0]] }
  else if (n === 5) { tuo = members.slice(2, 4); sao = members.slice(0, 2) }
  else { tuo = members.slice(n - 3, n - 1); sao = members.slice(0, n - 3) }
  return { '扫': sao, '拖': tuo, '倒': dao }
}
function splitTasks(members) {
  return splitMembers(members ? members.slice() : [])
}

function splitSeed(day, idx) {
  const raw = fmtDate(day) + '|' + idx
  return parseInt(crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 12), 16)
}
function turnNo(rot, day) {
  day = day || todayDateObj()
  const base = toDate((rot && rot.base_date) || '') || day
  return Math.max(0, activeDaysBetween(base, day))
}
function taskOf(assign) {
  const t = splitTasks(assign)
  const m = {}
  for (const k of ['扫', '拖', '倒']) for (const p of (t[k] || [])) m[p] = k
  return m
}

// 简单的确定性洗牌（用种子代替随机）
function seededShuffle(arr, seed) {
  const out = arr.slice()
  let s = seed >>> 0
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp
  }
  return out
}

function shuffledMembers(members, day, idx, turn) {
  if (turn === undefined || turn === null) turn = 0
  const raw = String(idx) + '|' + String(turn)
  const seed = parseInt(crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 12), 16)
  return seededShuffle(members || [], seed)
}

const _pickMemo = {}
function pickAssign(members, day, idx, turn) {
  if (!members || members.length < 4 || !turn || turn <= 0) {
    return shuffledMembers(members, day, idx, turn)
  }
  // 上一轮的实际分配（递归+缓存）
  const key = idx + '|' + turn
  let pmap = _pickMemo[key]
  if (!pmap) {
    const prevArr = pickAssign(members, day, idx, turn - 1)
    pmap = taskOf(prevArr)
    _pickMemo[key] = pmap
  }
  let cand = shuffledMembers(members, day, idx, turn)
  let cmap = taskOf(cand)
  let changed = members.filter((p) => cmap[p] !== pmap[p]).length
  if (changed >= 3) return cand
  for (let attempt = 1; attempt < 200; attempt++) {
    const raw = fmtDate(day) + '|' + idx + '|' + attempt
    const seed = parseInt(crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 12), 16)
    cand = seededShuffle(members, seed)
    cmap = taskOf(cand)
    changed = members.filter((p) => cmap[p] !== pmap[p]).length
    if (changed >= 3) return cand
  }
  return cand
}

function todayTasks(rot, day, penalties) {
  day = day || todayDateObj()
  const idx = todayGroupIndex(rot, day, penalties)
  if (idx === null) return { idx: null, members: [], tasks: { '扫': [], '拖': [], '倒': [] } }
  const groups = (rot && rot.groups) || []
  const members = (groups[idx] || []).slice()
  const turn = Math.floor(turnNo(rot, day) / Math.max(1, groups.length))
  const t = splitTasks(pickAssign(members, day, idx, turn))
  return { idx, members, tasks: t }
}

function applySwap(data, t, day) {
  const ds = fmtDate(day || todayDateObj())
  const pairs = ((data.swap || {})[ds] || [])
  if (!pairs.length) return t
  const loc = {}
  for (const task of ['扫', '拖', '倒']) {
    ;(t[task] || []).forEach((p, i) => { loc[p] = [task, i] })
  }
  for (const pair of pairs) {
    const a = pair[0], b = pair[1]
    if (!loc[a] || !loc[b]) continue
    const [ta, ia] = loc[a]
    const [tb, ib] = loc[b]
    const tmpv = t[ta][ia]; t[ta][ia] = t[tb][ib]; t[tb][ib] = tmpv
    loc[a] = [tb, ib]; loc[b] = [ta, ia]
  }
  return t
}

function cleanOldSwap(data, keepDays) {
  keepDays = keepDays === undefined ? 3 : keepDays
  const sw = data.swap || {}
  if (!Object.keys(sw).length) return data
  const cut = fmtDate(addDays(todayDateObj(), -keepDays))
  for (const k of Object.keys(sw)) if (k < cut) delete sw[k]
  return data
}

// ---------- 大扫除 ----------
function weekdaysBetween(d1, d2, wd) {
  wd = wd === undefined ? 3 : wd
  if (d2 < d1) return -weekdaysBetween(d2, d1, wd)
  let n = 0
  let cur = new Date(d1.getTime())
  while (cur < d2) {
    cur = addDays(cur, 1)
    if (isoweekday(cur) === wd) n++
  }
  return n
}

function cleanupForDay(data, day) {
  day = day || todayDateObj()
  const c = (data && data.cleanup) || {}
  const groups = c.groups || []
  if (!groups.length) return null
  const base = toDate(c.base_date || '') || day
  const bi = c.base_index || 0
  const wd = parseInt(c.weekday, 10) || 3
  const delta = weekdaysBetween(base, day, wd)
  const idx = ((bi + delta) % groups.length + groups.length) % groups.length
  const g = groups[idx]
  if (!g || typeof g !== 'object') return null
  const tasks = []
  for (const tk of (g.tasks || [])) {
    if (!tk || typeof tk !== 'object') continue
    const ms = tk.members || []
    const take = (ms.length && Array.isArray(ms[0])) ? ms[0] : ms
    tasks.push({ task: tk.task || '', members: (take || []).slice() })
  }
  return { index: idx, group: g.group || '', tasks }
}

// ---------- 每日名言 ----------
function quoteForDay(data, day) {
  const qs = (data && data.quotes) || []
  if (!qs.length) return ''
  day = day || todayDateObj()
  const seed = parseInt(crypto.createHash('sha256').update(fmtDate(day), 'utf8').digest('hex').slice(0, 8), 16)
  return qs[seed % qs.length]
}

// ---------- 导出 ----------
module.exports = {
  DATA_FILE, MSG_FILE, BG_FILE, SET_BG_FILE, GRID_ROWS, GRID_COLS,
  ADMIN_SALT, ADMIN_HASH, WEB_PW_DEFAULT, CLEANUP_SEED,
  dataDir, ensureDir, blankGrid, seedRotation,
  defaultData, migrate, loadData, saveData,
  loadMsgs, addMsg, saveMsgs,
  hashPw, checkAdmin, checkWeb,
  debugToday, setDebugDate,
  parseDate, toDate, fmtDate, addDays, daysBetween, isoweekday, todayDateStr, todayDateObj,
  activeDaysBetween, countPenaltiesBetween, todayGroupIndex, penaltyFor,
  splitMembers, splitTasks, splitSeed, turnNo, taskOf, seededShuffle,
  shuffledMembers, pickAssign, todayTasks, applySwap, cleanOldSwap,
  weekdaysBetween, cleanupForDay, quoteForDay
}
