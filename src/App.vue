<script setup>
import { computed, onMounted, ref, provide, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from './api'
import LaborPage from './pages/LaborPage.vue'
import QaPage from './pages/QaPage.vue'
import BoardPage from './pages/BoardPage.vue'
import RulesPage from './pages/RulesPage.vue'
import AboutPage from './pages/AboutPage.vue'
import SettingsPage from './pages/SettingsPage.vue'
import GuideModal from './components/GuideModal.vue'

const loading = ref(true)
const data = ref(null)
const today = ref(null)
const messages = ref([])
const isAdmin = ref(false)
const current = ref('labor')
const clock = ref('')
const bg = ref('')

const navItems = computed(() => {
  const t = data.value?.ui_text || {}
  return [
    { key: 'labor', label: t.nav_labor || '劳动' },
    { key: 'qa', label: t.nav_qa || 'Q&A' },
    { key: 'board', label: t.nav_board || '留言板' },
    { key: 'rules', label: t.nav_rules || '规定' },
    { key: 'settings', label: t.nav_settings || '设置' },
    { key: 'about', label: '关于' }
  ]
})

const isDark = computed(() => (data.value?.ui_theme || 'dark') === 'dark')
// 12月20日 到 1月5日 自动用新年主题
function inNewYearRange(d) {
  const m = d.getMonth() + 1, day = d.getDate()
  return (m === 12 && day >= 20) || (m === 1 && day <= 5)
}
const isFestival = computed(() => {
  const t = new Date()
  if (inNewYearRange(t)) return true
  return data.value?.festival === 'newyear'
})

function applyTheme() {
  const el = document.documentElement
  if (isDark.value) el.classList.add('dark')
  else el.classList.remove('dark')
}

function tick() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  clock.value = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  checkAlarm(d)
}

const alarmOn = ref(false)
let alarmLastKey = ''

function checkAlarm(d) {
  const arr = data.value?.alarms
  if (!Array.isArray(arr) || !arr.length) return
  const now = p2(d.getHours()) + ':' + p2(d.getMinutes())
  for (const al of arr) {
    if (!al || !al.enabled) continue
    const t = String(al.time || '')
    if (t.length < 5) continue
    const hh = t.slice(0, 2)
    const mm = t.slice(3, 5)
    if (now !== hh + ':' + mm) continue
    const key = d.toDateString() + ' ' + hh + ':' + mm
    if (alarmLastKey.includes(key)) continue
    alarmLastKey = alarmLastKey + ',' + key
    alarmOn.value = true
    if (window.crdb && window.crdb.notify) {
      window.crdb.notify('该扫地了', '现在到 ' + hh + ':' + mm + '，请值日同学去打扫卫生')
    }
  }
}

function p2(n) { return String(n).padStart(2, '0') }

function dismissAlarm() {
  alarmOn.value = false
}

async function loadAll(retry = 6) {
  loading.value = true
  for (let i = 0; i < retry; i++) {
    try {
      const [d, t, m] = await Promise.all([
        api.getData(), api.getToday(), api.getMessages()
      ])
      data.value = d
      today.value = t
      messages.value = m.messages || []
      loading.value = false
      applyTheme()
      return
    } catch (e) {
      if (i === retry - 1) {
        ElMessage.error('连不上后端：' + e.message)
        loading.value = false
      } else {
        await new Promise(r => setTimeout(r, 700))
      }
    }
  }
}

const newMsgSignal = ref(null)
let _lastMsgCount = -1
async function refreshToday() {
  try {
    today.value = await api.getToday()
    const m = await api.getMessages()
    const arr = m.messages || []
    if (_lastMsgCount >= 0 && arr.length > _lastMsgCount) {
      newMsgSignal.value = { at: Date.now(), text: arr[arr.length - 1] || '' }
    }
    _lastMsgCount = arr.length
    messages.value = arr
  } catch (e) { /* 静默 */ }
}

async function loadBg() {
  try {
    const r = await api.getBackground()
    bg.value = r && r.ok ? r.data : ''
  } catch (e) {
    bg.value = ''
  }
}

const bgStyle = computed(() => {
  if (!bg.value) return {}
  return {
    backgroundImage: `url("${bg.value}")`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    backgroundRepeat: 'no-repeat',
    opacity: (Number(data.value?.bg_opacity ?? 100) || 0) / 100
  }
})

const rootStyle = computed(() => ({}))

watch(
  () => data.value?.font_size,
  (v) => {
    const fs = Number(v ?? 21) || 21
    document.documentElement.style.setProperty('--crdb-font-size', fs + 'px')
  },
  { immediate: true }
)

const guideTab = ref('')
const guideTabOn = ref(false)

