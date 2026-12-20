<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { useApp, updateTranslations, groupKeys } from '../store'
import { books } from '../content'
import { online, checkUpdate } from '../pwa'
import { durable } from '../storage'
import { busy, connected, disconnect, keyFromLink, status, sync, syncLink } from '../sync'
import { qrPath, scanQr } from '../qr'
const secret = ref('')
const entering = ref(false)
const keyInput = ref<HTMLInputElement>()
async function enterKey() {
  entering.value = true
  await nextTick()
  keyInput.value?.focus()
}
async function connect() {
  await sync(secret.value.trim())
  if (connected.value) {
    secret.value = ''
    entering.value = false
  }
}
const qr = ref<ReturnType<typeof qrPath> | null>(null)
const showQr = () => (qr.value = qr.value ? null : qrPath(syncLink()))
const video = ref<HTMLVideoElement>()
let scan: AbortController | null = null
const scanning = ref(false)
async function startScan() {
  scan = new AbortController()
  scanning.value = true
  try {
    const key = keyFromLink(await scanQr(video.value!, scan.signal))
    if (key) await sync(key)
    else a.notify('This QR code is not a Lernzimmer sync code')
  } catch (e) {
    if ((e as Error).name !== 'AbortError') a.notify('Camera unavailable')
  } finally {
    scanning.value = false
    scan = null
  }
}
const stopScan = () => scan?.abort()
onBeforeUnmount(stopScan)
const schemaUrl = 'https://lernzimmer-xi.vercel.app/api/openapi'
async function copySchemaLink() {
  try {
    await navigator.clipboard.writeText(schemaUrl)
    a.notify('OpenAPI link copied')
  } catch {
    window.prompt('Copy the OpenAPI link', schemaUrl)
  }
}
const themes = { system: 'System', light: 'Light', dark: 'Dark' } as const
const a = useApp(),
  code = ref(''),
  version = __VERSION__
