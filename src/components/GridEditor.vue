<script setup>
import { computed, ref } from 'vue'

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  box: { type: Object, default: () => ({ r0: 0, c0: 0, r1: 11, c1: 19 }) }
})
const emit = defineEmits(['update:modelValue', 'update:box'])

const ROWS = 12
const COLS = 20

const KINDS = [
  { v: '', name: '空', color: 'transparent' },
  { v: '桌', name: '课桌', color: 'transparent' },
  { v: '台', name: '讲台', color: 'transparent' },
  { v: '柜', name: '书柜', color: 'transparent' },
  { v: 'white', name: '白', color: '#ffffff' },
  { v: 'red', name: '红', color: '#c0392b' },
  { v: 'blue', name: '蓝', color: '#2c6fb0' },
  { v: 'yellow', name: '黄', color: '#d4b106' },
  { v: 'green', name: '绿', color: '#3f8f4f' }
]

const COLOR_MAP = {
  white: '#ffffff',
  red: '#c0392b',
  blue: '#2c6fb0',
  yellow: '#d4b106',
  green: '#3f8f4f'
}

const tool = ref('桌')
const selecting = ref(false)
const anchor = ref(null)

const grid = computed(() => {
  const g = props.modelValue
  if (Array.isArray(g) && g.length === ROWS && g.every(r => r.length === COLS)) {
    return g
  }
  const ng = []
  for (let i = 0; i < ROWS; i++) {
    const row = []
    for (let j = 0; j < COLS; j++) {
      row.push((g?.[i]?.[j]) || '')
    }
    ng.push(row)
  }
  return ng
})

function emitGrid(g) {
  emit('update:modelValue', g.map(r => r.slice()))
}

function cellClick(r, c) {
  if (selecting.value) {
    if (!anchor.value) {
      anchor.value = [r, c]
      emit('update:box', { r0: r, c0: c, r1: r, c1: c })
    } else {
      const [ar, ac] = anchor.value
      emit('update:box', {
        r0: Math.min(ar, r),
        c0: Math.min(ac, c),
        r1: Math.max(ar, r),
        c1: Math.max(ac, c)
      })
      anchor.value = null
    }
    return
  }
  const g = grid.value.map(row => row.slice())
  g[r][c] = tool.value
  emitGrid(g)
}

function cellRight(r, c) {
  const g = grid.value.map(row => row.slice())
  g[r][c] = ''
  emitGrid(g)
}

function fillAll() {
  const g = []
  for (let i = 0; i < ROWS; i++) {
    const row = []
    for (let j = 0; j < COLS; j++) row.push(tool.value)
    g.push(row)
  }
  emitGrid(g)
}

function clearAll() {
  const g = []
  for (let i = 0; i < ROWS; i++) {
    const row = []
    for (let j = 0; j < COLS; j++) row.push('')
    g.push(row)
  }
  emitGrid(g)
}

function resetBox() {
  emit('update:box', { r0: 0, c0: 0, r1: ROWS - 1, c1: COLS - 1 })
}

function inBox(r, c) {
  const b = props.box || {}
  return r >= (b.r0 ?? 0) && r <= (b.r1 ?? ROWS - 1)
    && c >= (b.c0 ?? 0) && c <= (b.c1 ?? COLS - 1)
}

function cellStyle(v) {
  if (COLOR_MAP[v]) return { background: COLOR_MAP[v] }
  return { background: 'var(--crdb-card2)' }
}
</script>

<template>
  <div class="flex gap-5">
    <div class="w-[150px] shrink-0">
      <div class="text-[13px] font-medium mb-2">工具</div>
      <div class="space-y-1">
        <div v-for="k in KINDS" :key="k.v"
             class="flex items-center gap-2 px-2.5 py-1.5 rounded-md cursor-pointer text-[13px] transition-colors"
             :style="tool === k.v
               ? { background: 'var(--crdb-accent)', color: '#fff' }
               : { background: 'var(--crdb-card2)' }"
             @click="tool = k.v; selecting = false">
          <span class="w-3.5 h-3.5 rounded-sm border shrink-0"
                :style="{ background: k.color === 'transparent' ? 'transparent' : k.color,
                          borderColor: 'var(--crdb-line)' }"></span>
          <span>{{ k.name }}</span>
        </div>
      </div>

      <div class="mt-4">
        <div class="flex items-center gap-2 px-2.5 py-1.5 rounded-md cursor-pointer text-[13px]"
             :style="selecting
               ? { background: 'var(--crdb-accent)', color: '#fff' }
               : { background: 'var(--crdb-card2)' }"
             @click="selecting = !selecting; anchor = null">
          <span>框选区域</span>
        </div>
      </div>

      <div class="mt-4 space-y-2">
        <el-button size="small" class="w-full" @click="fillAll">全部填充</el-button>
        <el-button size="small" class="w-full" @click="clearAll">全部清空</el-button>
        <el-button size="small" class="w-full" @click="resetBox">重置选区</el-button>
      </div>
    </div>

    <div class="flex-1 min-w-0">
      <div class="text-[13px] mb-2" style="color: var(--crdb-dim)">
        {{ ROWS }} 行 {{ COLS }} 列
      </div>
      <div class="grid gap-[2px] select-none"
           :style="{ gridTemplateColumns: `repeat(${COLS}, minmax(0,1fr))` }">
        <div v-for="(row, r) in grid" :key="r" class="contents">
          <div v-for="(c, ci) in row" :key="ci"
               class="aspect-square rounded-[3px] flex items-center justify-center text-[11px] cursor-pointer transition-all"
               :style="[cellStyle(c),
                        { outline: inBox(r, ci) ? '2px solid var(--crdb-accent)' : '1px solid var(--crdb-line)',
                          outlineOffset: inBox(r, ci) ? '-2px' : '-1px' }]"
               @click="cellClick(r, ci)"
               @contextmenu.prevent="cellRight(r, ci)">
            <span v-if="!COLOR_MAP[c]" :style="{ color: 'var(--crdb-text)' }">{{ c }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>