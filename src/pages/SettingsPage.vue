<script setup>
import { computed, inject, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, pickAndSaveImage, setWindowMode, setAutoStart } from '../api'
import { upd, runUpdate, wireUpdateEvents } from '../updateStore'
import GridEditor from '../components/GridEditor.vue'
import SwapDialog from '../components/SwapDialog.vue'
import DebugDialog from '../components/DebugDialog.vue'

const { data, today, isAdmin, loadAll, refreshToday, loadBg, guideTab, guideTabOn, updateInfo, modal } = inject('crdb')
const emit = defineEmits(['saved'])

const pw = ref('')
const busy = ref(false)
const tab = ref('basic')
const swapVisible = ref(false)
const debugVisible = ref(false)
const debugToken = ref('')
const debugPairBusy = ref(false)
async function doPair() {
  debugPairBusy.value = true
  try {
    const r = await api.debugPair()
    if (r && r.ok) {
      debugToken.value = r.token
      debugVisible.value = true
    } else {
      ElMessage.error('配对失败')
    }
  } catch (e) {
    ElMessage.error('配对失败: ' + (e && e.message || e))
  } finally {
    debugPairBusy.value = false
  }
}
const bgPreview = ref('')
const setBgPreview = ref('')

const penDate = ref('')
const penPick = reactive({ '扫': [], '拖': [], '倒': [] })
const penHasAnyone = computed(() =>
  penPick['扫'].length + penPick['拖'].length + penPick['倒'].length > 0)

const allNames = computed(() => {
  const out = []
  const seen = new Set()
  const g = form.groups || ''
  for (const line of String(g).split('\n')) {
    const s = line.trim()
    if (!s) continue
    const body = s.includes('|') ? s.slice(s.indexOf('|') + 1) : s
    const arr = body.replace(/，/g, ',').split(',').map(x => x.trim()).filter(Boolean)
    for (const nm of arr) {
      if (!seen.has(nm)) {
        seen.add(nm)
        out.push(nm)
      }
    }
  }
  return out
})

const rosterGroups = computed(() => {
  const out = []
  const g = form.groups || ''
  for (const line of String(g).split('\n')) {
    const s = line.trim()
    if (!s) continue
    const body = s.includes('|') ? s.slice(s.indexOf('|') + 1) : s
    const arr = body.replace(/，/g, ',').split(',').map(x => x.trim()).filter(Boolean)
    if (arr.length) out.push(arr)
  }
  return out
})

function penTaskOf(nm) {
  for (const t of ['扫', '拖', '倒']) {
    if (penPick[t].includes(nm)) return t
  }
  return ''
}

function penTagClass(nm) {
  const t = penTaskOf(nm)
  return {
    'text-[13px]': true,
    'pen-tag-s': t === '扫',
    'pen-tag-t': t === '拖',
    'pen-tag-d': t === '倒'
  }
}

function penTagClick(nm) {
  const cur = penTaskOf(nm)
  for (const t of ['扫', '拖', '倒']) {
    const i = penPick[t].indexOf(nm)
    if (i >= 0) penPick[t].splice(i, 1)
  }
  const order = ['', '扫', '拖', '倒']
  const next = order[(order.indexOf(cur) + 1) % order.length]
  if (next) penPick[next].push(nm)
}

function penPickClear() {
  for (const t of ['扫', '拖', '倒']) penPick[t] = []
}

const cleanGroups = ref([])
const cleanBaseDate = ref('')
const cleanBaseIndex = ref(0)
const cleanWeekday = ref(3)

const gridLayers = ref([{ name: '图层1', grid: [], box: null }])
const gridActive = ref(0)

function gridBlank() {
  return Array.from({ length: 12 }, () => Array.from({ length: 20 }, () => ''))
}

function gridFromData() {
  const d = data.value || {}
  let arr = (d.grid_layers || []).map(x => ({
    name: x.name || '',
    grid: JSON.parse(JSON.stringify(x.grid || gridBlank())),
    box: x.box ? { ...x.box } : { r0: 0, c0: 0, r1: 11, c1: 19 }
  }))
  if (!arr.length) {
    arr = [{ name: '图层1', grid: JSON.parse(JSON.stringify(d.grid || gridBlank())),
             box: { ...(d.grid_box || { r0: 0, c0: 0, r1: 11, c1: 19 }) } }]
  }
  gridLayers.value = arr
  gridActive.value = Math.min(Number(d.grid_layer_active || 0) || 0, arr.length - 1)
}

function switchGridLayer(i) {
  gridActive.value = i
  const ly = gridLayers.value[i]
  if (!ly) return
  form.grid = JSON.parse(JSON.stringify(ly.grid || gridBlank()))
  form.box = { ...(ly.box || { r0: 0, c0: 0, r1: 11, c1: 19 }) }
}

function syncActiveLayer() {
  const ly = gridLayers.value[gridActive.value]
  if (!ly) return
  ly.grid = JSON.parse(JSON.stringify(form.grid || []))
  ly.box = { ...(form.box || { r0: 0, c0: 0, r1: 11, c1: 19 }) }
}

function addGridLayer() {
  syncActiveLayer()
  gridLayers.value.push({
    name: '图层' + (gridLayers.value.length + 1),
    grid: gridBlank(),
    box: { r0: 0, c0: 0, r1: 11, c1: 19 }
  })
  switchGridLayer(gridLayers.value.length - 1)
}

function delGridLayer() {
  if (gridLayers.value.length <= 1) return
  gridLayers.value.splice(gridActive.value, 1)
  switchGridLayer(Math.min(gridActive.value, gridLayers.value.length - 1))
}
const gridClip = ref(null)
function copyGridLayer() {
  syncActiveLayer()
  const ly = gridLayers.value[gridActive.value]
  if (!ly) return
  gridClip.value = JSON.parse(JSON.stringify({ grid: ly.grid || [], box: ly.box || null }))
  ElMessage.success('已复制图层')
}
function pasteGridLayer() {
  if (!gridClip.value) {
    ElMessage.warning('没有可粘贴的图层')
    return
  }
  syncActiveLayer()
  const ly = gridLayers.value[gridActive.value]
  if (!ly) return
  ly.grid = JSON.parse(JSON.stringify(gridClip.value.grid || []))
  ly.box = gridClip.value.box ? { ...gridClip.value.box } : null
  form.grid = JSON.parse(JSON.stringify(ly.grid))
  form.box = ly.box ? { ...ly.box } : { r0: 0, c0: 0, r1: 11, c1: 19 }
  ElMessage.success('已粘贴到当前图层')
}

