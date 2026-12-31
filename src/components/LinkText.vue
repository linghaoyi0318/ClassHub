<script setup>
import { computed } from 'vue'
const props = defineProps({
  text: { type: String, default: '' }
})
// 拆成片段：{ t: 'text' } 或 { t: 'url', href }
const parts = computed(() => {
  const s = props.text || ''
  const out = []
  const re = /(https?:\/\/[^\s\u3000，。；、）】」』\)\]]+)/g
  let last = 0
  let m
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) })
    out.push({ t: 'url', v: m[1], href: m[1] })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) })
  return out
})
function open(u) {
  try { window.open(u, '_blank') } catch (e) { /* ignore */ }
}
</script>
<template>
  <span>
    <template v-for="(p, i) in parts" :key="i">
      <span v-if="p.t === 'text'">{{ p.v }}</span>
      <span v-else class="crdb-link" @click="open(p.href)">{{ p.v }}</span>
    </template>
  </span>
</template>
<style scoped>
.crdb-link {
  color: var(--crdb-accent, #4aa8ff);
  text-decoration: underline;
  cursor: pointer;
  word-break: break-all;
}
</style>
