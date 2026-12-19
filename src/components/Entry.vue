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
// Enter that picks a letter from the macOS accent menu (or any IME) must not submit.
// Safari ends the composition just before that keydown, so a short grace period covers it.
let composedAt = 0
const composed = () => (composedAt = performance.now())
function enter(e: KeyboardEvent, i: number) {
  if (e.isComposing || e.keyCode === 229 || performance.now() - composedAt < 100) return
  e.preventDefault()
  if (i + 1 < labels.length) fields.value[i + 1].focus()
  else emit('answer', values.value)
}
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
      @keydown.enter="enter($event, i)"
      @compositionend="composed"
    />
    <div class="keys">
      <button v-for="key in ['ä', 'ö', 'ü', 'ß']" :key="key" @mousedown.prevent @click="insert(key)">
        {{ key }}
      </button>
    </div>
    <!-- With extra actions in the slot, Check gets its own line and the rest share one below. -->
    <template v-if="$slots.default">
      <button class="btn" data-act="check" @click="emit('answer', values)">Check</button>
      <div class="more">
        <button class="btn ghost sm" data-act="dunno" @click="emit('skip')">I don’t know</button><slot />
      </div>
    </template>
    <div v-else class="row">
      <button class="btn" data-act="check" style="flex: 1" @click="emit('answer', values)">Check</button
      ><button class="btn ghost" data-act="dunno" @click="emit('skip')">I don’t know</button>
    </div>
  </div>
</template>
