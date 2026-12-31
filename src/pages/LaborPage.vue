<script setup>
import { computed, inject, onMounted, ref, watch } from 'vue'

const { data, today, newMsgSignal } = inject('crdb')

const TASKS = ['扫', '拖', '倒']
const COLOR_MAP = {
  white: '#ffffff',
  red: '#c0392b',
  blue: '#2c6fb0',
  yellow: '#d4b106',
  green: '#3f8f4f'
}

const zoom = ref('')
const quote = computed(() => today.value?.quote || '')
watch(newMsgSignal, (v) => {
  if (v && v.text) zoom.value = 'today'
})

const timeLine = computed(() => {
  const slots = data.value?.time_slots || []
  const parts = slots.map(s => `${s.name} ${s.range}`)
  const chk = data.value?.check_time
  let line = parts.join('　')
  if (chk) line += '　检查时间 ' + chk
  return line
})

const gridLayers = computed(() => data.value?.grid_layers || [])
const localLayer = ref(-1)
const curLayer = computed(() => {
  const arr = gridLayers.value
  if (!arr.length) return null
  const i = localLayer.value >= 0 ? localLayer.value : Number(data.value?.grid_layer_active ?? 0)
  return arr[Math.min(Math.max(0, i), arr.length - 1)] || null
})
const gridRows = computed(() => {
  if (curLayer.value) {
    const ly = curLayer.value
    return cropGrid(ly.grid || [], ly.box || { r0: 0, c0: 0, r1: 11, c1: 19 })
  }
  const g = today.value?.grid || []
  const b = today.value?.grid_box || { r0: 0, c0: 0, r1: 11, c1: 19 }
  return cropGrid(g, b)
})
const gridCols = computed(() => (gridRows.value[0] || []).length || 1)
const hasGrid = computed(() =>
  gridRows.value.some(r => r.some(c => c)))
const hasLayers = computed(() => gridLayers.value.length > 1)

function layerIndex() {
  const arr = gridLayers.value
  if (localLayer.value >= 0) return Math.min(localLayer.value, arr.length - 1)
  const i = Number(data.value?.grid_layer_active ?? 0) || 0
  return Math.min(Math.max(0, i), Math.max(0, arr.length - 1))
}
function stepLayer(d) {
  const arr = gridLayers.value
  if (arr.length < 2) return
  let i = layerIndex() + d
  if (i < 0) i = arr.length - 1
  if (i >= arr.length) i = 0
  localLayer.value = i
}

const isPenalty = computed(() => !!today.value?.is_penalty)

const cleanupTasks = computed(() => today.value?.cleanup_tasks || [])
const hasCleanup = computed(() => cleanupTasks.value.length > 0)

const tmCleanup = computed(() => {
  const t = tm.value
  if (!t) return []
  return t.cleanup_tasks || []
})
const tmHasCleanup = computed(() => tmCleanup.value.length > 0)
function taskWho(tk) {
  const m = tk && tk.members
  if (!m) return ''
  if (!m.length) return ''
  return m.join('，')
}

const emptyReason = computed(() => {
  if (isPenalty.value) return ''
  if (!today.value?.group_no) return '轮换池为空，请到设置里导入名单'
  return ''
})
const tm = computed(() => today.value?.tomorrow || null)
const tomorrowReason = computed(() => {
  const t = tm.value
  if (!t) return ''
  if (t.is_penalty) return ''
  if (!t.group_no) return '轮换池为空'
  return ''
})
const zoomData = computed(() => {
  if (zoom.value === 'today') {
    return {
      title: isPenalty.value ? '罚扫名单' : '今日扫地',
      reason: emptyReason.value,
      no: today.value?.group_no,
      members: today.value?.members || [],
      tasks: today.value?.tasks || {},
      total: today.value?.group_total,
      isPenalty: isPenalty.value
    }
  }
  if (zoom.value === 'tomorrow') {
    return {
      title: tm.value?.is_penalty ? '罚扫名单' : '明日扫地',
      reason: tomorrowReason.value,
      no: tm.value?.group_no,
      members: tm.value?.members || [],
      tasks: tm.value?.tasks || {},
      total: null,
      isPenalty: !!tm.value?.is_penalty
    }
  }
  return null
})

