<script setup>
import { computed, inject, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'

const { data, messages, api, isAdmin, refreshToday } = inject('crdb')

const input = ref('')
const sending = ref(false)

const title = computed(() => data.value?.ui_text?.page_board_title || '留言板')

async function send() {
  const t = input.value.trim()
  if (!t) return
  sending.value = true
  try {
    const r = await api.sendMessage(t, false)
    if (r.ok) {
      input.value = ''
      await refreshToday()
    } else {
      ElMessage.error(r.error || '发送失败')
    }
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    sending.value = false
  }
}

async function remove(i) {
  try {
    await ElMessageBox.confirm('删除这条留言？', '', {
      confirmButtonText: '删除', cancelButtonText: '取消'
    })
  } catch (e) { return }
  try {
    const r = await api.deleteMessage(i)
    if (r.ok) await refreshToday()
  } catch (e) {
    ElMessage.error(e.message)
  }
}
</script>

<template>
  <div class="flex flex-col h-full">
    <div class="text-[21px] mb-2">{{ title }}</div>
    <div style="height: 1px; background: var(--crdb-line)"></div>

    <div class="flex-1 min-h-0 crdb-scroll py-2">
      <div v-for="(m, i) in messages" :key="i"
           class="flex items-start gap-3 py-1.5">
        <div class="text-[21px] flex-1 break-all">{{ m }}</div>
        <div v-if="isAdmin" class="text-[21px] cursor-pointer shrink-0"
             style="color: var(--crdb-dim)" @click="remove(i)">删除</div>
      </div>
      <div v-if="!messages.length" class="text-[21px] py-4"
           style="color: var(--crdb-dim)">还没有留言</div>
    </div>
<div style="height: 1px; background: var(--crdb-line)"></div>
    <div class="flex items-center gap-3 pt-3">
      <el-input v-model="input" placeholder="写点什么" maxlength="200"
                @keyup.enter="send" />
      <el-button type="primary" :loading="sending" @click="send">发送</el-button>
    </div>
  </div>
</template>