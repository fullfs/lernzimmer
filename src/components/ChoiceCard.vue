<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { Choice } from '../content'
import { answerOf, choose } from '../choices'
import { connected } from '../sync'
import { useApp } from '../store'
const { chapter, choice } = defineProps<{ chapter: string; choice: Choice }>()
const a = useApp()
const dialog = ref<HTMLDialogElement>()
// Two steps: pick an option, then confirm it. The answer is final.
const picked = ref<Choice['options'][number] | null>(null)
const busy = ref(false)
const error = ref('')
const answer = computed(() => {
  const id = answerOf(chapter, choice.id)
  return id ? (choice.options.find((o) => o.id === id) ?? { id, de: id, en: '' }) : undefined
})
async function open() {
  picked.value = null
  error.value = ''
  dialog.value!.showModal()
  await nextTick()
  dialog.value!.querySelector<HTMLElement>('.option')?.focus()
}
function close() {
  if (!busy.value) dialog.value!.close()
}
async function confirm() {
  busy.value = true
  error.value = ''
  const result = await choose(chapter, choice.id, picked.value!.id)
  busy.value = false
  if (result === 'error') {
    error.value = 'Could not save your choice. Check your connection and try again.'
    return
  }
  dialog.value!.close()
  a.notify(result === 'ok' ? 'Choice saved' : 'This choice was already made on another device')
}
</script>
<template>
  <section class="choice-card" :class="{ made: answer }" :data-choice="choice.id">
    <div class="choice-head">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6 3v6a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v4M18 3v6M6 21v-4" />
        <path d="m3 6 3-3 3 3M15 6l3-3 3 3" />
      </svg>
      <span>{{
        answer
          ? 'Your choice'
          : choice.blocks
            ? 'The story waits for your choice'
            : 'Your choice shapes the story'
      }}</span>
    </div>
    <p class="choice-q" lang="de">{{ choice.de }}</p>
    <p v-if="answer" class="choice-a" lang="de">{{ answer.de }}</p>
    <button v-else-if="connected" class="btn" data-act="choose" @click.stop="open">Make a choice</button>
    <p v-else class="small muted">
      Choices are saved with sync.
      <button class="linkbtn" data-act="choiceSettings" @click.stop="a.settings = true">
        Connect sync in Settings</button
      >.
    </p>
    <dialog ref="dialog" class="choice-dialog" @click.self="close" @cancel.prevent="close">
      <div class="choice-body">
        <template v-if="!picked">
          <p class="choice-q" lang="de">{{ choice.de }}</p>
          <p class="small muted">{{ choice.en }}</p>
          <div class="choice-options">
            <button
              v-for="o in choice.options"
              :key="o.id"
              class="option"
              :data-option="o.id"
              @click="picked = o"
            >
              <span lang="de">{{ o.de }}</span>
              <span class="small muted">{{ o.en }}</span>
            </button>
          </div>
          <div class="row end">
            <button class="btn ghost" @click="close">Cancel</button>
          </div>
        </template>
        <template v-else>
          <p class="small muted">Confirm your choice</p>
          <div class="option chosen">
            <span lang="de">{{ picked.de }}</span>
            <span class="small muted">{{ picked.en }}</span>
          </div>
          <p class="small">
            You can choose only once, on all your synced devices.
            {{
              choice.blocks
                ? 'The story continues from your choice.'
                : 'This chapter stays the same; the next chapters will follow your choice.'
            }}
          </p>
          <p v-if="error" class="small choice-error" role="alert">{{ error }}</p>
          <div class="row end">
            <button class="btn ghost" :disabled="busy" @click="picked = null">Back</button>
            <button class="btn" data-act="confirmChoice" :disabled="busy" @click="confirm">
              {{ busy ? 'Saving…' : 'Confirm' }}
            </button>
          </div>
        </template>
      </div>
    </dialog>
  </section>
</template>