const modal = ref('')        // '' | 'update' | 'guide'
const updateInfo = ref({})
provide('crdb', { data, today, messages, isAdmin, refreshToday, loadAll, loadBg, api, newMsgSignal,
  guideTab, guideTabOn, alarmOn, updateInfo, modal })

watch(isDark, applyTheme)

onMounted(async () => {
  tick()
  setInterval(tick, 1000)
  await loadAll()
  await loadBg()
  applyTheme()
  await checkUpdateOnce()
  if (modal.value !== 'update' && data.value && !data.value.onboarded) {
    modal.value = 'guide'
  }
  setInterval(refreshToday, 30000)
  if (window.crdb && window.crdb.applyBehavior) {
    window.crdb.applyBehavior({ className: data.value?.class_name })
  }
  if (window.crdb && window.crdb.onWindowShown) {
    let firstShow = true
    window.crdb.onWindowShown(() => {
      if (firstShow) { firstShow = false; return }
      playSplash(1500)
    })
  }
})

const splashOn = ref(false)
let splashTimer = null

// 启动检查更新 / 首次引导
const guideStep = ref('')    // '' | 'tour' | 'pw' | 'pw2' | 'done'
const guideTip = ref('')
const guideLock = ref(false)
const guidePw = ref('')
const guidePw2 = ref('')
const guideBusy = ref(false)
const guideMsg = ref('')

async function checkUpdateOnce() {
  try {
    const info = await api.checkUpdate()
    if (info && info.ok && info.has_update) {
      updateInfo.value = info
      modal.value = 'update'
      return true
    }
  } catch (e) { /* 静默 */ }
  return false
}

function afterUpdateClose() {
  modal.value = ''
  if (data.value && !data.value.onboarded) {
    modal.value = 'guide'
  }
}

const GUIDE_PAGES = ['qa', 'board', 'rules', 'settings', 'about']
const GUIDE_TABS = ['basic', 'text', 'rot', 'penalty', 'cleanup',
  'faq', 'rules', 'grid', 'win', 'web']

let guideTimers = []

function clearGuideTimers() {
  for (const t of guideTimers) clearTimeout(t)
  guideTimers = []
}

async function startGuide() {
  clearGuideTimers()
  modal.value = ''
  guideLock.value = true
  current.value = 'labor'
  guideTip.value = '这里是劳动页，显示今天该谁打扫、扫拖倒的分工'
  guideTimers.push(setTimeout(() => {
    guideTip.value = ''
    guideTimers.push(setTimeout(async () => {
      for (const pg of GUIDE_PAGES) {
        current.value = pg
        await new Promise(r => setTimeout(r, 500))
      }
      current.value = 'settings'
      guideTip.value = '设置页要先输入密码，密码设好就能改名单、规则、背景图等'
      setTimeout(() => { guideTip.value = '' }, 1500)
      guideTimers.push(setTimeout(() => {
        guideLock.value = false
        guideStep.value = 'pw'
        guideModal.value = true
      }, 1500))
    }, 500))
  }, 2000))
}

const guideModal = ref(false)

function guideNextPw() {
  guideMsg.value = ''
  guideStep.value = 'pw2'
}

async function guideSetPw() {
  if (!guidePw.value) { guideMsg.value = '密码不能为空'; return }
  if (guidePw2.value !== guidePw.value) { guideMsg.value = '两次不一致'; return }
  guideBusy.value = true
  try {
    const r = await api.setPassword(guidePw.value)
    if (r.ok) {
      isAdmin.value = true
      guideStep.value = 'tabs'
      guideModal.value = false
      guideLock.value = true
      current.value = 'settings'
      guideTabOn.value = true
      for (const tb of GUIDE_TABS) {
        guideTab.value = tb
        await new Promise(res => setTimeout(res, 500))
      }
      guideTab.value = 'basic'
      guideTabOn.value = false
      guideLock.value = false
      guideStep.value = 'done'
      guideModal.value = true
    } else {
      guideMsg.value = r.error || '保存失败'
    }
  } catch (e) {
    guideMsg.value = e.message
  } finally {
    guideBusy.value = false
  }
}

async function guideFinish() {
  try { await api.setOnboarded() } catch (e) { /* 静默 */ }
  guideModal.value = false
  guideStep.value = ''
  guideLock.value = false
  current.value = 'settings'
  await loadAll()
}

function playSplash(ms) {
  splashOn.value = true
  if (splashTimer) clearTimeout(splashTimer)
  splashTimer = setTimeout(() => {
    splashOn.value = false
  }, ms)
}

function goto(key) {
  if (current.value === key) return
  current.value = key
}

async function exitApp() {
  try {
    await ElMessageBox.confirm('确定退出吗？', '', {
      confirmButtonText: '退出', cancelButtonText: '取消'
    })
    if (window.crdb && window.crdb.quit) window.crdb.quit()
    else window.close()
  } catch (e) { /* 取消 */ }
}
</script>

