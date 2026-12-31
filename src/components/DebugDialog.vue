<script setup>
import { inject, ref, watch } from 'vue'
import { api } from '../api'
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  token: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue'])
const { refreshToday } = inject('crdb')
const state = ref(null)
const msg = ref('')
watch(() => props.modelValue, async v => {
  if (v && props.token) {
    try { state.value = await api.debugState(props.token) } catch (e) { msg.value = String(e) }
  }
})
async function setDate(ds) {
  try {
    const r = await api.debugSetDate(props.token, ds)
    msg.value = r.ok ? ('已设为 ' + (r.debug_date || '真实日期')) : '失败'
    await refreshToday()
  } catch (e) { msg.value = String(e) }
}
async function unpair() {
  await api.debugUnpair()
  msg.value = '已取消配对'
  emit('update:modelValue', false)
}
async function refresh() {
  if (!props.token) return
  try { state.value = await api.debugState(props.token) } catch (e) { msg.value = String(e) }
}
function openDebugWin() {
  if (window.crdb && window.crdb.openDebugWindow) window.crdb.openDebugWindow()
}
</script>
<template>
  <el-dialog :model-value="modelValue" title="调试配对" width="480px"
             @update:model-value="v => emit('update:modelValue', v)">
    <div class="text-[13px] mb-2" style="color: var(--crdb-dim)">
      在调试窗口里输入这个配对码：
    </div>
    <div class="text-center my-3" style="font-size: 28px; letter-spacing: 6px">
      {{ token || '—' }}
    </div>
    <div class="text-[13px] mb-2" style="color: var(--crdb-dim)">
      <span v-if="state && state.debug_date">当前已模拟到：{{ state.debug_date }}（真实：{{ state.real_date }}）</span>
      <span v-else-if="state">当前：真实日期 {{ state.real_date }}</span>
    </div>
    <div v-if="msg" class="text-[13px] mb-2">{{ msg }}</div>
    <div class="flex gap-2">
      <el-button size="small" type="primary" @click="openDebugWin">打开调试窗口</el-button>
      <el-button size="small" @click="setDate('')">恢复真实日期</el-button>
      <el-button size="small" @click="refresh">刷新</el-button>
<el-button size="small" @click="unpair">取消配对</el-button>
    </div>
  </el-dialog>
</template>
