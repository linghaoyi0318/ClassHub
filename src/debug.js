// 调试工具
const TOKEN = (new URLSearchParams(location.search)).get('token') || ''
const BASE = 'http://127.0.0.1:8791'

async function api(path, body) {
  const opt = body === undefined ? {}
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  const r = await fetch(BASE + path, opt)
  const text = await r.text()
  try { return JSON.parse(text) } catch (e) { return { ok: false, error: text } }
}

function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}
function btn(t, fn, style) {
  const b = el('button', '', t)
  b.onclick = fn
  b.style.cssText = 'padding:4px 10px;background:#222;color:#e6e6e6;border:1px solid #555;border-radius:4px;cursor:pointer' + (style ? ';' + style : '')
  return b
}
function inp(value, w) {
  const i = el('input')
  i.value = value || ''
  i.style.cssText = 'background:#1a1a1a;color:#e6e6e6;border:1px solid #333;padding:4px;' + (w ? ('width:' + w + 'px') : '')
  return i
}
function row(...children) {
  const d = el('div')
  d.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:8px'
  children.forEach(c => d.appendChild(c))
  return d
}
function secTitle(t) {
  const d = el('div', '', t)
  d.style.cssText = 'margin-top:14px;margin-bottom:6px;font-size:14px;color:#888'
  return d
}

let cur = new Date()
let selDay = ''
let dataCache = null

function pad(n) { return String(n).padStart(2, '0') }
function fmt(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) }