<template>
  <div class="flex flex-col h-full relative crdb-root" :class="{ 'has-bg': !!bg, 'festival-newyear': isFestival, 'alarm-edge': alarmOn }" :style="[rootStyle]">
    <template v-if="isFestival">
      <div class="lantern lantern-l"></div>
      <div class="lantern lantern-r"></div>
    </template>
    <div v-if="bg" class="crdb-bg-layer" :style="[bgStyle]"></div>
    <div class="flex flex-col h-full relative crdb-veil">
      <div class="drag-region px-7 pt-5 pb-3 shrink-0">
      <div class="crdb-fs flex items-baseline gap-3" style="color: var(--crdb-text)">
        <span>{{ data?.class_name || '' }}</span>
        <span v-if="today?.quote" class="crdb-quote">「{{ today.quote }}」</span>
      </div>
    </div>

    <div class="mx-7" style="height: 1px; background: var(--crdb-line)"></div>

    <div class="flex flex-1 min-h-0 pt-4 pb-4">
      <div class="shrink-0 pl-7 pr-5 flex flex-col" style="width: 140px">
        <div v-for="it in navItems" :key="it.key"
             class="py-2.5 px-1 cursor-pointer crdb-fs select-none"
             :style="current === it.key
               ? { color: 'var(--crdb-text)', fontWeight: 700 }
               : { color: 'var(--crdb-text)', fontWeight: 400 }"
             @click="goto(it.key)">
          {{ it.label }}
        </div>
        <div class="flex-1"></div>
        <div class="py-2.5 px-1 cursor-pointer crdb-fs select-none"
             style="color: var(--crdb-dim)" @click="exitApp">退出</div>
      </div>

      <div class="shrink-0" style="width: 1px; background: var(--crdb-line)"></div>

      <div class="flex-1 min-w-0 crdb-scroll px-6">
        <div v-if="loading" class="crdb-fs" style="color: var(--crdb-dim)">加载中…</div>
        <template v-else>
          <LaborPage v-if="current === 'labor'" />
          <QaPage v-else-if="current === 'qa'" />
          <BoardPage v-else-if="current === 'board'" />
          <RulesPage v-else-if="current === 'rules'" />
          <SettingsPage v-else-if="current === 'settings'" @saved="loadAll" />
          <AboutPage v-else-if="current === 'about'" />
        </template>
      </div>

      <div class="shrink-0" style="width: 1px; background: var(--crdb-line)"></div>

      <div class="shrink-0 pl-5 pr-7 crdb-scroll" style="width: 220px">
        <div v-if="alarmOn" class="alarm-box mb-3">
          <div class="crdb-fs">该扫地了</div>
          <div class="text-[13px] mt-1">请值日同学去打扫卫生</div>
          <div class="text-[13px] mt-2 cursor-pointer select-none"
               style="text-decoration: underline" @click="dismissAlarm">知道了</div>
        </div>
        <div class="crdb-fs" style="color: var(--crdb-dim)">
          {{ data?.ui_text?.label_time || '当前时间' }}
        </div>
        <div class="crdb-fs mb-3 font-mono tabular-nums">
          {{ today?.date?.replace(/-/g, '/') }} {{ clock }}
        </div>

        <div class="my-3" style="height: 1px; background: var(--crdb-line)"></div>

        <div v-for="(s, i) in (data?.time_slots || [])" :key="i" class="mb-3">
          <div class="crdb-fs" style="color: var(--crdb-dim)">{{ s.name }}</div>
          <div class="crdb-fs">{{ s.range }}</div>
        </div>

        <div class="my-3" style="height: 1px; background: var(--crdb-line)"></div>

        <div class="crdb-fs" style="color: var(--crdb-dim)">
          {{ data?.ui_text?.label_check || '检查时间' }}
        </div>
        <div class="crdb-fs">{{ data?.check_time }}</div>
      </div>
    </div>

      <div class="absolute bottom-1.5 right-3 text-[12px] select-none pointer-events-none"
           style="color: var(--crdb-dim)">V2.8.9</div>

    <div v-if="guideLock" class="guide-block"></div>
    <div v-if="guideTip" class="guide-tip-line">{{ guideTip }}</div>

    <GuideModal v-if="modal === 'update'" mode="update" :info="updateInfo"
                @close="afterUpdateClose" />
    <GuideModal v-if="modal === 'guide'" mode="guide" @start-guide="startGuide"
                @close="afterUpdateClose" />

    <div v-if="guideModal" class="guide-mask">
      <div class="guide-box">
        <template v-if="guideStep === 'pw'">
          <div class="guide-title">设置一个密码</div>
          <div class="guide-body">
            <div>这个密码用来进入设置页，可以随便设，记得住就行。</div>
            <input class="ginput" v-model="guidePw" type="password" placeholder="输入密码" />
            <div v-if="guideMsg" class="guide-tip">{{ guideMsg }}</div>
          </div>
          <div class="guide-actions">
            <button class="gbtn primary" :disabled="!guidePw" @click="guideNextPw">下一步</button>
          </div>
        </template>
        <template v-else-if="guideStep === 'pw2'">
          <div class="guide-title">再输入一次</div>
          <div class="guide-body">
            <input class="ginput" v-model="guidePw2" type="password" placeholder="确认密码" />
            <div v-if="guideMsg" class="guide-tip">{{ guideMsg }}</div>
          </div>
          <div class="guide-actions">
            <button class="gbtn" @click="guideStep = 'pw'">上一步</button>
            <button class="gbtn primary" :disabled="!guidePw2" :loading="guideBusy"
                    @click="guideSetPw">确认</button>
          </div>
        </template>
        <template v-else>
          <div class="guide-title">引导结束</div>
          <div class="guide-body">
            <div>密码设好了。接下来在设置里创建一份范本，按范本填写就可以开始用了。</div>
          </div>
          <div class="guide-actions">
            <button class="gbtn primary" @click="guideFinish">进入设置</button>
          </div>
        </template>
      </div>
    </div>

    <transition name="page-splash">
      <div v-if="splashOn" class="page-splash">
        <div class="page-splash-row">
          <div class="page-splash-name">LHY.リンハオイー</div>
          <div class="page-splash-ring"></div>
        </div>
      </div>
    </transition>
    </div>
  </div>
