<script setup>
import { ref } from 'vue'
import { upd, runUpdate } from '../updateStore'
const props = defineProps({
  mode: { type: String, default: '' },
  info: { type: Object, default: () => ({}) }
})
const emit = defineEmits(['close', 'start-guide'])
async function goDownload() {
  const info = props.info || {}
  const list = (info.downloads || []).filter(x => x && x.url)
  if (!list.length || !window.crdb || !window.crdb.updateDownload) {
    upd.value.stage = 'error'; upd.value.err = '没有下载地址'
    return
  }
  await runUpdate(list)
}

</script>

<template>
  <div class="guide-mask">
    <div v-if="mode === 'update'" class="guide-box">
      <div class="guide-title">发现新版本 {{ info.latest }}</div>
      <div class="guide-body">
        <div>当前版本 {{ info.current }}，有新版本可用。</div>
        <div v-if="info.notes" class="guide-notes">{{ info.notes }}</div>
        <div v-if="upd.stage === 'downloading'">
          <div>{{ upd.text }}</div>
          <div class="dl-bar"><div class="dl-bar-i" :style="{ width: upd.pct + '%' }"></div></div>
        </div>
        <div v-if="upd.stage === 'extracting'">{{ upd.text }}</div>
        <div v-if="upd.stage === 'error'" style="color: #c33">更新失败：{{ upd.err }}</div>
      </div>
      <div class="guide-actions">
        <button v-if="upd.stage === ''" class="gbtn" @click="emit('close')">取消</button>
        <button v-if="upd.stage === ''" class="gbtn primary" @click="goDownload">获取更新</button>
      </div>
    </div>

    <div v-else class="guide-box">
      <div class="guide-title">看起来你好像是第一次使用这个应用</div>
      <div class="guide-body">让我简短地为你引导一下。</div>
      <div class="guide-actions">
        <button class="gbtn primary" @click="emit('start-guide')">确定</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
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
.guide-notes {
  margin-top: 8px;
  max-height: 120px;
  overflow: auto;
  white-space: pre-wrap;
  color: #9aa0a8;
  font-size: 13px;
}
.guide-tip {
  margin-top: 8px;
  color: #9aa0a8;
  font-size: 13px;
  word-break: break-all;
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
</style>.dl-bar {
  margin-top: 6px;
  height: 6px;
  background: #2a2f38;
  border-radius: 3px;
  overflow: hidden;
}
.dl-bar-i {
  height: 100%;
  background: #2f7bd8;
  transition: width .2s;
}
