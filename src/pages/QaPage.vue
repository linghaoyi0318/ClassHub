<script setup>
import { computed, inject } from 'vue'

const { data } = inject('crdb')
const list = computed(() => data.value?.faq || [])
</script>

<template>
  <div>
    <div class="text-[21px] mb-2">
      {{ data?.ui_text?.page_qa_title || '问答' }}
    </div>
    <div style="height: 1px; background: var(--crdb-line)"></div>
    <div v-if="!list.length" class="text-[21px] py-4" style="color: var(--crdb-dim)">
      还没有内容
    </div>
    <div v-for="(it, i) in list" :key="i" class="py-3">
      <div class="text-[21px]">{{ i + 1 }}. {{ it.q }}</div>
      <div class="text-[21px] mt-1 leading-relaxed whitespace-pre-wrap"
           style="color: var(--crdb-text); padding-left: 22px">{{ it.a }}</div>
    </div>
  </div>
</template>