function cleanAddGroup() {
  cleanGroups.value.push({ group: '', tasks: [] })
}
function cleanRemoveGroup(i) {
  cleanGroups.value.splice(i, 1)
}
function cleanAddTask(gi) {
  cleanGroups.value[gi].tasks.push({ task: '', text: '' })
}
function cleanRemoveTask(gi, ti) {
  cleanGroups.value[gi].tasks.splice(ti, 1)
}
function cleanFromData() {
  const c = data.value?.cleanup || {}
  const arr = (c.groups || []).map(g => ({
    group: g.group || '',
    tasks: (g.tasks || []).map(tk => {
      const m = tk.members || []
      const flat = (m.length && Array.isArray(m[0])) ? m[0] : m
      return { task: tk.task || '', text: (flat || []).join(',') }
    })
  }))
  cleanGroups.value = arr
  cleanBaseDate.value = c.base_date || ''
  cleanBaseIndex.value = Number(c.base_index || 0) || 0
  cleanWeekday.value = Number(c.weekday || 3) || 3
}
async function saveCleanup() {
  const groups = cleanGroups.value.map(g => ({
    group: (g.group || '').trim(),
    tasks: (g.tasks || []).map(tk => ({
      task: (tk.task || '').trim(),
      members: String(tk.text || '').replace(/，/g, ',').split(',').map(x => x.trim()).filter(Boolean)
    })).filter(tk => tk.task || tk.members.length)
  })).filter(g => g.group || g.tasks.length)
  const r = await api.cleanupSet(groups, cleanBaseDate.value, cleanBaseIndex.value, cleanWeekday.value)
  if (r.ok) {
    ElMessage.success('已保存大扫除')
    await loadAll()
    await refreshToday()
  } else {
    ElMessage.error(r.error || '保存失败')
  }
}

const penList = computed(() => {
  const p = data.value?.penalties || {}
  const out = []
  for (const k of Object.keys(p).sort()) {
    const it = p[k] || {}
    const t = it.tasks || {}
    const parts = []
    for (const kk of ['扫', '拖', '倒']) {
      const arr = t[kk] || []
      if (arr.length) parts.push(kk + '：' + arr.join('，'))
    }
    out.push({ date: k, summary: parts.join('　') })
  }
  return out
})

function penLoadExisting() {
  if (!penDate.value) return
  const p = (data.value?.penalties || {})[penDate.value]
  penPickClear()
  if (p && p.tasks) {
    for (const t of ['扫', '拖', '倒']) {
      penPick[t] = Array.isArray(p.tasks[t]) ? [...p.tasks[t]] : []
    }
  }
}

async function savePenalty() {
  if (!penDate.value) return
  const tasks = { '扫': [...penPick['扫']], '拖': [...penPick['拖']], '倒': [...penPick['倒']] }
  const r = await api.penaltySet(penDate.value, tasks)
  if (r.ok) {
    ElMessage.success('已保存 ' + penDate.value)
    await loadAll()
    await refreshToday()
  } else {
    ElMessage.error(r.error || '保存失败')
  }
}

async function delPenalty(date) {
  const r = await api.penaltyClear(date)
  if (r.ok) {
    ElMessage.success('已删除 ' + date)
    await loadAll()
    await refreshToday()
  } else {
    ElMessage.error(r.error || '删除失败')
  }
}

watch(penDate, () => { penLoadExisting() })

const form = reactive({
  class_name: '',
  check_time: '',
  slots: '',
  ui: {},
  rule_code: '',
  base_date: '',
  base_index: 1,
  groups: '',
  faq: '',
  rules: '',
  grid: [],
  box: { r0: 0, c0: 0, r1: 11, c1: 19 },
  win_mode: 'fullscreen',
  win_size: '1280x800',
  auto_app: false,
  auto_ui: true,
  tray_hide: true,
  embed_aic: true,
  font_size: 21,
  bg_opacity: 100,
  alarms: [],
  theme: 'dark',
  festival: '',
  web_pw: '1234',
  web_port: 8080
})

const UI_FIELDS = [
  ['nav_labor', '劳动'],
  ['nav_qa', 'Q&A'],
  ['nav_board', '留言板'],
  ['nav_rules', '规定'],
  ['nav_settings', '设置'],
  ['page_labor_title', '劳动标题'],
  ['page_qa_title', '问答标题'],
  ['page_board_title', '留言标题'],
  ['page_rules_title', '规定标题'],
  ['page_settings_title', '设置标题'],
  ['page_about_title', '关于标题'],
  ['about_tagline', '关于副标题'],
  ['label_time', '时间标签'],
  ['label_check', '检查标签']
]

