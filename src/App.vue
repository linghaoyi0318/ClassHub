<script setup>
import { computed, onMounted, ref, provide, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from './api'
import LaborPage from './pages/LaborPage.vue'
import QaPage from './pages/QaPage.vue'
import BoardPage from './pages/BoardPage.vue'
import RulesPage from './pages/RulesPage.vue'
import SettingsPage from './pages/SettingsPage.vue'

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
    { key: 'settings', label: t.nav_settings || '设置' }
  ]
})

const isDark = computed(() => (data.value?.ui_theme || 'dark') === 'dark')

function applyTheme() {
  const el = document.documentElement
  if (isDark.value) el.classList.add('dark')
  else el.classList.remove('dark')
}

function tick() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  clock.value = `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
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

async function refreshToday() {
  try {
    today.value = await api.getToday()
    const m = await api.getMessages()
    messages.value = m.messages || []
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
    backgroundRepeat: 'no-repeat'
  }
})

provide('crdb', { data, today, messages, isAdmin, refreshToday, loadAll, loadBg, api })

watch(isDark, applyTheme)

onMounted(async () => {
  tick()
  setInterval(tick, 1000)
  await loadAll()
  await loadBg()
  applyTheme()
  setInterval(refreshToday, 30000)
  if (window.crdb && window.crdb.applyBehavior) {
    window.crdb.applyBehavior({ className: data.value?.class_name })
  }
})

const splashOn = ref(false)
let splashTimer = null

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
  playSplash(500)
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
  <div class="flex flex-col h-full relative crdb-root" :class="{ 'has-bg': !!bg }" :style="[bgStyle]">
    <div class="flex flex-col h-full relative crdb-veil">
      <div class="drag-region px-7 pt-5 pb-3 shrink-0">
      <div class="text-[26px] font-bold" style="color: var(--crdb-text)">
        {{ data?.class_name || '' }}
      </div>
    </div>

    <div class="mx-7" style="height: 1px; background: var(--crdb-line)"></div>

    <div class="flex flex-1 min-h-0 pt-4 pb-4">
      <div class="shrink-0 pl-7 pr-5 flex flex-col" style="width: 140px">
        <div v-for="it in navItems" :key="it.key"
             class="py-2.5 px-1 cursor-pointer text-[17px] select-none"
             :style="current === it.key
               ? { color: 'var(--crdb-text)', fontWeight: 700 }
               : { color: 'var(--crdb-text)', fontWeight: 400 }"
             @click="goto(it.key)">
          {{ it.label }}
        </div>
        <div class="flex-1"></div>
        <div class="py-2.5 px-1 cursor-pointer text-[17px] select-none"
             style="color: var(--crdb-dim)" @click="exitApp">退出</div>
      </div>

      <div class="shrink-0" style="width: 1px; background: var(--crdb-line)"></div>

      <div class="flex-1 min-w-0 crdb-scroll px-6">
        <div v-if="loading" class="text-[16px]" style="color: var(--crdb-dim)">加载中…</div>
        <template v-else>
          <LaborPage v-if="current === 'labor'" />
          <QaPage v-else-if="current === 'qa'" />
          <BoardPage v-else-if="current === 'board'" />
          <RulesPage v-else-if="current === 'rules'" />
          <SettingsPage v-else-if="current === 'settings'" @saved="loadAll" />
        </template>
      </div>

      <div class="shrink-0" style="width: 1px; background: var(--crdb-line)"></div>

      <div class="shrink-0 pl-5 pr-7 crdb-scroll" style="width: 220px">
        <div class="text-[14px]" style="color: var(--crdb-dim)">
          {{ data?.ui_text?.label_time || '当前时间' }}
        </div>
        <div class="text-[19px] font-bold mb-3 font-mono tabular-nums">
          {{ today?.date?.replace(/-/g, '/') }} {{ clock }}
        </div>

        <div class="my-3" style="height: 1px; background: var(--crdb-line)"></div>

        <div v-for="(s, i) in (data?.time_slots || [])" :key="i" class="mb-3">
          <div class="text-[14px]" style="color: var(--crdb-dim)">{{ s.name }}</div>
          <div class="text-[17px] font-bold">{{ s.range }}</div>
        </div>

        <div class="my-3" style="height: 1px; background: var(--crdb-line)"></div>

        <div class="text-[14px]" style="color: var(--crdb-dim)">
          {{ data?.ui_text?.label_check || '检查时间' }}
        </div>
        <div class="text-[17px] font-bold">{{ data?.check_time }}</div>
      </div>
    </div>

    <div class="absolute bottom-1.5 right-3 text-[12px] select-none pointer-events-none"
         style="color: var(--crdb-dim)">V2.0</div>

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
.crdb-root.has-bg {
  background-color: transparent;
}
.crdb-veil {
  background: transparent;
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
.page-splash-enter-active,
.page-splash-leave-active {
  transition: opacity 260ms ease;
}
.page-splash-enter-from,
.page-splash-leave-to {
  opacity: 0;
}
</style>