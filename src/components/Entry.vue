<script setup lang="ts">
import { ref, onMounted } from 'vue'
const { labels } = defineProps<{ labels: string[] }>()
const emit = defineEmits<{ answer: [string[]]; skip: [] }>()
const values = ref(labels.map(() => ''))
const fields = ref<HTMLInputElement[]>([])
let selected = 0
onMounted(() => {
  if (!('ontouchstart' in window)) fields.value[0].focus()
})
function insert(key: string) {
  const input = fields.value[selected]
  input.setRangeText(key, input.selectionStart ?? 0, input.selectionEnd ?? 0, 'end')
  values.value[selected] = input.value
  input.focus()
}
</script>
<template>
  <div class="entry">
    <input
      ref="fields"
      v-for="(label, i) in labels"
      :key="label"
      :id="labels.length === 1 ? 'ans' : 'vf' + i"
      v-model="values[i]"
      :placeholder="label"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      @focus="selected = i"
      @keydown.enter.prevent="i + 1 < labels.length ? fields[i + 1].focus() : emit('answer', values)"
    />
    <div class="keys">
      <button v-for="key in ['ä', 'ö', 'ü', 'ß']" :key="key" @mousedown.prevent @click="insert(key)">
        {{ key }}
      </button>
    </div>
    <div class="row">
      <button class="btn" data-act="check" style="flex: 1" @click="emit('answer', values)">
        Проверить</button
      ><button class="btn ghost" data-act="dunno" @click="emit('skip')">Не знаю</button>
    </div>
  </div>
</template>
