<script setup>
import { computed, inject, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'

const props = defineProps({
  modelValue: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'done'])

const { today, api, refreshToday } = inject('crdb')
const selA = ref('')
const selB = ref('')
const busy = ref(false)
const TASKS = ['扫', '拖', '倒']

const taskOf = computed(() => {
  const m = {}
  for (const t of TASKS) {
    for (const p of (today.value?.tasks?.[t] || [])) m[p] = t
  }
  return m
})

const canSwap = computed(() => {
  if (!selA.value || !selB.value) return false
  if (selA.value === selB.value) return false
  return taskOf.value[selA.value] !== taskOf.value[selB.value]
})

watch(() => props.modelValue, v => {
  if (v) {
    selA.value = ''
    selB.value = ''
  }
})

function close() {
  emit('update:modelValue', false)
}

function pick(task, name) {
  if (!selA.value) {
    selA.value = name
    return
  }
  if (selA.value === name) {
    selA.value = ''
    return
  }
  if (!selB.value) {
    selB.value = name
    return
  }
  if (selB.value === name) {
    selB.value = ''
    return
  }
  selB.value = name
}

function pickedState(task, name) {
  if (selA.value === name) return 'a'
  if (selB.value === name) return 'b'
  return ''
}

async function doSwap() {
  if (!canSwap.value) {
    ElMessage.warning('请选两个不同任务上的人')
    return
  }
  busy.value = true
  try {
    const r = await api.swap(selA.value, selB.value, today.value?.date)
    if (r.ok) {
      const a = selA.value
      const b = selB.value
      selA.value = ''
      selB.value = ''
      await refreshToday()
      ElMessage.success(`已交换：${a} ↔ ${b}`)
      emit('done')
      close()
    } else {
      ElMessage.error(r.error || '交换失败')
    }
  } catch (e) {
    ElMessage.error('交换失败：' + e.message)
  } finally {
    busy.value = false
  }
}

async function clearAll() {
  busy.value = true
  try {
    const r = await api.swapClear(today.value?.date)
    if (r.ok) {
      await refreshToday()
      ElMessage.success('已清除今日全部调换')
      emit('done')
      close()
    } else {
      ElMessage.error(r.error || '清除失败')
    }
  } catch (e) {
    ElMessage.error('清除失败：' + e.message)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <el-dialog :model-value="modelValue" title="人员调换" width="560px"
             @update:model-value="v => emit('update:modelValue', v)">
    <div v-if="!today?.group_no" class="text-center crdb-dim py-8">
      今天没有排班
    </div>
    <template v-else>
      <div class="text-[13px] crdb-dim mb-4">
        今日第 {{ today?.group_no }} 组 · 点两个人交换任务，当天有效
      </div>

      <div class="space-y-3 mb-5">
        <div v-for="t in TASKS" :key="t">
          <div class="text-[12px] crdb-dim mb-1">{{ t }}</div>
          <div class="flex flex-wrap gap-2">
            <span v-for="p in (today?.tasks?.[t] || [])" :key="t + p"
                  @click="pick(t, p)"
                  class="px-2.5 py-1 rounded-md text-[13px] cursor-pointer select-none border"
                  :class="pickedState(t, p) === 'a' ? 'swap-a'
                    : pickedState(t, p) === 'b' ? 'swap-b' : 'swap-idle'">
              {{ p }}
            </span>
          </div>
        </div>
      </div>

      <div v-if="selA && selB" class="text-center text-[14px] mt-4">
        {{ taskOf[selA] }} {{ selA }}
        <span class="crdb-dim mx-2">↔</span>
        {{ taskOf[selB] }} {{ selB }}
      </div>
      <div v-else-if="selA" class="text-center text-[13px] mt-4 crdb-dim">
        已选 {{ selA }}，再点一个人
      </div>

      <div v-if="selA || selB" class="text-center mt-3">
        <span class="text-[13px] cursor-pointer select-none" style="color: var(--crdb-dim)"
              @click="selA = ''; selB = ''">重新选择</span>
      </div>
    </template>

    <template #footer>
      <el-button @click="clearAll" :loading="busy">清除今日调换</el-button>
      <el-button @click="close">取消</el-button>
      <el-button type="primary" :disabled="!canSwap" :loading="busy"
                 @click="doSwap">交换</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.swap-idle {
  border-color: var(--crdb-line);
  color: var(--crdb-text);
}
.swap-idle:hover {
  border-color: var(--crdb-accent);
}
.swap-a {
  border-color: #d4b106;
  background: rgba(212, 177, 6, 0.18);
  color: var(--crdb-text);
}
.swap-b {
  border-color: #4a9eea;
  background: rgba(74, 158, 234, 0.2);
  color: var(--crdb-text);
}
</style>