function backup() {
  return JSON.stringify({ app: 'Lernzimmer', v: version, at: new Date().toISOString(), ...a.data })
}
function download() {
  const url = URL.createObjectURL(new Blob([backup()], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'Lernzimmer-progress-' + new Date().toISOString().slice(0, 10) + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
async function copy() {
  code.value = btoa(
    Array.from(new TextEncoder().encode(backup()), (c) => String.fromCharCode(c)).join(''),
  )
  try {
    await navigator.clipboard.writeText(code.value)
    a.notify('Code copied')
  } catch {
    a.notify('Copy the code from the text box')
  }
}
async function restore(file?: File) {
  try {
    const raw = file
      ? await file.text()
      : new TextDecoder().decode(Uint8Array.from(atob(code.value.trim()), (c) => c.charCodeAt(0)))
    const b = JSON.parse(raw)
    if (
      b?.app !== 'Lernzimmer' ||
      !b.read?.pos ||
      !b.read.seen ||
      !b.read.done ||
      !b.vprog ||
      !b.words ||
      !b.drills ||
      !Array.isArray(b.vset?.off) ||
      !b.set?.fs
    )
      throw Error()
    if (!confirm('Replace your current progress with this backup?')) return
    const { read, vprog, words, drills, set, vset } = b
    updateTranslations(words)
    vset.off = groupKeys(vset.off)
    vset.perLesson ??= 10
    a.data = { read, vprog, words, drills, set, vset, activeReader: null }
    a.notify('Progress restored')
  } catch {
    a.notify('Couldn’t read the backup')
  }
}
function upload(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files?.[0]) restore(input.files[0])
  input.value = ''
}
</script>
<template>
  <button class="back" data-act="closeSet" @click="a.settings = false">‹ Back</button>
  <h2>Settings</h2>
  <div class="card">
    <h3>Theme</h3>
    <div class="pills" role="group" aria-label="Theme">
      <button
        v-for="(label, mode) in themes"
        :key="mode"
        :data-mode="mode"
        :aria-pressed="(a.data.set.theme ?? 'system') === mode"
        :class="{ on: (a.data.set.theme ?? 'system') === mode }"
        @click="a.data.set.theme = mode"
      >
        {{ label }}
      </button>
    </div>
  </div>
  <div class="card">
    <h3>Reader text size</h3>
    <div class="pills">
      <button
        v-for="n in [16, 17, 18, 19, 20, 22, 24]"
        :key="n"
        :class="{ on: a.data.set.fs === n }"
        data-act="fs"
        :data-v="n"
        @click="a.data.set.fs = n"
      >
        {{ n }}
      </button>
    </div>
  </div>
  <div class="card">
    <h3>Sync</h3>
    <p class="small muted">
      Sync reading progress, saved words and practice across your devices. Theme and text size stay on
      this device.
    </p>
    <div v-if="!connected && !entering && !scanning" class="row">
      <button class="btn sm ghost" data-act="enterKey" @click="enterKey">Enter sync key</button>
      <button class="btn sm ghost" data-act="scan" :disabled="busy" @click="startScan">
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path
            d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"
          />
          <path d="M8 12h8" />
        </svg>
        Scan sync key
      </button>
    </div>
    <form v-if="!connected && entering" class="row keyrow" @submit.prevent="connect">
      <input
        ref="keyInput"
        v-model="secret"
        class="key"
        type="password"
        aria-label="Sync key"
        placeholder="Sync key"
        autocomplete="off"
        required
      />
      <button class="btn sm" :disabled="busy">Connect</button>
      <button type="button" class="btn sm ghost" @click="entering = false">Cancel</button>
    </form>
    <div v-show="scanning" class="scanner">
      <video ref="video" class="scan" playsinline muted></video>
      <p class="small muted">Point the camera at the QR code from Settings on your other device.</p>
      <button class="btn sm ghost" data-act="stopScan" @click="stopScan">Cancel</button>
    </div>
    <template v-if="connected">
      <div class="row">
        <button class="btn sm" :disabled="busy" @click="sync()">Sync now</button>
        <button class="btn sm ghost" data-act="qr" @click="showQr">
          {{ qr ? 'Hide QR code' : 'Share sync by QR code' }}
        </button>
        <button class="btn sm ghost" :disabled="busy" @click="disconnect">Disconnect</button>
      </div>
      <div v-if="qr" class="qr">
        <svg :viewBox="`0 0 ${qr.size} ${qr.size}`" role="img" aria-label="Sync QR code">
          <rect :width="qr.size" :height="qr.size" fill="#fff" />
          <path :d="qr.d" fill="#000" />
        </svg>
        <p class="small muted">
          On another device, open Settings › Sync › Scan sync key, or scan with the camera. Anyone with
          this code can read and change your progress.
        </p>
      </div>
    </template>
    <p v-if="status" role="status" class="small">{{ status }}</p>
  </div>
  <div class="card">
    <h3>Progress</h3>
    <p class="small">
      {{
        durable
          ? 'Your progress is saved in this browser.'
          : 'This browser can’t save your progress. Download a backup.'
      }}
    </p>
    <p v-if="!online" class="small muted">Back up your progress before replacing the app file.</p>
    <div class="row">
      <button class="btn sm" data-act="exportFile" @click="download">⬇ Download backup</button
      ><label class="btn sm ghost"
        >Restore backup<input
          type="file"
          accept=".json,application/json,text/plain"
          id="impFile"
          hidden
          @change="upload"
      /></label>
    </div>
    <details style="margin-top: 10px">
      <summary class="small">Use a backup code instead</summary>
      <div class="field">
        <textarea id="bk" v-model="code" rows="3" placeholder="Paste your backup code here"></textarea>
      </div>
      <div class="row">
        <button class="btn sm ghost" data-act="copyCode" @click="copy">Copy code</button
        ><button class="btn sm ghost" @click="restore()">Restore from code</button>
      </div>
    </details>
  </div>
  <div class="card">
    <h3>About</h3>
    <p class="small">
      Version {{ version }}. Texts: {{ books.length }}. Practice words: {{ a.cards.length }}.
    </p>
    <div class="row">
      <a class="btn sm ghost" :href="schemaUrl" target="_blank" rel="noopener noreferrer"
        >OpenAPI schema</a
      >
      <button class="btn sm ghost" @click="copySchemaLink">Copy OpenAPI schema link</button>
    </div>
    <template v-if="online"
      ><p class="small muted">
        The app checks for updates when online. Your progress stays on this device.
      </p>
      <div class="row">
        <button class="btn sm ghost" @click="checkUpdate">Check for updates</button>
      </div></template
    >
  </div>
</template>