function render() {
  const app = document.getElementById('app')
  app.innerHTML = ''

  // 顶部：状态（不展示配对码）
  const status = el('div', '', TOKEN ? '已配对' : '未配对（无 token）')
  status.style.cssText = 'margin-bottom:10px;font-size:13px;color:' + (TOKEN ? '#5c5' : '#c55')
  app.appendChild(status)

  // 日期控制
  const ctl = row()
  ctl.appendChild(btn('< 前一天', () => step(-1)))
  const inp_ = inp(selDay || fmt(new Date()), 120)
  ctl.appendChild(inp_)
  ctl.appendChild(btn('后一天 >', () => step(1)))
  ctl.appendChild(btn('设为今天', () => apply(fmt(new Date()))))
  ctl.appendChild(btn('恢复真实日期', () => apply('')))
  ctl.appendChild(btn('应用', () => apply(inp_.value)))
  ctl.appendChild(btn('刷新', () => loadAll()))
  app.appendChild(ctl)

  // 日历
  const cal = el('div')
  cal.style.cssText = 'display:grid;grid-template-columns:repeat(7,40px);gap:2px;margin-bottom:12px'
  const nav = el('div')
  nav.style.cssText = 'display:flex;gap:8px;margin-bottom:8px'
  nav.appendChild(el('span', '', cur.getFullYear() + ' 年 ' + (cur.getMonth() + 1) + ' 月'))
  nav.appendChild(btn('<<', () => { cur = new Date(cur.getFullYear(), cur.getMonth() - 1, 1); render() }))
  nav.appendChild(btn('>>', () => { cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1); render() }))
  app.appendChild(nav)
  ;['一','二','三','四','五','六','日'].forEach(w => cal.appendChild(el('div', '', w)))
  const first = new Date(cur.getFullYear(), cur.getMonth(), 1)
  const startW = (first.getDay() + 6) % 7
  for (let i = 0; i < startW; i++) cal.appendChild(el('div', '', ''))
  const days = new Date(cur.getFullYear(), cur.getMonth() + 1, 0).getDate()
  for (let d = 1; d <= days; d++) {
    const b = el('button', '', String(d))
    b.style.cssText = 'padding:2px;background:#1a1a1a;color:#e6e6e6;border:1px solid #333;cursor:pointer'
    if (fmt(new Date(cur.getFullYear(), cur.getMonth(), d)) === selDay) b.style.background = '#555'
    b.onclick = () => { selDay = fmt(new Date(cur.getFullYear(), cur.getMonth(), d)); apply(selDay) }
    cal.appendChild(b)
  }
  app.appendChild(cal)

  // 信息区
  const info = el('pre', '')
  info.id = 'info'
  info.style.cssText = 'white-space:pre-wrap;font-size:14px;line-height:1.6;background:#1a1a1a;padding:12px;border:1px solid #333;min-height:120px'
  app.appendChild(info)

  // 密码
  app.appendChild(secTitle('密码'))
  const pw = row()
  const pi = inp('', 120); pi.placeholder = '新密码'
  pw.appendChild(pi)
  pw.appendChild(btn('改密码', () => doSetPw(pi.value)))
  pw.appendChild(btn('清除密码（回 1234）', () => doClearPw()))
  app.appendChild(pw)

  // 人员调换
  app.appendChild(secTitle('人员调换（当天）'))
  const sw = row()
  const sA = inp('', 90); sA.placeholder = '人名 A'
  const sB = inp('', 90); sB.placeholder = '人名 B'
  const sD = inp(selDay || fmt(new Date()), 110)
  sw.appendChild(sA); sw.appendChild(sB); sw.appendChild(sD)
  sw.appendChild(btn('调换', () => doSwap(sA.value.trim(), sB.value.trim(), sD.value.trim())))
  sw.appendChild(btn('清除当天调换', () => doSwapClear(sD.value.trim())))
  app.appendChild(sw)

  // 罚扫
  app.appendChild(secTitle('罚扫'))
  const pn = row()
  const pD = inp(selDay || fmt(new Date()), 110)
  pn.appendChild(el('span', '', '日期')); pn.appendChild(pD)
  pn.appendChild(btn('清除罚扫', () => doPenaltyClear(pD.value.trim())))
  app.appendChild(pn)
  const pn2 = row()
  const pS = inp('', 150); pS.placeholder = '扫（人名，逗号分隔）'
  const pT = inp('', 150); pT.placeholder = '拖'
  const pDao = inp('', 150); pDao.placeholder = '倒'
  pn2.appendChild(pS); pn2.appendChild(pT); pn2.appendChild(pDao)
  pn2.appendChild(btn('设为罚扫', () => doPenaltySet(pD.value.trim(), pS.value, pT.value, pDao.value)))
  app.appendChild(pn2)

  // 大扫除
  app.appendChild(secTitle('大扫除'))
  const cl = row()
  const cW = row(); cW.appendChild(el('span', '', '每周'))
  const cWS = el('select')
  cWS.style.cssText = 'background:#1a1a1a;color:#e6e6e6;border:1px solid #333;padding:3px'
  ;[[1,'周一'],[2,'周二'],[3,'周三'],[4,'周四'],[5,'周五'],[6,'周六'],[7,'周日']].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; cWS.appendChild(o) })
  cW.appendChild(cWS)
  cl.appendChild(cW)
  cl.appendChild(el('span', '', '起始日期'))
  const cBD = inp('', 110)
  cl.appendChild(cBD)
  cl.appendChild(el('span', '', '起始组'))
  const cBI = el('select')
  cBI.style.cssText = cWS.style.cssText
  ;[[0,'1 组'],[1,'2 组'],[2,'3 组']].forEach(([v, l]) => { const o = el('option', '', l); o.value = v; cBI.appendChild(o) })
  cl.appendChild(cBI)
  cl.appendChild(btn('保存大扫除设置', () => doCleanupSave(cWS.value, cBD.value.trim(), cBI.value)))
  app.appendChild(cl)

  // 留言
  app.appendChild(secTitle('留言'))
  const mg = row()
  const mgT = inp('', 240); mgT.placeholder = '留言内容'
  mg.appendChild(mgT)
  mg.appendChild(btn('发一条', () => doMsgAdd(mgT.value.trim())))
  app.appendChild(mg)
  const mgL = row()
  const mgI = inp('', 60); mgI.placeholder = '序号'
  mgL.appendChild(mgI)
  mgL.appendChild(btn('删第 N 条', () => doMsgDel(parseInt(mgI.value, 10))))
  app.appendChild(mgL)

  // 数据
  app.appendChild(secTitle('数据'))
  const dt = row()
  dt.appendChild(btn('重置全部数据', () => doReset()))
  app.appendChild(dt)

  setTimeout(loadAll, 100)
}

function step(d) {
  const base = selDay ? new Date(selDay + 'T00:00:00') : new Date()
  base.setDate(base.getDate() + d)
  selDay = fmt(base)
  render()
  apply(selDay)
}

async function apply(v) {
  if (!TOKEN) return
  const r = await api('/api/debug/date?token=' + encodeURIComponent(TOKEN), { date: v || '' })
  if (r.ok) { selDay = v || ''; loadAll() }
}

