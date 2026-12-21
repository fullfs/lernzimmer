<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { Choice } from '../content'
import { answerOf, choose, refreshChoices, statusOf, type Status } from '../choices'
import { refreshLibrary } from '../library'
import { connected } from '../sync'
import { Tokens } from './Tokens'
import { useApp } from '../store'
const { chapter, choice, continued } = defineProps<{
  chapter: string
  choice: Choice
  // The chapter goes on after this choice.
  continued: boolean
}>()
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
// Under an answered blocking choice: the chapter's waiting text, then the writer's
// progress messages, until the continuation arrives with the final message.
const status = computed<Status | undefined>(() => {
  if (!answer.value || !choice.blocks) return undefined
  // The final message comes in the same revision as the continuation.
  if (continued) return choice.result
  const s = statusOf(chapter, choice.id)
  return (
    s ?? {
      de: choice.waiting?.de ?? '',
      en: choice.waiting?.en ?? 'The story is being written…',
      state: 'working',
    }
  )
})
// Until the continuation arrives, look for news while the page is visible.
const watching = computed(() => !!answer.value && !!choice.blocks && !continued)
let timer = 0
// A hidden page (another tab, minimised, locked phone) sends nothing.
function poll() {
  if (document.hidden) return
  void refreshChoices()
  void refreshLibrary(a)
}
// Back on the page: check at once rather than at the next tick.
function visible() {
  if (watching.value && !document.hidden) void refreshChoices()
}
document.addEventListener('visibilitychange', visible)
watch(
  watching,
  (on) => {
    clearInterval(timer)
    if (on) timer = window.setInterval(poll, 10000)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', visible)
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
    <!-- Tap a word for its translation, as in the story. -->
    <p class="choice-q" lang="de">
      <span class="cs" :data-de="choice.de" :data-en="choice.en"><Tokens :text="choice.de" /></span>
    </p>
    <p v-if="answer" class="choice-a" lang="de">
      <span class="cs" :data-de="answer.de" :data-en="answer.en"><Tokens :text="answer.de" /></span>
    </p>
    <button v-else-if="connected" class="btn" data-act="choose" @click.stop="open">Make a choice</button>
    <p v-else class="small muted">
      Choices are saved with sync.
      <button class="linkbtn" data-act="choiceSettings" @click.stop="a.settings = true">
        Connect sync in Settings</button
      >.
    </p>
    <div v-if="status" class="choice-status" :class="status.state" role="status" aria-live="polite">
      <span class="choice-icon" aria-hidden="true">{{
        status.state === 'success' ? '✓' : status.state === 'failure' ? '✕' : ''
      }}</span>
      <span class="choice-msg">
        <span v-if="status.de" class="cs" lang="de" :data-de="status.de" :data-en="status.en"
          ><Tokens :text="status.de"
        /></span>
        <span v-else class="small muted">{{ status.en }}</span>
      </span>
    </div>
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
