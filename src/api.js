// 与后端通信
let BASE = ''

async function resolveBase() {
  if (BASE) return BASE
  if (typeof window !== 'undefined' && window.crdb && window.crdb.backendUrl) {
    try {
      const u = await window.crdb.backendUrl()
      if (u) BASE = u
    } catch (e) { /* 用空，走同源 */ }
  }
  return BASE
}

async function req(path, opts = {}) {
  const base = await resolveBase()
  const r = await fetch(base + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts
  })
  if (!r.ok) {
    let t = ''
    try { t = await r.text() } catch (e) { t = '' }
    throw new Error(`HTTP ${r.status} ${t}`)
  }
  return await r.json()
}

function post(path, body) {
  return req(path, { method: 'POST', body: JSON.stringify(body || {}) })
}

export const api = {
  ping: () => req('/api/ping'),
  getData: () => req('/api/data'),
  getToday: () => req('/api/today'),
  getMessages: () => req('/api/messages'),
  preview: (date) => req('/api/preview?date=' + encodeURIComponent(date || '')),
  getBackground: () => req('/api/background?t=' + Date.now()),
  getSettingsBg: () => req('/api/settings_background?t=' + Date.now()),
  getRuleDefault: () => req('/api/rule_default'),

  checkUpdate: () => req('/api/check_update'),
  login: (password) => post('/api/login', { password }),
  setPassword: (password) => post('/api/set_password', { password }),
  setOnboarded: () => post('/api/onboarded'),
  save: (data) => post('/api/save', { data }),
  ruleCheck: (code) => post('/api/rule_check', { code }),
  swap: (a, b, date) => post('/api/swap', { a, b, date }),
  swapClear: (date) => post('/api/swap_clear', { date }),
  penaltySet: (date, tasks) => post('/api/penalty_set', { date, tasks }),
  penaltyClear: (date) => post('/api/penalty_clear', { date }),
  cleanupSet: (groups, baseDate, baseIndex, weekday) => post('/api/cleanup_set', { groups, base_date: baseDate, base_index: baseIndex, weekday }),
  debugPair: () => post('/api/debug/pair'),
  debugUnpair: () => post('/api/debug/unpair'),
  debugState: (token) => req('/api/debug/state?token=' + encodeURIComponent(token)),
  debugSetDate: (token, date) => post('/api/debug/date?token=' + encodeURIComponent(token), { date }),
  sendMessage: (text, web) => post('/api/message', { text, web }),
  deleteMessage: (index) => post('/api/message_delete', { index }),
  setBackground: (path, scope) => post('/api/background', { path, scope }),
  clearBackground: (scope) => post('/api/background_clear', { scope }),
  importRoster: (text) => post('/api/import_roster', { text }),
  exportData: (kind) => post('/api/export', { kind }),
  template: (kind) => post('/api/template', { kind }),
  importFile: (text, kind) => post('/api/import_file', { text, kind }),
  reset: () => post('/api/reset')
}

export function isElectron() {
  return typeof window !== 'undefined' && !!window.crdb
}

export async function pickImage() {
  if (window.crdb && window.crdb.pickImage) {
    return await window.crdb.pickImage()
  }
  return null
}

export async function pickAndSaveImage() {
  let raw = null
  if (window.crdb && window.crdb.pickImage) {
    const p = await window.crdb.pickImage()
    if (!p) return null
    raw = await fetch('file://' + p.replace(/\\/g, '/')).then(r => r.blob())
      .then(b => new Promise(res => {
        const fr = new FileReader()
        fr.onload = () => res(fr.result)
        fr.readAsDataURL(b)
      })).catch(() => null)
    if (!raw) raw = null
  }
  if (!raw) {
    raw = await new Promise(resolve => {
      const el = document.createElement('input')
      el.type = 'file'
      el.accept = 'image/*'
      el.onchange = () => {
        const f = el.files && el.files[0]
        if (!f) return resolve(null)
        const rd = new FileReader()
        rd.onload = () => resolve(rd.result)
        rd.readAsDataURL(f)
      }
      el.click()
    })
  }
  if (!raw) return null
  return await toPng(raw)
}

// 统一转成 PNG，不管原图是什么格式
function toPng(dataUrl) {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => {
      try {
        const cv = document.createElement('canvas')
        cv.width = img.naturalWidth
        cv.height = img.naturalHeight
        cv.getContext('2d').drawImage(img, 0, 0)
        resolve(cv.toDataURL('image/png'))
      } catch (e) {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

export async function setWindowMode(mode, size) {
  if (window.crdb && window.crdb.setWindowMode) {
    return await window.crdb.setWindowMode(mode, size)
  }
  return null
}

export async function setAutoStart(enable, withUi) {
  if (window.crdb && window.crdb.setAutoStart) {
    return await window.crdb.setAutoStart(enable, withUi)
  }
  return null
}