function cropGrid(g, b) {
  if (!g.length) return []
  const r0 = Math.max(0, b.r0 ?? 0)
  const c0 = Math.max(0, b.c0 ?? 0)
  const r1 = Math.min(g.length - 1, b.r1 ?? g.length - 1)
  const c1 = Math.min((g[0] || []).length - 1, b.c1 ?? 19)
  if (r1 < r0 || c1 < c0) return []
  const rows = []
  for (let i = r0; i <= r1; i++) {
    const row = []
    for (let j = c0; j <= c1; j++) row.push(g[i]?.[j] || '')
    rows.push(row)
  }
  return rows
}

function cellStyle(v) {
  if (COLOR_MAP[v]) return { background: COLOR_MAP[v] }
  return { background: 'transparent' }
}

function cellText(v) {
  return COLOR_MAP[v] ? '' : (v || '')
}

function open(kind) {
  zoom.value = kind
}

function close() {
  zoom.value = ''
}

function onKey(e) {
  if (e.key === 'Escape') close()
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
})
</script>
<template>
  <div>
    <div class="flex items-baseline gap-3 mb-1">
      <div class="crdb-fs">{{ isPenalty ? '罚扫名单' : '今日扫地' }}</div>
      <div v-if="!emptyReason" class="text-[13px] cursor-pointer select-none zoom-btn"
           style="color: var(--crdb-dim)" @click="open('today')">放大</div>
    </div>
    <div class="crdb-fs mb-2">{{ timeLine }}</div>
    <div class="mb-3" style="height: 1px; background: var(--crdb-line)"></div>
    <div v-if="emptyReason" class="crdb-fs py-3">{{ emptyReason }}</div>
    <template v-else-if="hasCleanup">
      <div class="mb-3">
        <div v-for="(s, i) in cleanupTasks" :key="'c' + i" class="flex items-start py-1.5">
          <div class="crdb-fs shrink-0" style="min-width: 44px">{{ s.task || s.name }}：</div>
          <div class="crdb-fs leading-relaxed">
            {{ taskWho(s) || '—' }}
          </div>
        </div>
      </div>
    </template>
    <template v-else>
      <div class="mb-3">
        <div v-for="t in TASKS" :key="t" class="flex items-start py-1.5">
          <div class="crdb-fs shrink-0" style="width: 44px">{{ t }}：</div>
          <div class="crdb-fs leading-relaxed">
            {{ (today?.tasks?.[t] || []).join('，') || '—' }}
          </div>
        </div>
      </div>
    </template>
    <div class="mb-3 mt-1" style="height: 1px; background: var(--crdb-line)"></div>
    <div class="flex items-baseline gap-3">
      <div class="crdb-fs">{{ tm?.is_penalty ? '罚扫名单' : '明日扫地' }}</div>
      <div v-if="!tomorrowReason" class="text-[13px] cursor-pointer select-none zoom-btn"
           style="color: var(--crdb-dim)" @click="open('tomorrow')">放大</div>
    </div>
    <div v-if="tomorrowReason" class="crdb-fs py-2">{{ tomorrowReason }}</div>
    <template v-else-if="tmHasCleanup">
      <div class="mb-3 mt-1">
        <div v-for="(s, i) in tmCleanup" :key="'tc' + i" class="flex items-start py-1.5">
          <div class="crdb-fs shrink-0" style="min-width: 44px">{{ s.task || s.name }}：</div>
          <div class="crdb-fs leading-relaxed">
            {{ taskWho(s) || '—' }}
          </div>
        </div>
      </div>
    </template>
    <template v-else-if="tm?.is_penalty || tm?.group_no">
      <div class="mb-3 mt-1">
        <div v-for="t in TASKS" :key="'tm' + t" class="flex items-start py-1.5">
          <div class="crdb-fs shrink-0" style="width: 44px">{{ t }}：</div>
          <div class="crdb-fs leading-relaxed">
            {{ (tm.tasks?.[t] || []).join('，') || '—' }}
          </div>
        </div>
      </div>
    </template>

    <template v-if="hasGrid || hasLayers">
      <div class="mb-3" style="height: 1px; background: var(--crdb-line)"></div>
      <div v-if="hasLayers" class="flex items-center justify-center gap-3 mb-1 text-[13px] select-none"
           style="color: var(--crdb-dim)">
        <span class="cursor-pointer" @click="stepLayer(-1)">‹</span>
        <span>{{ (gridLayers[layerIndex()] || {}).name || ('图层' + (layerIndex() + 1)) }}</span>
        <span class="cursor-pointer" @click="stepLayer(1)">›</span>
      </div>
      <div class="flex justify-center py-2">
        <div class="grid w-full" style="max-width: 620px; gap: 1px"
             :style="{ gridTemplateColumns: `repeat(${gridCols}, minmax(0,1fr))` }">
          <template v-for="(row, ri) in gridRows" :key="ri">
            <div v-for="(c, ci) in row" :key="ci"
                 class="aspect-square flex items-center justify-center text-[15px] border"
                 :style="[cellStyle(c), { borderColor: 'var(--crdb-line)' }]">
              {{ cellText(c) }}
            </div>
          </template>
        </div>
      </div>
    </template>

    <div v-if="quote" class="crdb-fs py-2" style="color: var(--crdb-dim)">
      「{{ quote }}」
    </div>
    <transition name="zoom">
      <div v-if="zoomData" class="zoom-layer">
        <div class="zoom-inner">
          <div class="zoom-title">{{ zoomData.title }}</div>

          <div v-if="zoomData.reason" class="zoom-reason">{{ zoomData.reason }}</div>

          <template v-else>
            <div class="zoom-tasks">
              <div v-for="t in TASKS" :key="'z' + t" class="zoom-task">
                <div class="zoom-task-key">{{ t }}：</div>
                <div class="zoom-task-val">{{ (zoomData.tasks?.[t] || []).join('，') || '—' }}</div>
              </div>
            </div>
          </template>
        </div>

        <div class="zoom-exit" @click="close">退出放大</div>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.zoom-btn:hover {
  color: var(--crdb-text);
}
.zoom-layer {
  position: fixed;
  inset: 0;
  z-index: 9000;
  background: var(--crdb-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 5vh 6vw;
}
.zoom-inner {
  width: 100%;
  max-width: 1400px;
}
.zoom-title {
  font-size: clamp(28px, 3.4vw, 52px);
  margin-bottom: 2.2vh;
  color: var(--crdb-text);
}
.zoom-reason {
  font-size: clamp(24px, 2.6vw, 40px);
  color: var(--crdb-text);
}
.zoom-line {
  font-size: clamp(20px, 2.1vw, 34px);
  margin-bottom: 1vh;
  color: var(--crdb-text);
}
.zoom-members {
  font-size: clamp(18px, 1.8vw, 30px);
  color: var(--crdb-text);
  margin-bottom: 3vh;
}
.zoom-tasks {
  border-top: 1px solid var(--crdb-line);
  padding-top: 3vh;
}
.zoom-task {
  display: flex;
  align-items: flex-start;
  margin-bottom: 2.4vh;
}
.zoom-task-key {
  font-size: clamp(28px, 3vw, 46px);
  width: 2.2em;
  flex-shrink: 0;
  color: var(--crdb-text);
}
.zoom-task-val {
  font-size: clamp(28px, 3vw, 46px);
  line-height: 1.35;
  color: var(--crdb-text);
}
.zoom-exit {
  position: fixed;
  left: 32px;
  bottom: 26px;
  font-size: 15px;
  cursor: pointer;
  color: var(--crdb-dim);
  user-select: none;
}
.zoom-exit:hover {
  color: var(--crdb-text);
}
.zoom-enter-active,
.zoom-leave-active {
  transition: opacity 220ms ease, transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1);
  transform-origin: center;
}
.zoom-enter-from,
.zoom-leave-to {
  opacity: 0;
  transform: scale(0.97);
}
</style>