const WIN_PRESETS = {
  fullscreen: ['1280x800', '1366x768', '1920x1080', '1600x900', '2560x1440'],
  borderless: ['1280x800', '1366x768', '1920x1080', '1600x900', '2560x1440'],
  window: ['1280x800', '1024x768', '1366x768', '1600x900', '1920x1080']
}
const winPresets = computed(() => WIN_PRESETS[form.win_mode] || WIN_PRESETS.window)
const winPreset = ref('')
function pickWinPreset(v) { if (v) form.win_size = v }
function fill() {
  const d = data.value || {}
  form.class_name = d.class_name || ''
  form.check_time = d.check_time || ''
  form.slots = (d.time_slots || []).map(s => `${s.name} ${s.range}`).join('\n')
  form.ui = { ...(d.ui_text || {}) }
  form.rule_code = d.rule_code || ''
  const r = d.rotation || {}
  form.base_date = r.base_date || ''
  form.base_index = (r.base_index ?? 0) + 1
  form.groups = (r.groups || []).map((g, i) => `第${i + 1}组|${g.join(',')}`).join('\n')
  form.faq = (d.faq || []).map(x => `${x.q}|${x.a}`).join('\n')
  form.rules = (d.rules || []).map(x => `${x.q}|${x.a}`).join('\n')
  form.grid = JSON.parse(JSON.stringify(d.grid || []))
  form.box = { ...(d.grid_box || { r0: 0, c0: 0, r1: 11, c1: 19 }) }
  gridFromData()
  form.win_mode = d.win_mode || 'fullscreen'
  form.win_size = d.win_size || '1280x800'
  form.auto_app = !!d.autostart_app
  form.auto_ui = d.autostart_ui !== false
  form.tray_hide = d.tray_hide !== false
  form.embed_aic = d.embed_aic !== false
  form.font_size = Number(d.font_size ?? 21) || 21
  form.bg_opacity = Number(d.bg_opacity ?? 100)
  form.alarms = (d.alarms || []).map(a => ({ time: a.time || '17:30', enabled: !!a.enabled }))
  form.theme = d.ui_theme || 'dark'
  form.festival = d.festival || ''
  form.web_pw = String(d.web_pw ?? '1234')
  form.web_port = Number(d.web_port ?? 8080)
  cleanFromData()
}

const upBusy = ref(false)
const frpBusy = ref(false)
const frpInfo = ref(null)
async function refreshFrp() {
  frpBusy.value = true
  try {
    if (window.crdb && window.crdb.frpInfo) {
      frpInfo.value = await window.crdb.frpInfo()
    }
  } catch (e) { /* ignore */ } finally {
    frpBusy.value = false
  }
}
const embedBusy = ref(false)
const embedInfo = ref([])
const dlBusy = ref(false)
const dlInfo = ref({ phase: '', percent: 0, msg: '' })
async function refreshEmbed() {
  embedBusy.value = true
  try {
    if (window.crdb && window.crdb.embedInfo) {
      embedInfo.value = await window.crdb.embedInfo()
    }
  } catch (e) { /* ignore */ } finally {
    embedBusy.value = false
  }
}
async function downloadAic() {
  if (dlBusy.value) return
  dlBusy.value = true
  dlInfo.value = { phase: 'resolve', percent: 0, msg: '正在打开官方下载页…' }
  try {
    const r = await window.crdb.embedDownload()
    if (r && r.ok) ElMessage.success(r.msg || '下载完成')
    else ElMessage.warning((r && r.msg) || '下载失败')
  } catch (e) {
    ElMessage.error('下载失败：' + ((e && e.message) || e))
  } finally {
    dlBusy.value = false
    await refreshEmbed()
  }
}
async function pickZip() {
  try {
    if (!(window.crdb && window.crdb.embedPickZip)) return
    const r = await window.crdb.embedPickZip()
    if (!r) return
    if (r.ok) ElMessage.success(r.msg || '已解压')
    else ElMessage.error(r.msg || '解压失败')
  } catch (e) {
    ElMessage.error('解压失败：' + ((e && e.message) || e))
  } finally {
    await refreshEmbed()
  }
}
async function openOfficial() {
  try {
    if (window.crdb && window.crdb.embedOpenOfficial) await window.crdb.embedOpenOfficial()
  } catch (e) { /* ignore */ }
}
const webLocalUrl = computed(() => 'http://127.0.0.1:' + (Number(form.web_port) || 25565))
const webFrpUrl = computed(() => {
  const f = frpInfo.value
  if (!f || !f.ok || !f.addr || !f.port) return ''
  return 'http://' + f.addr + ':' + f.port
})
function openWebUrl(u) {
  if (!u) return
  try { window.open(u, '_blank') } catch (e) { /* ignore */ }
}
async function copyWebUrl(u) {
  if (!u) return
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(u)
      ElMessage.success('已复制')
      return
    }
  } catch (e) { /* 走 fallback */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = u
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    if (ok) ElMessage.success('已复制')
    else ElMessage.warning('复制失败')
  } catch (e) {
    ElMessage.warning('复制失败')
  }
}
const upInfo = ref(null)
async function doCheckUpdate() {
  upBusy.value = true
  upInfo.value = null
  try {
    const info = await api.checkUpdate()
    if (info && info.ok && info.has_update) {
      updateInfo.value = info
      modal.value = 'update'
      return
    }
    upInfo.value = info || { ok: false, error: '空结果' }
  } catch (e) {
    upInfo.value = { ok: false, error: String(e && e.message || e) }
  } finally {
    upBusy.value = false
  }
}
function openUpdate(u) {
  try { window.open(u, '_blank') } catch (e) { /* 忽略 */ }
}
async function startHotUpdate() {
  const info = upInfo.value
  if (!info || !info.has_update) return
  const list = (info.downloads || []).filter(x => x && x.url)
  if (!list.length) { upd.value.stage = 'error'; upd.value.err = '没有下载地址'; return }
  try {
    const msg = `发现新版本 ${info.latest}（当前 ${info.current}），是否现在下载并更新？` +
      (info.notes ? `\n\n更新内容：\n${info.notes}` : '')
    await ElMessageBox.confirm(msg, '检查更新',
      { confirmButtonText: '下载并更新', cancelButtonText: '以后再说', type: 'info' }
    )
  } catch (e) { return }
  if (!window.crdb || !window.crdb.updateDownload) {
    upd.value.stage = 'error'; upd.value.err = '当前不是桌面版，无法自动更新'
    return
  }
  await runUpdate(list)
}

async function login() {
  if (!pw.value) return
  busy.value = true
  try {
    const r = await api.login(pw.value)
    if (r.ok) {
      isAdmin.value = true
      fill()
    } else {
      ElMessage.error('密码错误')
      pw.value = ''
    }
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    busy.value = false
  }
}

