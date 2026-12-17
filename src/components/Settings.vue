<script setup lang="ts">
import { ref } from 'vue'
import { useApp } from '../store'
import { books } from '../content'
import { online, checkUpdate } from '../pwa'
import { durable } from '../storage'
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
    a.notify('Код скопирован')
  } catch {
    a.notify('Скопируй код из поля')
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
    if (!confirm('Заменить текущий прогресс данными из копии?')) return
    const { read, vprog, words, drills, set, vset } = b
    a.data = { read, vprog, words, drills, set, vset, activeReader: null }
    a.notify('Прогресс загружен')
  } catch {
    a.notify('Не удалось прочитать копию')
  }
}
function upload(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files?.[0]) restore(input.files[0])
  input.value = ''
}
</script>
<template>
  <button class="back" data-act="closeSet" @click="a.settings = false">‹ Назад</button>
  <h2>Настройки</h2>
  <div class="card">
    <h3>Размер текста в читалке</h3>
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
    <h3>Прогресс</h3>
    <p class="small">
      {{
        durable
          ? 'Прогресс сохраняется в этом браузере.'
          : 'Браузер не даёт сохранить прогресс. Скачай резервную копию.'
      }}
    </p>
    <p v-if="!online" class="small muted">
      Перед заменой файла новой версией на всякий случай сохрани копию прогресса.
    </p>
    <div class="row">
      <button class="btn sm" data-act="exportFile" @click="download">⬇ Сохранить копию</button
      ><label class="btn sm ghost"
        >Загрузить копию<input
          type="file"
          accept=".json,application/json,text/plain"
          id="impFile"
          hidden
          @change="upload"
      /></label>
    </div>
    <details style="margin-top: 10px">
      <summary class="small">Через текст (если файл не скачивается)</summary>
      <div class="field">
        <textarea id="bk" v-model="code" rows="3" placeholder="Сюда можно вставить код копии"></textarea>
      </div>
      <div class="row">
        <button class="btn sm ghost" data-act="copyCode" @click="copy">Скопировать код</button
        ><button class="btn sm ghost" @click="restore()">Загрузить из кода</button>
      </div>
    </details>
  </div>
  <div class="card">
    <h3>О приложении</h3>
    <p class="small">
      Версия от {{ version }}. Текстов: {{ books.length }}. Слов в тренажёре: {{ a.cards.length }}.
    </p>
    <template v-if="online"
      ><p class="small muted">
        При подключении к интернету приложение проверяет обновления. Прогресс хранится на этом
        устройстве.
      </p>
      <div class="row">
        <button class="btn sm ghost" @click="checkUpdate">Проверить обновление</button>
      </div></template
    >
    <p v-else class="small muted">
      Для обновления замени <b>Deutsch.html</b> новым файлом с тем же именем.
    </p>
  </div>
</template>