async function loadAll() {
  const info = document.getElementById('info')
  if (!info) return
  try {
    const t = await api('/api/today')
    const d = await api('/api/data')
    dataCache = d
    let s = ''
    s += '后端日期：' + (t.date || '?') + '\n'
    if (t.debug_date) s += '（已模拟到 ' + t.debug_date + '）\n'
    if (t.group_no) s += '第 ' + t.group_no + ' 组\n'
    const tk = t.tasks || {}
    s += '扫：' + ((tk['扫'] || []).join('，') || '—') + '\n'
    s += '拖：' + ((tk['拖'] || []).join('，') || '—') + '\n'
    s += '倒：' + ((tk['倒'] || []).join('，') || '—') + '\n'
    if (t.cleanup_tasks && t.cleanup_tasks.length) {
      s += '\n—— 大扫除 ——\n'
      t.cleanup_tasks.forEach(x => { s += (x.task || '') + '：' + ((x.members || []).join('，') || '—') + '\n' })
    }
    if (t.tomorrow) {
      const tm = t.tomorrow
      s += '\n明天：' + (tm.date || '?') + '  第 ' + (tm.group_no || '-') + ' 组\n'
    }
    if (t.quote) s += '\n名言：「' + t.quote + '」\n'
    if (d && d.cleanup) {
      s += '\n大扫除：每周' + (['','一','二','三','四','五','六','日'][Number(d.cleanup.weekday)||3]||'') + '  起始 ' + (d.cleanup.base_date || '-') + '  组 ' + ((Number(d.cleanup.base_index)||0)+1) + '\n'
    }
    if (d && d.class_name) s += '班级：' + d.class_name + '\n'
    if (d && d.ui_theme) s += '主题：' + d.ui_theme + '  节日：' + (d.festival || '无') + '\n'
    if (d && d.web_port) s += '网页端口：' + d.web_port + '\n'
    info.textContent = s
  } catch (e) {
    info.textContent = '连不上后端：' + e
  }
}

async function doSetPw(v) {
  if (!TOKEN) return
  if (!v) { alert('新密码不能为空'); return }
  const r = await api('/api/debug/set_password?token=' + encodeURIComponent(TOKEN), { password: v })
  alert(r.ok ? ('密码已改为：' + v) : '失败')
}
async function doClearPw() {
  if (!TOKEN) return
  const r = await api('/api/debug/clear_password?token=' + encodeURIComponent(TOKEN), {})
  alert(r.ok ? '密码已清除，现在默认 1234' : '失败')
}
async function doSwap(a, b, date) {
  if (!a || !b) { alert('要填两个人'); return }
  const r = await api('/api/swap', { a, b, date })
  alert(r.ok ? ('已调换 ' + a + ' ↔ ' + b) : ('失败：' + (r.error || '')))
  loadAll()
}
async function doSwapClear(date) {
  const r = await api('/api/swap_clear', { date })
  alert(r.ok ? '已清除当天调换' : '失败')
  loadAll()
}
async function doPenaltySet(date, s, t, d) {
  const split = str => String(str || '').replace(/，/g, ',').split(',').map(x => x.trim()).filter(Boolean)
  const tasks = { '扫': split(s), '拖': split(t), '倒': split(d) }
  if (!date || !(tasks['扫'].length + tasks['拖'].length + tasks['倒'].length)) { alert('要填日期和人名'); return }
  const r = await api('/api/penalty_set', { date, tasks })
  alert(r.ok ? ('已设为罚扫：' + date) : ('失败：' + (r.error || '')))
  loadAll()
}
async function doPenaltyClear(date) {
  const r = await api('/api/penalty_clear', { date })
  alert(r.ok ? '已清除罚扫' : '失败')
  loadAll()
}
async function doCleanupSave(weekday, base_date, base_index) {
  const d = dataCache || (await api('/api/data'))
  const groups = (d.cleanup && d.cleanup.groups) || []
  const r = await api('/api/cleanup_set', {
    groups,
    base_date: base_date || (d.cleanup && d.cleanup.base_date) || '',
    base_index: Number(base_index) || 0,
    weekday: Number(weekday) || 3
  })
  alert(r.ok ? '大扫除设置已保存' : ('失败：' + (r.error || '')))
  loadAll()
}
async function doMsgAdd(text) {
  if (!text) { alert('内容为空'); return }
  const r = await api('/api/message', { text })
  alert(r.ok ? '已发送' : '失败')
  loadAll()
}
async function doMsgDel(i) {
  if (i === null || isNaN(i)) { alert('序号不对'); return }
  const r = await api('/api/message_delete', { index: i })
  alert(r.ok ? '已删除' : ('失败：' + (r.error || '')))
  loadAll()
}
async function doReset() {
  if (!confirm('确定要重置全部数据？')) return
  const r = await api('/api/reset', {})
  alert(r.ok ? '已重置' : '失败')
  loadAll()
}

render()