function logout() {
  isAdmin.value = false
  pw.value = ''
}

watch(guideTab, v => { if (v) tab.value = v })
watch(guideTabOn, v => { if (v) tab.value = 'basic' })

watch(data, () => { if (isAdmin.value) fill() })
watch(isAdmin, v => { if (v) fill() })
watch(() => form.theme, v => {
  const el = document.documentElement
  v === 'dark' ? el.classList.add('dark') : el.classList.remove('dark')
})
watch(() => form.festival, v => {
  if (data.value) data.value.festival = v || ''
})
watch(() => form.font_size, v => {
  document.documentElement.style.setProperty('--crdb-font-size', (Number(v) || 21) + 'px')
})
watch(() => form.bg_opacity, v => {
  const layer = document.querySelector('.crdb-bg-layer')
  if (layer) layer.style.opacity = String((Number(v) || 0) / 100)
})

onMounted(() => {
  if (isAdmin.value) fill()
  readBg()
  wireUpdateEvents()
  refreshEmbed()
  if (window.crdb && window.crdb.onEmbedProgress) {
    window.crdb.onEmbedProgress((evt) => { dlInfo.value = evt || {} })
  }
})

function pairs(t) {
  const out = []
  for (const line of String(t || '').split('\n')) {
    const s = line.trim()
    if (!s || !s.includes('|')) continue
    const i = s.indexOf('|')
    out.push({ q: s.slice(0, i).trim(), a: s.slice(i + 1).trim() })
  }
  return out
}

function groups(t) {
  const out = []
  for (const line of String(t || '').split('\n')) {
    const s = line.trim()
    if (!s) continue
    const body = s.includes('|') ? s.slice(s.indexOf('|') + 1) : s
    const m = body.replace(/，/g, ',').split(',').map(x => x.trim()).filter(Boolean)
    if (m.length) out.push(m)
  }
  return out
}

function slots(t) {
  const out = []
  for (const line of String(t || '').split('\n')) {
    const s = line.trim()
    if (!s) continue
    const i = s.search(/\s/)
    out.push(i < 0 ? { name: s, range: '' }
      : { name: s.slice(0, i), range: s.slice(i).trim() })
  }
  return out
}

async function save() {
  const g = groups(form.groups)
  if (!g.length) {
    ElMessage.error('轮换组不能为空')
    return
  }
  let bi = Number(form.base_index) - 1
  if (!Number.isFinite(bi) || bi < 0) bi = 0
  bi = bi % g.length

  syncActiveLayer()

  const merged = {
    ...data.value,
    class_name: form.class_name,
    check_time: form.check_time,
    time_slots: slots(form.slots),
    ui_text: { ...form.ui },
    rule_code: form.rule_code,
    rotation: {
      groups: g,
      base_date: form.base_date || new Date().toISOString().slice(0, 10),
      base_index: bi
    },
    faq: pairs(form.faq),
    rules: pairs(form.rules),
    grid: form.grid,
    grid_box: form.box,
    grid_layers: gridLayers.value.map(x => ({ name: x.name || '', grid: x.grid, box: x.box })),
    grid_layer_active: gridActive.value,
    win_mode: form.win_mode,
    win_size: form.win_size,
    autostart_app: form.auto_app,
    autostart_ui: form.auto_ui,
    tray_hide: form.tray_hide,
    embed_aic: form.embed_aic,
    font_size: Number(form.font_size) || 21,
    bg_opacity: Number(form.bg_opacity),
    alarms: form.alarms.map(a => ({ enabled: !!a.enabled, time: a.time || '17:30' })),
    ui_theme: form.theme,
    festival: form.festival || '',
    web_pw: form.web_pw || '1234',
    web_port: Number(form.web_port) || 8080
  }

  busy.value = true
  try {
    const r = await api.save(merged)
    if (!r.ok) {
      ElMessage.error(r.error || '保存失败')
      return
    }
    data.value = merged
    await refreshToday()
    await setWindowMode(form.win_mode, form.win_size)
    await setAutoStart(form.auto_app, form.auto_ui)
    if (window.crdb && window.crdb.embedReload) {
      try { embedInfo.value = await window.crdb.embedReload() } catch (e) { /* ignore */ }
    }
    ElMessage.success('已保存')
    emit('saved')
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    busy.value = false
  }
}

async function importRoster() {
  const { ElMessageBox } = await import('element-plus')
  try {
    const { value } = await ElMessageBox.prompt('一组一行', '导入名单', {
      inputType: 'textarea', confirmButtonText: '导入', cancelButtonText: '取消'
    })
    if (!value) return
    const r = await api.importRoster(value)
    if (r.ok) {
      form.groups = r.groups.map((g, i) => `第${i + 1}组|${g.join(',')}`).join('\n')
      ElMessage.success('已导入')
    } else {
      ElMessage.error(r.error || '失败')
    }
  } catch (e) { /* 取消 */ }
}

async function saveText(name, text) {
  if (window.crdb && window.crdb.saveText) {
    const p = await window.crdb.saveText(name, text)
    return p
  }
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return name
}