</template>

<style scoped>
.crdb-root {
  background-color: var(--crdb-bg);
}
.alarm-box {
  border: 1px solid #c0392b;
  border-radius: 4px;
  padding: 8px 10px;
  background: rgba(192, 57, 43, 0.14);
  color: var(--crdb-text);
}
.crdb-root.has-bg {
  background-color: transparent;
}
.crdb-bg-layer {
  position: absolute;
  inset: 0;
  z-index: 0;
}
.crdb-veil {
  background: transparent;
  z-index: 1;
}
.crdb-root.has-bg .crdb-veil {
  background: rgba(0, 0, 0, 0.35);
}
html:not(.dark) .crdb-root.has-bg .crdb-veil {
  background: rgba(255, 255, 255, 0.55);
}
.page-splash {
  position: absolute;
  inset: 0;
  z-index: 99998;
  background: var(--crdb-bg);
  display: flex;
  align-items: center;
  justify-content: center;
}
.page-splash-row {
  display: flex;
  align-items: center;
  gap: 18px;
}
.page-splash-name {
  font-family: "Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif;
  font-weight: 900;
  font-size: 40px;
  letter-spacing: 2px;
  color: var(--crdb-text);
  line-height: 1;
}
.page-splash-ring {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 3px solid var(--crdb-line);
  border-top-color: var(--crdb-text);
  box-sizing: border-box;
  animation: page-spin 0.5s linear 1 forwards;
}
@keyframes page-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.guide-block {
  position: absolute;
  inset: 0;
  z-index: 99980;
  background: transparent;
}
.guide-tip-line {
  position: absolute;
  left: 50%;
  bottom: 40px;
  transform: translateX(-50%);
  z-index: 99981;
  padding: 6px 14px;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.62);
  color: #fff;
  font-size: 14px;
  pointer-events: none;
}
.guide-mask {
  position: fixed;
  inset: 0;
  z-index: 99990;
  background: rgba(0, 0, 0, 0.55);
  display: flex;
  align-items: center;
  justify-content: center;
}
.guide-box {
  width: 460px;
  border-radius: 8px;
  padding: 22px 24px;
  background: #15181e;
  border: 1px solid #2a2f38;
  color: #e6e6e6;
  font-size: 15px;
  line-height: 1.6;
}
.guide-title {
  font-size: 18px;
  margin-bottom: 10px;
}
.guide-tip {
  margin-top: 8px;
  color: #9aa0a8;
  font-size: 13px;
}
.guide-actions {
  margin-top: 18px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
.gbtn {
  padding: 6px 16px;
  border-radius: 4px;
  border: 1px solid #343a44;
  background: transparent;
  color: #e6e6e6;
  cursor: pointer;
  font-size: 14px;
}
.gbtn.primary {
  background: #2f7bd8;
  border-color: #2f7bd8;
  color: #fff;
}
.gbtn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ginput {
  margin-top: 10px;
  width: 100%;
  padding: 7px 10px;
  border-radius: 4px;
  border: 1px solid #343a44;
  background: #0f1115;
  color: #e6e6e6;
  font-size: 15px;
}
.page-splash-enter-active,
.page-splash-leave-active {
  transition: opacity 260ms ease;
}
.page-splash-enter-from,
.page-splash-leave-to {
  opacity: 0;
}
</style>