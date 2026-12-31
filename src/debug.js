// 调试工具（原 crdb_debug.py 的 JS 版）
const TOKEN = (new URLSearchParams(location.search)).get('token') || ''

async function api(path, body) {
  const opt = body === undefined ? {}
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  const r = await fetch(path, opt)
  return await r.json()
}

function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

let cur = new Date()
let selDay = ''

function pad(n) { return String(n).padStart(2, '0') }
function fmt(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) }

function render() {
  const app = document.getElementById('app')
  app.innerHTML = ''

  // 顶部
  const top = el('div')
  top.style.cssText = 'display:flex;gap:8px;align-items:center;margin-bottom:12px'
  top.appendChild(el('span', '', '配对码:'))
  const tok = el('input')
  tok.value = TOKEN
  tok.style.cssText = 'background:#1a1a1a;color:#e6e6e6;border:1px solid #333;padding:4px;width:100px'
  tok.disabled = true
  top.appendChild(tok)
  top.appendChild(el('span', '', TOKEN ? '已配对' : '未配对（无 token）'))
  app.appendChild(top)

  // 日期控制
  const ctl = el('div')
  ctl.style.cssText = 'display:flex;gap:6px;margin-bottom:12px'
  const btn = (t, fn) => { const b = el('button', '', t); b.onclick = fn; b.style.cssText = 'padding:4px 10px;background:#222;color:#e6e6e6;border:1px solid #555;border-radius:4px;cursor:pointer'; ctl.appendChild(b); return b }
  btn('< 前一天', () => step(-1))
  const inp = el('input')
  inp.value = selDay || fmt(new Date())
  inp.style.cssText = 'background:#1a1a1a;color:#e6e6e6;border:1px solid #333;padding:4px;width:120px'
  ctl.appendChild(inp)
  btn('后一天 >', () => step(1))
  btn('设为今天', () => { selDay = fmt(new Date()); apply(inp.value) })
  btn('恢复真实日期', () => apply(''))
  btn('应用', () => apply(inp.value))
  btn('刷新', () => loadState())
  app.appendChild(ctl)

  // 日历
  const cal = el('div')
  cal.style.cssText = 'display:grid;grid-template-columns:repeat(7,40px);gap:2px;margin-bottom:12px'
  const nav = el('div')
  nav.style.cssText = 'display:flex;gap:8px;margin-bottom:8px'
  nav.appendChild(el('span', '', cur.getFullYear() + ' 年 ' + (cur.getMonth() + 1) + ' 月'))
  const mb = (t, d) => { const b = el('button', '', t); b.onclick = () => { cur = new Date(cur.getFullYear(), cur.getMonth() + d, 1); render() }; b.style.cssText = 'padding:2px 8px;background:#222;color:#e6e6e6;border:1px solid #555;border-radius:4px;cursor:pointer'; nav.appendChild(b) }
  mb('<<', -1); mb('>>', 1)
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
  info.style.cssText = 'white-space:pre-wrap;font-size:15px;line-height:1.6;background:#1a1a1a;padding:12px;border:1px solid #333;min-height:200px'
  app.appendChild(info)

  // 密码
  const pw = el('div')
  pw.style.cssText = 'margin-top:12px;display:flex;gap:6px'
  const pi = el('input')
  pi.placeholder = '新密码'
  pi.style.cssText = 'background:#1a1a1a;color:#e6e6e6;border:1px solid #333;padding:4px;width:140px'
  pw.appendChild(pi)
  const b1 = el('button', '', '改密码'); b1.onclick = () => doSetPw(pi.value); b1.style.cssText = 'padding:4px 10px;background:#222;color:#e6e6e6;border:1px solid #555;border-radius:4px;cursor:pointer'
  const b2 = el('button', '', '清除密码（回到 1234）'); b2.onclick = () => doClearPw(); b2.style.cssText = b1.style.cssText
  pw.appendChild(b1); pw.appendChild(b2)
  app.appendChild(pw)

  setTimeout(loadState, 100)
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
  if (r.ok) { selDay = v || ''; loadState() }
}

async function loadState() {
  const info = document.getElementById('info')
  if (!info) return
  try {
    const t = await api('/api/today')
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

render()