async function doExport(kind) {
  try {
    const r = await api.exportData(kind)
    if (!r.ok) {
      ElMessage.error(r.error || '导出失败')
      return
    }
    const name = kind === 'roster' ? '名单.json'
      : kind === 'settings' ? '设置.json' : '全部.json'
    const p = await saveText(name, r.data)
    if (p) ElMessage.success('已导出：' + p)
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function doTemplate(kind) {
  try {
    const r = await api.template(kind)
    if (!r.ok) {
      ElMessage.error(r.error || '失败')
      return
    }
    const name = kind === 'roster' ? '名单范本.json' : '设置范本.json'
    const p = await saveText(name, r.data)
    if (p) ElMessage.success('已生成：' + p)
  } catch (e) {
    ElMessage.error(e.message)
  }
}

let fileInput = null
async function pickFile(kind) {
  if (window.crdb && window.crdb.pickText) {
    const text = await window.crdb.pickText()
    if (text === null || text === undefined) return
    await applyImport(String(text), kind)
    return
  }
  if (!fileInput) {
    fileInput = document.createElement('input')
    fileInput.type = 'file'
    fileInput.accept = '.json,.txt,application/json,text/plain'
    fileInput.style.display = 'none'
    document.body.appendChild(fileInput)
  }
  fileInput.value = ''
  fileInput.onchange = () => {
    const f = fileInput.files && fileInput.files[0]
    if (!f) return
    const rd = new FileReader()
    rd.onload = async () => {
      await applyImport(String(rd.result || ''), kind)
    }
    rd.readAsText(f, 'utf-8')
  }
  fileInput.click()
}

async function applyImport(text, kind) {
  try {
    const r = await api.importFile(text, kind)
    if (!r.ok) {
      ElMessage.error(r.error || '导入失败')
      return
    }
    await loadAll()
    await refreshToday()
    if (isAdmin.value) fill()
    const did = (r.did || []).map(x => x === 'roster' ? '名单' : '设置').join(' + ')
    ElMessage.success('已导入：' + (did || '完成'))
  } catch (e) {
    ElMessage.error(e.message)
  }
}

async function chooseBg() {
  // 选图后先在浏览器里转成 PNG，后端直接接收内容，省掉 Pillow
  const b64 = await pickAndSaveImage()
  if (!b64) return
  const r = await api.setBackground(b64)
  if (r.ok) {
    bgPreview.value = b64
    await globalBg()
    ElMessage.success('背景图已更换')
  } else {
    ElMessage.error(r.error || '失败')
  }
}

async function clearBg() {
  await api.clearBackground()
  bgPreview.value = ''
  await globalBg()
}

async function globalBg() {
  try {
    await loadBg()
  } catch (e) { /* 静默 */ }
}

async function readBg() {
  try {
    const r = await api.getBackground()
    bgPreview.value = r.ok ? r.data : ''
  } catch (e) {
    bgPreview.value = ''
  }
  try {
    const r2 = await api.getSettingsBg()
    setBgPreview.value = r2.ok ? r2.data : ''
  } catch (e) {
    setBgPreview.value = ''
  }
}

async function chooseSetBg() {
  const b64 = await pickAndSaveImage()
  if (!b64) return
  const r = await api.setBackground(b64, 'settings')
  if (r.ok) {
    setBgPreview.value = b64
    ElMessage.success('设置页壁纸已更换')
  } else {
    ElMessage.error(r.error || '失败')
  }
}

async function clearSetBg() {
  await api.clearBackground('settings')
  setBgPreview.value = ''
}

const adminBgStyle = computed(() => {
  if (!isAdmin.value || !setBgPreview.value) return {}
  return {
    backgroundImage: `url("${setBgPreview.value}")`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat'
  }
})

function addAlarm() {
  form.alarms.push({ time: '17:30', enabled: true })
}
function delAlarm(i) {
  form.alarms.splice(i, 1)
}

function applyFontSize(v) {
  document.documentElement.style.setProperty('--crdb-font-size', Number(v) + 'px')
}

function applyBgOpacity(v) {
  const layer = document.querySelector('.crdb-bg-layer')
  if (layer) layer.style.opacity = String((Number(v) || 0) / 100)
}

function openSwap() {
  swapVisible.value = true
}
</script>

<template>
  <div>
    <div v-if="!isAdmin" class="flex flex-col items-center justify-center" style="min-height: 420px">
      <div class="w-[320px]">
        <div class="text-[17px] mb-3">输入密码</div>
        <el-input v-model="pw" type="password" show-password
                  @keyup.enter="login" />
        <div class="flex flex-col gap-2 mt-3">
          <el-button type="primary" style="width: 100%; margin: 0" :loading="busy"
                     @click="login">确认</el-button>
          <el-button style="width: 100%; margin: 0" :loading="upBusy" @click="doCheckUpdate">
            检查更新
          </el-button>
        </div>
        <div v-if="upInfo" class="text-[13px] mt-2" style="color: var(--crdb-dim)">
          <template v-if="upInfo.ok">
            <div v-if="upInfo.has_update">发现新版本 {{ upInfo.latest }}（当前 {{ upInfo.current }}）</div>
            <div v-else>已是最新（{{ upInfo.current }}）</div>
            <div v-if="upInfo.mirror">最快的源：{{ upInfo.mirror }} · {{ upInfo.ms }}ms</div>
            <div v-if="upInfo.mirrors && upInfo.mirrors.length">
              <div v-for="m in upInfo.mirrors" :key="m.name">
                {{ m.name }}：{{ m.ok ? (m.ms + 'ms') : (m.err || '失败') }}
              </div>
            </div>
            <div v-if="upInfo.has_update && upInfo.notes" class="mt-1 whitespace-pre-wrap"
                 style="color: var(--crdb-dim)">{{ upInfo.notes }}</div>
            <div v-if="upInfo.has_update && upd.stage === ''"
                   class="cursor-pointer" style="color: var(--crdb-text)"
                   @click="startHotUpdate">点这里下载并更新</div>
          </template>
          <template v-else>
            <div>{{ upInfo.error || '检查失败' }}</div>
          </template>
          <div v-if="upd.stage === 'downloading'">
            <div>{{ upd.text }}</div>
            <el-progress :percentage="upd.pct" :stroke-width="6" />
          </div>
          <div v-if="upd.stage === 'extracting'">{{ upd.text }}</div>
          <div v-if="upd.stage === 'done'">更新完成，正在重启…</div>
          <div v-if="upd.stage === 'error'" style="color: #c33">更新失败：{{ upd.err }}</div>
        </div>
      </div>

      <div class="w-[320px] mt-10 text-[13px]" style="color: var(--crdb-dim)">
        <div class="mb-1">编写人员</div>
        <div class="mb-3">凌豪忆　丛雨喵</div>
        <div class="mb-1">打包支持</div>
        <div>大肥鱼（deepseek-v4-flash）</div>
      </div>
    </div>

    <div v-else>
      <div class="admin-wrap" :class="{ 'has-skin': !!setBgPreview }" :style="[adminBgStyle]">
      <div class="admin-inner">
      <div class="flex items-center mb-3">
        <div class="text-[21px] font-bold">编辑</div>
        <div class="flex-1"></div>
        <el-button size="small" @click="openSwap">人员调换</el-button>
        <el-button size="small" @click="doPair">调试</el-button>
        <el-button size="small" @click="logout">退出</el-button>
        <el-button size="small" type="primary" :loading="busy"
                   @click="save">保存</el-button>
      </div>
      <div style="height: 1px; background: var(--crdb-line)" class="mb-3"></div>

      <el-tabs v-model="tab">
        <el-tab-pane label="基本" name="basic">
          <div class="text-[14px] mb-1">班级名称</div>
          <el-input v-model="form.class_name" class="mb-3" />
          <div class="text-[14px] mb-1">检查时间</div>
          <el-input v-model="form.check_time" class="mb-3" />
          <div class="text-[14px] mb-1">时间段</div>
          <el-input v-model="form.slots" type="textarea" :rows="3" class="mb-4" />

          <div class="text-[14px] mb-2">导出</div>
          <div class="flex items-center gap-2 mb-3">
            <el-button size="small" @click="doExport('roster')">导出名单</el-button>
            <el-button size="small" @click="doExport('settings')">导出设置</el-button>
            <el-button size="small" @click="doExport('all')">全部导出</el-button>
          </div>
          <div class="text-[14px] mb-2">范本</div>
          <div class="flex items-center gap-2 mb-3">
            <el-button size="small" @click="doTemplate('roster')">名单范本</el-button>
            <el-button size="small" @click="doTemplate('settings')">设置范本</el-button>
          </div>
          <div class="text-[14px] mb-2">导入</div>
          <div class="flex items-center gap-2 mb-3">
            <el-button size="small" @click="pickFile('roster')">导入名单</el-button>
            <el-button size="small" @click="pickFile('settings')">导入设置</el-button>
            <el-button size="small" @click="pickFile('all')">导入全部</el-button>
          </div>
        </el-tab-pane>

        <el-tab-pane label="文字" name="text">
          <div class="text-[14px] mb-1">规定</div>
          <el-input v-model="form.rules" type="textarea" :rows="6" class="mb-3" />
          <div class="text-[14px] mb-1">问答</div>
          <el-input v-model="form.faq" type="textarea" :rows="6" class="mb-3" />
          <div class="text-[14px] mb-1">修改文字</div>
          <div class="grid grid-cols-2 gap-3">
            <div v-for="[k, label] in UI_FIELDS" :key="k">
              <div class="text-[13px]" style="color: var(--crdb-dim)">{{ label }}</div>
              <el-input v-model="form.ui[k]" />
            </div>
          </div>
        </el-tab-pane>


        <el-tab-pane label="轮换" name="rot">
          <div class="flex items-center gap-3 mb-3">
            <el-button size="small" @click="pickFile('roster')">导入名单</el-button>
            <el-button size="small" @click="doTemplate('roster')">创建名单范本</el-button>
            <span class="text-[12px]" style="color: var(--crdb-dim)">选 .json 或 .txt</span>
          </div>
          <div class="grid grid-cols-2 gap-3 mb-3">
            <div>
              <div class="text-[13px]" style="color: var(--crdb-dim)">基准日期</div>
              <el-input v-model="form.base_date" />
            </div>
            <div>
              <div class="text-[13px]" style="color: var(--crdb-dim)">基准组</div>
              <el-input-number v-model="form.base_index" :min="1" :max="99" />
            </div>
          </div>
          <el-input v-model="form.groups" type="textarea" :rows="12" />
        </el-tab-pane>

        <el-tab-pane label="罚扫" name="penalty">
          <div class="grid grid-cols-2 gap-3 mb-3">
            <div>
              <div class="text-[13px] mb-1" style="color: var(--crdb-dim)">日期</div>
              <el-date-picker v-model="penDate" type="date" value-format="YYYY-MM-DD"
                              class="w-full" />
            </div>
            <div class="flex items-end gap-2">
              <el-button size="small" :disabled="!penDate || !penHasAnyone"
                         @click="savePenalty">保存</el-button>
              <el-button size="small" @click="penPickClear">清空</el-button>
            </div>
          </div>

          <div class="text-[13px] mb-2" style="color: var(--crdb-dim)">
            点名字在 无 → 扫 → 拖 → 倒 之间切换
          </div>
          <div class="max-h-[360px] overflow-y-auto pr-2 crdb-scroll">
            <div v-for="(g, gi) in rosterGroups" :key="'pg' + gi" class="mb-2">
              <div class="text-[12px] mb-1" style="color: var(--crdb-dim)">第{{ gi + 1 }}组</div>
              <div class="flex flex-wrap gap-2">
                <span v-for="nm in g" :key="'pen-' + nm"
                      class="px-2.5 py-1 rounded-md text-[13px] cursor-pointer border select-none"
                      :class="penTagClass(nm)"
                      @click="penTagClick(nm)">{{ nm }}</span>
              </div>
            </div>
          </div>

          <div class="text-[13px] mt-4 mb-1" style="color: var(--crdb-dim)">已设的罚扫日</div>
          <div v-if="penList.length" class="space-y-1">
            <div v-for="it in penList" :key="it.date"
                 class="flex items-center gap-2 text-[13px]">
              <span>{{ it.date }}</span>
              <span style="color: var(--crdb-dim)">
                {{ it.summary }}
              </span>
              <span class="cursor-pointer"
                    style="color: var(--crdb-dim)"
                    @click="delPenalty(it.date)">删</span>
            </div>
          </div>
          <div v-else class="text-[13px]" style="color: var(--crdb-dim)">还没有</div>
        </el-tab-pane>

        <el-tab-pane label="大扫除" name="cleanup">
          <div class="flex items-center gap-2 mb-3">
            <span class="text-[13px]" style="color: var(--crdb-dim)">每周</span>
            <el-select v-model="cleanWeekday" size="small" style="width: 80px">
              <el-option :value="1" label="周一" />
              <el-option :value="2" label="周二" />
              <el-option :value="3" label="周三" />
              <el-option :value="4" label="周四" />
              <el-option :value="5" label="周五" />
              <el-option :value="6" label="周六" />
              <el-option :value="7" label="周日" />
            </el-select>
            <span class="text-[13px]" style="color: var(--crdb-dim)">起始日期</span>
            <el-input v-model="cleanBaseDate" size="small" style="width: 130px"
                      placeholder="2026-12-30" />
            <span class="text-[13px]" style="color: var(--crdb-dim)">起始组</span>
            <el-select v-model="cleanBaseIndex" size="small" style="width: 90px">
              <el-option :value="0" label="1 组" />
              <el-option :value="1" label="2 组" />
              <el-option :value="2" label="3 组" />
            </el-select>
          </div>
          <div v-for="(g, gi) in cleanGroups" :key="'cg' + gi" class="mb-4">
            <div class="flex items-center gap-2 mb-1">
              <span class="text-[13px]" style="color: var(--crdb-dim)">组</span>
              <el-input v-model="g.group" size="small" style="width: 90px" />
              <span class="cursor-pointer text-[13px]" style="color: var(--crdb-dim)"
                    @click="cleanRemoveGroup(gi)">删组</span>
              <el-button size="small" @click="cleanAddTask(gi)">加任务</el-button>
            </div>
            <div v-for="(tk, ti) in g.tasks" :key="'ct' + gi + '_' + ti" class="ml-4 mb-2">
              <div class="flex items-center gap-2 mb-1">
                <el-input v-model="tk.task" size="small" style="width: 280px"
                          placeholder="任务名（可以很长）" />
                <span class="cursor-pointer text-[13px]" style="color: var(--crdb-dim)"
                      @click="cleanRemoveTask(gi, ti)">删</span>
              </div>
              <div class="flex items-center gap-2">
                <el-input v-model="tk.text" size="small" style="width: 560px"
                          placeholder="人名，逗号分隔" />
              </div>
            </div>
          </div>
          <el-button size="small" @click="cleanAddGroup">加组</el-button>
          <el-button size="small" type="primary" @click="saveCleanup">保存</el-button>
        </el-tab-pane>

        <el-tab-pane label="问答" name="faq">
          <el-input v-model="form.faq" type="textarea" :rows="16" />
        </el-tab-pane>

        <el-tab-pane label="规定" name="rules">
          <el-input v-model="form.rules" type="textarea" :rows="16" />
        </el-tab-pane>

        <el-tab-pane label="区域图" name="grid">
          <div class="flex items-center gap-2 mb-3">
            <span class="text-[13px]" style="color: var(--crdb-dim)">图层</span>
            <el-select v-model="gridActive" size="small" style="width: 160px"
                       @change="switchGridLayer">
              <el-option v-for="(ly, i) in gridLayers" :key="i"
                         :label="ly.name || ('图层' + (i + 1))" :value="i" />
            </el-select>
            <el-button size="small" @click="addGridLayer">加图层</el-button>
            <el-button size="small" :disabled="gridLayers.length <= 1"
                       @click="delGridLayer">删图层</el-button>
            <el-button size="small" @click="copyGridLayer">复制</el-button>
            <el-button size="small" :disabled="!gridClip" @click="pasteGridLayer">粘贴</el-button>
            <el-input v-model="gridLayers[gridActive].name" size="small"
                      placeholder="图层名" style="width: 120px" />
          </div>
          <GridEditor v-model="form.grid" v-model:box="form.box" />
        </el-tab-pane>

        <el-tab-pane label="窗口" name="win">
          <div class="text-[14px] mb-1">主题</div>
          <el-radio-group v-model="form.theme" class="mb-4">
            <el-radio-button label="dark">深色</el-radio-button>
            <el-radio-button label="light">浅色</el-radio-button>
          </el-radio-group>
          <div class="text-[14px] mb-1">节日主题 <span class="text-[12px]" style="color: var(--crdb-dim)">（12月20日–1月5日 自动用新年）</span></div>
          <el-radio-group v-model="form.festival" class="mb-4">
            <el-radio-button label="">无</el-radio-button>
            <el-radio-button label="newyear">新年（红 + 灯笼）</el-radio-button>
          </el-radio-group>
<div class="text-[14px] mb-1">背景图</div>
          <div class="flex items-center gap-2 mb-3">
            <el-button size="small" @click="chooseBg">选择</el-button>
            <el-button size="small" @click="clearBg">清除</el-button>
            <img v-if="bgPreview" :src="bgPreview" class="h-10" />
          </div>
          <div class="flex items-center gap-3 mb-4">
            <span class="text-[13px]" style="color: var(--crdb-dim)">透明度</span>
            <el-slider v-model="form.bg_opacity" :min="0" :max="100" :step="1"
                       style="width: 220px" @input="applyBgOpacity" />
            <span class="text-[13px]" style="width: 36px">{{ form.bg_opacity }}</span>
          </div>

          <div class="text-[14px] mb-1">字体大小</div>
          <div class="flex items-center gap-3 mb-4">
            <el-slider v-model="form.font_size" :min="15" :max="30" :step="1"
                       style="width: 220px" @input="applyFontSize" />
            <span class="text-[13px]" style="width: 36px">{{ form.font_size }}px</span>
          </div>


          <div class="text-[14px] mb-1">设置页壁纸</div>
          <div class="flex items-center gap-2 mb-4">
            <el-button size="small" @click="chooseSetBg">选择</el-button>
            <el-button size="small" @click="clearSetBg">清除</el-button>
            <img v-if="setBgPreview" :src="setBgPreview" class="h-10" />
          </div>

          <div class="text-[14px] mb-1">窗口模式</div>
          <el-radio-group v-model="form.win_mode" class="mb-3">
            <el-radio-button label="fullscreen">全屏</el-radio-button>
            <el-radio-button label="borderless">无边框</el-radio-button>
            <el-radio-button label="window">窗口</el-radio-button>
          </el-radio-group>
          <div class="mb-4">
            <div class="text-[13px] mb-1" style="color: var(--crdb-dim)">分辨率</div>
            <div class="flex items-center gap-2">
              <el-select v-model="winPreset" size="small" style="width: 200px"
                         @change="pickWinPreset">
                <el-option :value="''" label="自定义" />
                <el-option v-for="p in winPresets" :key="p" :value="p" :label="p" />
              </el-select>
              <el-input v-model="form.win_size" size="small" style="width: 140px"
                        placeholder="1280x800" @input="winPreset = ''" />
            </div>
          </div>

          <el-checkbox v-model="form.auto_app">开机自启动</el-checkbox>
          <el-checkbox v-model="form.auto_ui">自启动显示界面</el-checkbox>
          <el-checkbox v-model="form.tray_hide">隐藏到托盘</el-checkbox>

          <div class="my-3" style="height: 1px; background: var(--crdb-line)"></div>

          <div class="text-[14px] mb-1">闹钟</div>
          <div v-for="(a, i) in form.alarms" :key="'al' + i" class="flex items-center gap-3 mb-2">
            <el-time-picker v-model="a.time" format="HH:mm" value-format="HH:mm"
                            style="width: 110px" />
            <el-checkbox v-model="a.enabled">开</el-checkbox>
            <span class="cursor-pointer text-[13px]" style="color: var(--crdb-dim)"
                  @click="delAlarm(i)">删</span>
          </div>
          <el-button size="small" @click="addAlarm">闹钟</el-button>

          <div class="my-3" style="height: 1px; background: var(--crdb-line)"></div>

          <div class="text-[14px] mb-1">内嵌应用</div>
          <div class="flex items-center gap-2 mb-1">
            <el-checkbox v-model="form.embed_aic">随 CRDB 启动《爱丽丝的摇篮》</el-checkbox>
            <el-button size="small" :loading="embedBusy" @click="refreshEmbed">刷新状态</el-button>
          </div>
          <div class="text-[13px]" style="color: var(--crdb-dim)">
            <div v-for="e in embedInfo" :key="e.id">{{ e.name }}：{{ e.msg }}<span v-if="e.running">（PID {{ e.pid }}）</span></div>
            <div>后台静默运行，不显示托盘图标、不新建窗口，CRDB 退出时一并结束。</div>
          </div>
          <div v-if="embedInfo.length && !embedInfo[0].found" class="mt-2 flex flex-wrap items-center gap-2">
            <el-button size="small" type="primary" :loading="dlBusy" @click="downloadAic">下载《爱丽丝的摇篮》</el-button>
            <el-button size="small" @click="pickZip">选择已下载的压缩包</el-button>
            <el-button size="small" @click="openOfficial">打开官方下载页</el-button>
          </div>
          <div v-if="dlBusy || (dlInfo && dlInfo.msg)" class="text-[13px] mt-1" style="color: var(--crdb-dim)">
            {{ dlInfo.msg }}<span v-if="dlInfo.phase === 'download' && dlInfo.percent">（{{ dlInfo.percent }}%）</span>
          </div>
        </el-tab-pane>

        <el-tab-pane label="网页" name="web">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <div class="text-[13px]" style="color: var(--crdb-dim)">密码</div>
              <el-input v-model="form.web_pw" />
            </div>
            <div>
              <div class="text-[13px]" style="color: var(--crdb-dim)">端口</div>
              <el-input-number v-model="form.web_port" :min="1024" :max="65535" />
            </div>
          </div>
          <div class="mt-3 text-[13px]">
            <div class="flex items-center gap-2">
              <span style="color: var(--crdb-dim)">内网穿透</span>
              <el-button size="small" :loading="frpBusy" @click="refreshFrp">刷新状态</el-button>
            </div>
            <div v-if="frpInfo" class="mt-1">
              <div>{{ frpInfo.ok ? '已启动' : frpInfo.msg }}</div>
              <div v-if="frpInfo.ok && frpInfo.addr" class="flex items-center gap-2">
                <span>穿透地址：<span class="crdb-link" @click="openWebUrl(webFrpUrl)">{{ webFrpUrl }}</span></span>
                <el-button size="small" @click="copyWebUrl(webFrpUrl)">复制</el-button>
              </div>
            </div>
          </div>
          <div class="mt-3 text-[13px]">
            <div class="flex items-center gap-2">
              <span style="color: var(--crdb-dim)">本机地址</span>
              <span class="crdb-link" @click="openWebUrl(webLocalUrl)">{{ webLocalUrl }}</span>
              <el-button size="small" @click="copyWebUrl(webLocalUrl)">复制</el-button>
              <el-button size="small" @click="openWebUrl(webLocalUrl)">打开网页端</el-button>
            </div>
          </div>
        </el-tab-pane>

              </el-tabs>

      <SwapDialog v-model="swapVisible" @done="refreshToday" />
    <DebugDialog v-model="debugVisible" :token="debugToken" />
      </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-wrap {
  margin: -12px -16px;
  padding: 12px 16px;
  border-radius: 6px;
}
.admin-wrap.has-skin {
  background-color: rgba(0, 0, 0, 0.42);
}
html:not(.dark) .admin-wrap.has-skin {
  background-color: rgba(255, 255, 255, 0.62);
}
.code :deep(textarea) {
  font-family: Consolas, monospace;
  font-size: 13px;
  line-height: 1.6;
}
.pen-tag-s {
  border-color: #d4b106;
  background: rgba(212, 177, 6, 0.22);
}
.pen-tag-t {
  border-color: #2c6fb0;
  background: rgba(44, 111, 176, 0.24);
}
.pen-tag-d {
  border-color: #3f8f4f;
  background: rgba(63, 143, 79, 0.24);
}
</style>