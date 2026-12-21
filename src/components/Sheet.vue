<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useApp } from '../store'
import { bare, canSpeak, speak } from '../utils'
import Links from './Links.vue'
import German from './German.vue'
const a = useApp()
const s = computed(() => a.sheet)
const inside = ref<HTMLElement>()
const added = computed(() => a.cards.some((c) => c.de === s.value?.de))
const phrases = computed(() =>
  s.value?.sentence?.ph.filter(
    ([de]) =>
      s.value?.whole ||
      de
        .toLowerCase()
        .split(/[\s…]+/)
        .includes(s.value?.word?.toLowerCase() || ''),
  ),
)
function whole() {
  if (s.value)
    a.sheet = {
      ...s.value,
      whole: true,
      target: s.value.target?.closest<HTMLElement>('.s, .cs') ?? undefined,
    }
}
watch(
  s,
  (value, old) => {
    old?.target?.classList.remove('on', 'son')
    if (!value) {
      document.body.style.paddingBottom = ''
      return
    }
    value.target?.classList.add(value.whole ? 'son' : 'on')
    const box = inside.value!
    box.scrollTop = 0
    const height = box.offsetHeight + 16
    document.body.style.paddingBottom = height + 20 + 'px'
    const r = value.target?.getBoundingClientRect(),
      lim = window.innerHeight - height - 24
    if (r && r.bottom > lim) window.scrollBy({ top: r.bottom - lim + 12, behavior: 'smooth' })
    else if (r && r.top < 80) window.scrollBy({ top: r.top - 100, behavior: 'smooth' })
  },
  { flush: 'post' },
)
</script>
<template>
  <div class="sheet" id="sheet" :class="{ on: s }">
    <div ref="inside" class="in" id="sheetIn">
      <template v-if="s">
        <button class="x" data-act="closeSheet" @click="a.sheet = null">✕</button>
        <template v-if="s.whole && s.sentence"
          ><div class="de">{{ s.sentence.de }}</div>
          <div class="ru">{{ s.sentence.ru }}</div></template
        >
        <template v-else>
          <div v-if="!s.word" class="small muted" style="font-weight: 600; text-transform: uppercase">
            {{ s.src }}
          </div>
          <div class="wd"><German :text="s.word || s.de" /></div>
          <div class="lm" v-if="s.word && s.de.toLowerCase() !== s.word.toLowerCase()">→ {{ s.de }}</div>
          <div class="forms" v-if="s.f">{{ s.f }}</div>
          <div class="ru">{{ s.ru }}</div>
          <div v-if="s.u" class="usage"><German :text="s.u" /></div>
          <div v-if="!s.sentence && s.ex" class="ph exs">{{ s.ex }}</div></template
        >
        <div v-for="[de, ru] in phrases" :key="de" class="ph">
          <b>{{ de }}</b> — {{ ru }}
        </div>
        <div class="acts">
          <button
            v-if="canSpeak"
            class="btn sm ghost"
            @click="speak(s.whole ? s.sentence!.de : s.word || s.de)"
          >
            Listen
          </button>
          <template v-if="!s.whole">
            <button v-if="s.sentence" data-act="sent" class="btn sm ghost" @click="whole">
              Full sentence
            </button>
            <button
              class="btn sm"
              :data-act="s.word ? 'addGloss' : 'addDict'"
              :class="{ ghost: added }"
              @click="!added && a.add(s) && a.notify('Added to My words')"
            >
              {{ added ? 'Already saved' : 'Add to My words' }}
            </button>
          </template>
        </div>
        <Links v-if="s.whole && s.sentence" :query="s.sentence.de" sentence />
        <Links v-else :query="bare(s.de)" />
      </template>
    </div>
  </div>
</template>
