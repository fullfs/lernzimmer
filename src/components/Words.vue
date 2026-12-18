<script setup lang="ts">
import { computed, ref } from 'vue'
import { useApp, lessons } from '../store'
import { useLesson } from '../lesson'
import { speak, canSpeak } from '../utils'
import German from './German.vue'
import Entry from './Entry.vue'
const a = useApp()
const { session: s, st, config: v, left, due, fresh, start, reveal, answer } = useLesson()
// Skips the answer and counts the card as known. A new word is still checked later in the other direction.
function know() {
  reveal()
  answer('yes')
}
const cur = computed(() => s.value?.cur)
const known = computed(() => a.cards.filter((c) => st(c)?.[0] >= 3).length)
const hard = computed(() =>
  a.cards
    .filter((c) => st(c)?.[2] >= 2)
    .sort((a, b) => st(b)[2] - st(a)[2])
    .slice(0, 8),
)
const groups = computed(() =>
  [...new Set(a.cards.map((c) => c.l))]
    .sort((a, b) => a - b)
    .map((l) => {
      const cards = a.cards.filter((c) => c.l === l)
      return { l, percent: (cards.filter(st).length * 100) / cards.length }
    }),
)
const mine = computed(() => Object.entries(a.data.words).reverse())
const de = ref(''),
  ru = ref(''),
  ex = ref('')
