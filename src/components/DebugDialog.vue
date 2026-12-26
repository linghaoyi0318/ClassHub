<script setup>
import { inject, ref, watch } from 'vue'
import { api } from '../api'
const props = defineProps({
  modelValue: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue'])
const { refreshToday } = inject('crdb')
const day = ref('')
const info = ref(null)
const busy = ref(false)
const err = ref('')
watch(() => props.modelValue, v => {
  if (v) { info.value = null; err.value = '' }
})
function todayStr() {
  const d = new Date()
  const p = n => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
}
async function peek() {
  if (!day.value) day.value = todayStr()
  busy.value = true
  err.value = ''
  try {
    const r = await api.preview(day.value)
    info.value = r
  } catch (e) {
    err.value = String(e && e.message || e)
  } finally {
    busy.value = false
  }
}
async function peekRange() {
  busy.value = true
  err.value = ''
  const out = []
  try {
    const start = day.value ? new Date(day.value + 'T00:00:00') : new Date()
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getTime() + i * 86400000)
      const p = n => String(n).padStart(2, '0')
      const ds = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
      const r = await api.preview(ds)
      out.push({ date: ds, r })
    }
    info.value = { week: out }
  } catch (e) {
    err.value = String(e && e.message || e)
  } finally {
    busy.value = false
  }
}
function close() {
  emit('update:modelValue', false)
}
async function doRefresh() {
  await refreshToday()
}
function setDay(t) {
  day.value = t
  peek()
}
</script>
<template>
  <el-dialog :model-value="modelValue" title="调试" width="620px"
             @update:model-value="v => emit('update:modelValue', v)">
    <div class="text-[13px] mb-2" style="color: var(--crdb-dim)">
      这里可以看任意一天的排班，不改数据。
    </div>
    <div class="flex items-center gap-2 mb-3">
      <el-input v-model="day" size="small" placeholder="YYYY-MM-DD" style="width: 140px" />
      <el-button size="small" :loading="busy" @click="peek">看这一天</el-button>
      <el-button size="small" :loading="busy" @click="peekRange">看未来 7 天</el-button>
      <el-button size="small" @click="doRefresh">刷新今日</el-button>
      <span class="cursor-pointer text-[13px]" style="color: var(--crdb-dim)"
            @click="setDay(todayStr())">今天</span>
    </div>
    <div v-if="err" class="text-[13px]" style="color: #c0392b">{{ err }}</div>
    <div v-if="info && info.week" class="text-[13px]">
      <div v-for="it in info.week" :key="it.date" class="py-1"
           style="border-bottom: 1px solid var(--crdb-line)">
        <div>{{ it.date }}（周{{ ['', '一', '二', '三', '四', '五', '六', '日'][it.r.weekday || 0] }}）</div>
        <div v-if="it.r.is_sunday" style="color: var(--crdb-dim)">周日无安排</div>
        <div v-else-if="it.r.group_no">
          {{ it.r.group_no }} / {{ it.r.members?.length || 0 }}人 ·
          扫：{{ (it.r.tasks?.扫 || []).join('，') || '—' }}
          拖：{{ (it.r.tasks?.拖 || []).join('，') || '—' }}
          倒：{{ (it.r.tasks?.倒 || []).join('，') || '—' }}
        </div>
        <div v-else>无排班</div>
      </div>
    </div>
    <div v-else-if="info" class="text-[13px]">
      <div>{{ info.date }}（周{{ ['', '一', '二', '三', '四', '五', '六', '日'][info.weekday || 0] }}）</div>
      <div v-if="info.is_sunday">周日，无安排</div>
      <div v-else-if="info.group_no">
        <div>第 {{ info.group_no }} 组 · {{ (info.members || []).join('，') }}</div>
        <div>扫：{{ (info.tasks?.扫 || []).join('，') || '—' }}</div>
        <div>拖：{{ (info.tasks?.拖 || []).join('，') || '—' }}</div>
        <div>倒：{{ (info.tasks?.倒 || []).join('，') || '—' }}</div>
      </div>
      <div v-else>无排班</div>
    </div>
  </el-dialog>
</template>
