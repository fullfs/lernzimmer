<script setup lang="ts">
import { Tokens } from './Tokens'
import type { Sentence } from '../content'
const { indices, sents } = defineProps<{ indices: number[]; sents: Sentence[] }>()
function rows(s: Sentence) {
  return s.de.split(' — ').map((line) => {
    const cut = s.panel === 'caution' ? -1 : line.indexOf(': ')
    const value = line.slice(cut + 2)
    return {
      line,
      label: cut > 0 ? line.slice(0, cut) : '',
      value,
      percent: value.match(/^(100|[0-9]{1,2})\s*%$/)?.[1],
    }
  })
}
</script>
<template>
  <div
    class="system-panel"
    :class="{
      danger: sents[indices[0]].panel === 'alert',
      'prompt-panel': indices.some((i) => sents[i].panel === 'choice'),
    }"
  >
    <span v-for="i in indices" :key="i" class="s" :class="sents[i].panel" :data-i="i">
      <template v-for="row in rows(sents[i])" :key="row.line">
        <span v-if="row.label" class="reading"
          ><span><Tokens :text="row.label" /></span><strong><Tokens :text="row.value" /></strong
          ><span v-if="row.percent" class="meter" aria-hidden="true"
            ><span :style="{ width: row.percent + '%' }" /></span
        ></span>
        <Tokens v-else :text="row.line" /> </template
    ></span>
  </div>
</template>