function add() {
  if (a.add({ de: de.value, ru: ru.value, ex: ex.value, src: 'Added manually' })) {
    de.value = ru.value = ex.value = ''
    a.notify('Word added')
  }
}
function remove(id: string) {
  if (confirm('Remove this word from My words?')) a.remove(id)
}
function toggle(l: number) {
  v.value.off = v.value.off.includes(l) ? v.value.off.filter((x) => x !== l) : v.value.off.concat(l)
}
const pos: Record<string, string> = {
  n: 'noun',
  v: 'verb',
  a: 'adjective',
  d: 'adverb',
  p: 'phrase',
  x: 'function word',
}
const options = [
  ['perDay', 'New words per day', [5, 10, 15, 20, 30]],
  ['len', 'Cards per lesson', [10, 20, 30]],
] as const
const rates = [
  ['no', 'Forgot'],
  ['mid', 'Hard'],
  ['yes', 'Got it'],
] as const
</script>
<template>
  <div>
    <template v-if="!a.inLesson || !s">
      <h2>Words</h2>
      <div class="card">
        <div class="counts">
          <div class="c">
            <b>{{ due.length }}</b
            ><span>to review</span>
          </div>
          <div class="c">
            <b>{{ Math.min(left, fresh.length) }}</b
            ><span>new</span>
          </div>
          <div class="c">
            <b>{{ known }}</b
            ><span>learned</span>
          </div>
        </div>
        <div class="row" style="margin-top: 12px">
          <button
            class="btn"
            data-act="startS"
            :disabled="!due.length && (!left || !fresh.length)"
            @click="start()"
          >
            Start lesson</button
          ><button v-if="!left && fresh.length" class="btn ghost" @click="start(5)">+5 new</button>
        </div>
        <p class="small muted" style="margin: 10px 0 0">
          Each lesson has up to {{ v.len }} cards from your selected groups. First you learn to recognize
          German words. Later you recall them from their English translations.
        </p>
      </div>
      <div class="card" v-if="hard.length">
        <h3>Difficult words</h3>
        <ul class="hard">
          <li v-for="c in hard" :key="c.id">
            <span><German :text="c.de" /></span><span class="ru">{{ c.ru }}</span>
          </li>
        </ul>
      </div>
      <div class="card">
        <details data-det="mine">
          <summary>My words ({{ mine.length }})</summary>
          <div class="field" style="margin-top: 10px">
            <input
              id="nwDe"
              v-model="de"
              placeholder="German word, e.g. die Brücke"
              autocapitalize="off"
            /><input id="nwRu" v-model="ru" placeholder="English translation" /><input
              id="nwEx"
              v-model="ex"
              placeholder="Example (optional)"
            />
          </div>
          <button class="btn sm" data-act="addMine" @click="add">Add</button>
          <ul class="wl" style="margin-top: 8px">
            <li v-for="[id, w] in mine" :key="id">
              <span class="de"
                ><German :text="w.de" /><span class="ru">{{ w.ru }}</span></span
              ><button class="star on" aria-label="Remove" @click="remove(id)">×</button>
            </li>
          </ul>
        </details>
      </div>
      <div class="card">
        <details data-det="groups">
          <summary>Word groups</summary>
          <p class="small muted">
            Disabled groups are excluded from lessons and from gender and plural drills.
          </p>
          <div class="lesson" v-for="{ l, percent } in groups" :key="l">
            <span class="nm"
              ><small>{{ l === 60 ? '' : 'L' + l }}</small
              >{{ lessons[l] }}
              <div class="bar"><i :style="{ width: percent + '%' }" /></div></span
            ><button
              class="tog"
              :class="{ on: !v.off.includes(l) }"
              :aria-label="lessons[l]"
              @click="toggle(l)"
            />
          </div>
        </details>
      </div>
      <div class="card">
        <details data-det="vset">
          <summary>Lesson settings</summary>
          <div class="opt" v-for="[key, title, values] in options" :key="key">
            <span>{{ title }}</span>
            <div class="pills">
              <button v-for="n in values" :key="n" :class="{ on: v[key] === n }" @click="v[key] = n">
                {{ n }}
              </button>
            </div>
          </div>
          <div class="opt">
            <span>Type the German word</span
            ><button class="tog" :class="{ on: v.typing }" @click="v.typing = !v.typing" />
          </div>
          <div class="opt">
            <span>New word order</span>
            <div class="pills">
              <button
                v-for="(label, key) in { rand: 'Random', ord: 'In order' }"
                :key="key"
                :class="{ on: v.mix === key }"
                @click="v.mix = key"
              >
                {{ label }}
              </button>
            </div>
          </div>
        </details>
      </div></template
    >
    <template v-else-if="cur">
      <div class="prog">
        <button class="back" data-act="endS" @click="a.inLesson = false">✕</button>
        <div class="bar"><i :style="{ width: Math.min(100, (s.done * 100) / s.limit) + '%' }" /></div>
        <span>{{ s.done }}/{{ s.limit }}</span>
      </div>
      <div class="tcard">
        <div class="tags">
          <span class="chip new" v-if="!st(cur) && !s.retry">new</span
          ><span class="chip">{{ lessons[cur.l] }}</span
          ><span class="chip">{{ pos[cur.p] }}</span
          ><span v-if="s.retry" class="chip">retry</span>
        </div>
        <template v-if="s.mode === 'de'"
          ><div class="prompt de"><German :text="cur.de" /></div>
          <div class="forms" v-if="cur.f && !s.back">{{ cur.f }}</div></template
        >
        <template v-else
          ><div class="prompt">{{ cur.ru }}</div>
          <div class="hintline" v-if="s.syn">“{{ s.syn }}” also fits. Try another word.</div></template
        >
        <template v-if="!s.back"
          ><Entry
            v-if="s.mode === 'ru' && v.typing && cur.p !== 'p'"
            :key="s.syn"
            :labels="['Type in German…']"
            @answer="reveal($event[0])"
            @skip="reveal('—')"
          />
          <div v-else class="entry">
            <p class="ask">
              {{ s.mode === 'de' ? 'Do you know what it means?' : 'Do you know the German word?' }}
            </p>
            <button class="btn ghost" data-act="know" @click="know()">I know</button>
            <button class="btn" data-act="show" @click="reveal()">Show answer</button>
          </div></template
        >
        <template v-else
          ><div class="ans">
            <div v-if="s.result" class="verdict" :class="s.result">
              {{
                s.result === 'ok'
                  ? 'Correct!'
                  : s.result === 'half'
                    ? 'Almost! Check the article.'
                    : 'Your answer: '
              }}<s v-if="s.result === 'bad'">{{ s.typed }}</s>
            </div>
            <div class="big" v-if="s.mode === 'ru'"><German :text="cur.de" /></div>
            <div v-else class="ruback" style="font-size: 1.25rem; font-weight: 600">{{ cur.ru }}</div>
            <div v-if="cur.f || cur.pl" class="forms">
              {{ [cur.f, cur.pl ? 'pl. ' + cur.pl : ''].filter(Boolean).join(' · ') }}
            </div>
            <div v-if="cur.ex" class="exs">{{ cur.ex }}</div>
            <div v-if="canSpeak">
              <button class="btn sm ghost" @click="speak(cur.de)">Listen</button>
            </div>
          </div>
          <div class="rate">
            <button
              v-for="[key, label] in rates"
              :key="key"
              :class="key"
              data-act="rate"
              :data-r="key"
              @click="answer(key)"
            >
              {{ label }}
            </button>
          </div></template
        >
      </div>
    </template>
    <div class="card end" v-else>
      <h2 style="margin: 6px 0">Gut gemacht!</h2>
      <p>
        New words: <b>{{ s.stats.nw }}</b> · reviewed: <b>{{ s.stats.rev }}</b
        ><template v-if="s.stats.no">
          · forgotten: <b>{{ s.stats.no }}</b></template
        >
      </p>
      <div class="row" style="justify-content: center">
        <button class="btn" @click="start()">Another lesson</button
        ><button class="btn ghost" @click="a.inLesson = false">Done</button>
      </div>
    </div>
  </div>
</template>
