<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useApp, lessons } from '../store'
import { book } from '../content'
import { useLesson, status, clue, type Status } from '../lesson'
import { speak, canSpeak } from '../utils'
import German from './German.vue'
import Entry from './Entry.vue'
const a = useApp()
const {
  session: s,
  st,
  missed,
  config: v,
  due,
  fresh,
  start,
  reveal,
  answer,
  later,
  replace,
  met,
  pick,
  typed,
} = useLesson()
const cur = computed(() => s.value?.cur)
// A tapped option is only chosen; Check answers with it.
const chosen = ref('')
watch(cur, () => (chosen.value = ''))
// Every word practised at least once, most recent first.
const practised = computed(() =>
  a.cards
    .filter((c) => st(c))
    .map((c) => ({ card: c, status: status(st(c))! }))
    .sort((x, y) => (st(y.card)[4] ?? 0) - (st(x.card)[4] ?? 0)),
)
const labels: Record<Status, string> = { learned: 'Learned', progress: 'In progress', hard: 'Difficult' }
const filter = toRef(a, 'wordsFilter')
const shown = computed(() =>
  filter.value === 'all' ? practised.value : practised.value.filter((w) => w.status === filter.value),
)
const count = (f: Status | 'all') =>
  f === 'all' ? practised.value.length : practised.value.filter((w) => w.status === f).length
// My words and Difficult words are always listed. A chapter appears only while it is left out.
const size = (g: string) => a.cards.filter((c) => c.g === g).length
const words = (n: number) => n + (n === 1 ? ' word' : ' words')
const groups = computed(() => [
  { key: 'mine', title: 'My words', sub: '', n: size('mine') },
  { key: 'hard', title: 'Difficult words', sub: '', n: count('hard') },
  ...v.value.off
    .map((g) => book(g))
    .filter((b) => !!b)
    .map((b) => ({ key: b.id, title: b.title, sub: b.series + ' ' + b.num, n: size(b.id) })),
])
// Chapters with words that can still be left out, grouped by story.
const choices = computed(() => {
  const list = [...new Set(a.cards.map((c) => c.g))]
    .map((g) => book(g))
    .filter((b) => !!b && !v.value.off.includes(b.id))
    .map((b) => b!)
  return [...new Set(list.map((b) => b.series))].map((series) => ({
    series,
    chapters: list.filter((b) => b.series === series).sort((x, y) => x.num - y.num),
  }))
})
function leaveOut(e: Event) {
  const select = e.target as HTMLSelectElement
  if (select.value) v.value.off = v.value.off.concat(select.value)
  select.value = ''
}
const groupName = (c: { g: string; l: number }) =>
  c.g === 'mine' ? 'My words' : (book(c.g)?.title ?? lessons[c.l])
const views = [
  ['lessons', 'Lessons'],
  ['practised', 'Practised'],
  ['mine', 'My words'],
] as const
const view = toRef(a, 'wordsView')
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
function toggle(g: string) {
  v.value.off = v.value.off.includes(g) ? v.value.off.filter((x) => x !== g) : v.value.off.concat(g)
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
  ['perLesson', 'New words per lesson', [3, 5, 10, 15, 20]],
  ['len', 'Cards per lesson', [10, 20, 30]],
] as const
</script>
<template>
  <div>
    <template v-if="!a.inLesson || !s">
      <h2>Words</h2>
      <div class="wtabs" role="tablist">
        <button
          v-for="[key, label] in views"
          :key="key"
          role="tab"
          :data-wt="key"
          :aria-selected="view === key"
          :class="{ on: view === key }"
          @click="view = key"
        >
          {{ label }}
        </button>
      </div>
      <div class="card" v-if="view === 'lessons'">
        <div class="counts">
          <template v-for="f in ['hard', 'due', 'progress', 'learned'] as const" :key="f">
            <div v-if="f === 'due'" class="c t-due">
              <b>{{ due.length }}</b
              ><span>due today</span>
            </div>
            <button
              v-else
              class="c"
              :class="'t-' + f"
              :data-count="f"
              @click="((filter = f), (view = 'practised'))"
            >
              <b>{{ count(f) }}</b
              ><span>{{ labels[f].toLowerCase() }}</span>
            </button>
          </template>
        </div>
      </div>
      <div class="card" v-if="view === 'practised'">
        <p v-if="!practised.length" class="small muted" style="margin-top: 0">
          Words you answer in lessons appear here.
        </p>
        <p class="small muted" style="margin-top: 0">
          A word is learned after three right answers in a row and difficult after three wrong ones.
        </p>
        <div class="pills">
          <button
            v-for="f in ['all', 'learned', 'progress', 'hard'] as const"
            :key="f"
            :data-f="f"
            :class="{ on: filter === f }"
            @click="filter = f"
          >
            {{ f === 'all' ? 'All' : labels[f] }} {{ count(f) }}
          </button>
        </div>
        <ul class="wl practised">
          <li v-for="{ card, status: state } in shown" :key="card.id">
            <span class="de"
              ><German :text="card.de" /><span class="ru">{{ card.ru }}</span></span
            ><span class="chip" :class="state">{{ labels[state] }}</span>
          </li>
        </ul>
      </div>
      <div class="card" v-if="view === 'mine'">
        <h3>Add a word</h3>
        <div class="addw">
          <label
            ><span>German</span
            ><input id="nwDe" v-model="de" placeholder="die Brücke" autocapitalize="off" /></label
          ><label><span>English</span><input id="nwRu" v-model="ru" placeholder="bridge" /></label
          ><label class="wide"
            ><span>Example <i>optional</i></span
            ><input id="nwEx" v-model="ex" placeholder="Die Brücke ist sehr alt."
          /></label>
          <button class="btn wide" data-act="addMine" :disabled="!de.trim() || !ru.trim()" @click="add">
            Add word
          </button>
        </div>
      </div>
      <div class="card" v-if="view === 'mine'">
        <h3>
          My words <span class="total">{{ mine.length }}</span>
        </h3>
        <p v-if="!mine.length" class="small muted">
          Words you add here or save while reading appear in this list.
        </p>
        <ul class="wl">
          <li v-for="[id, w] in mine" :key="id">
            <span class="de"
              ><German :text="w.de" /><span class="ru">{{ w.ru }}</span></span
            ><button class="star on" aria-label="Remove" @click="remove(id)">×</button>
          </li>
        </ul>
      </div>
      <div class="card" v-if="view === 'lessons'">
        <h3>Lesson settings</h3>
        <div class="row" style="margin-top: 12px">
          <button
            class="btn"
            style="flex: 1"
            data-act="startS"
            :disabled="!due.length && !fresh.length"
            @click="start()"
          >
            Start lesson
          </button>
        </div>
        <p class="small muted" style="margin: 10px 0 16px">
          Each lesson has up to {{ v.len }} answers from your selected groups, with up to
          {{ v.perLesson }} new words. A new word, or one you got wrong last time, is shown with its
          translation first and asked four cards later.
        </p>
        <div class="opt">
          <span>Type the German word</span
          ><button class="tog" :class="{ on: v.typing }" @click="v.typing = !v.typing" />
        </div>
        <div class="opt" v-for="[key, title, values] in options" :key="key">
          <span>{{ title }}</span>
          <div class="pills">
            <button v-for="n in values" :key="n" :class="{ on: v[key] === n }" @click="v[key] = n">
              {{ n }}
            </button>
          </div>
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
      </div>
      <div class="card" v-if="view === 'lessons'">
        <h3>Skip in lessons</h3>
        <p class="small muted" style="margin-top: 0">
          All words are in your lessons. Turn a switch on to skip those words in lessons and in the
          gender and plural drills.
        </p>
        <div class="lesson" v-for="{ key, title, sub, n } in groups" :key="key" :data-g="key">
          <span class="nm"
            ><small v-if="sub">{{ sub }}</small>
            <span class="gt">{{ title }}</span>
            <small>{{ words(n) }}</small></span
          >
          <button
            class="tog"
            :class="{ on: v.off.includes(key) }"
            :aria-label="'Skip ' + title"
            @click="toggle(key)"
          />
        </div>
        <select v-if="choices.length" class="leave" data-act="leaveOut" @change="leaveOut">
          <option value="">+ Skip a chapter…</option>
          <optgroup v-for="{ series, chapters } in choices" :key="series" :label="series">
            <option v-for="b in chapters" :key="b.id" :value="b.id">{{ b.num }} · {{ b.title }}</option>
          </optgroup>
        </select>
      </div></template
    >
    <template v-else>
      <!-- Stays on the summary screen too. -->
      <div class="prog">
        <button class="back" data-act="endS" @click="a.inLesson = false">✕</button>
        <div class="bar"><i :style="{ width: Math.min(100, (s.done * 100) / s.limit) + '%' }" /></div>
        <span>{{ s.done }}/{{ s.limit }}</span>
      </div>
      <template v-if="cur">
        <div class="tcard">
          <div class="tags">
            <span class="chip new" v-if="!st(cur) && !s.retry">new</span
            ><span class="chip missed" v-else-if="missed(cur) && !s.retry">missed last time</span
            ><span class="chip">{{ groupName(cur) }}</span
            ><span class="chip">{{ pos[cur.p] }}</span
            ><span v-if="s.retry" class="chip">retry</span>
          </div>
          <template v-if="s.mode === 'de'"
            ><div class="prompt de"><German :text="cur.de" /></div>
            <div class="forms" v-if="cur.f && !s.back">{{ cur.f }}</div></template
          >
          <template v-else
            ><div class="prompt">{{ clue(cur) }}</div>
            <div class="hintline" v-if="s.syn">“{{ s.syn }}” also fits. Try another word.</div></template
          >
          <template v-if="!s.back"
            ><Entry
              v-if="typed(cur)"
              :key="s.syn"
              :labels="['Type in German…']"
              @answer="$event[0].trim() && reveal($event[0])"
              @skip="reveal('', true)"
              ><button class="btn ghost sm" data-act="later" @click="later()">Postpone</button
              ><button class="btn ghost sm" data-act="replace" @click="replace()">Replace</button></Entry
            >
            <template v-else
              ><div class="choices list">
                <button
                  v-for="o in s.options"
                  :key="o"
                  data-act="pick"
                  :class="{ sel: o === chosen }"
                  :aria-pressed="o === chosen"
                  @click="chosen = o"
                >
                  {{ o }}
                </button>
              </div>
              <button class="btn check" data-act="confirm" :disabled="!chosen" @click="pick(chosen)">
                Check
              </button></template
            >
            <div v-if="!typed(cur)" class="more">
              <button class="btn ghost sm" data-act="later" @click="later()">Postpone</button
              ><button class="btn ghost sm" data-act="replace" @click="replace()">Replace</button>
            </div></template
          >
          <template v-else
            ><div v-if="s.options.length" class="choices list">
              <button
                v-for="o in s.options"
                :key="o"
                disabled
                :class="{ right: o === cur.de, wrong: o === s.typed && o !== cur.de }"
              >
                {{ o }}
              </button>
            </div>
            <div class="ans">
              <div
                v-if="s.result && s.result !== 'skip' && !s.options.length"
                class="verdict"
                :class="s.result"
              >
                {{
                  s.result === 'ok'
                    ? 'Correct!'
                    : s.result === 'half'
                      ? 'Almost! Check the article.'
                      : 'Your answer: '
                }}<s v-if="s.result === 'bad'">{{ s.typed }}</s>
              </div>
              <div class="big" v-if="s.mode === 'ru' && !s.options.length">
                <German :text="cur.de" />
              </div>
              <div
                v-else-if="s.mode === 'de'"
                class="ruback"
                style="font-size: 1.25rem; font-weight: 600"
              >
                {{ cur.ru }}
              </div>
              <div v-if="cur.u" class="usage"><German :text="cur.u" /></div>
              <div v-if="cur.f || cur.pl" class="forms">
                {{ [cur.f, cur.pl ? 'pl. ' + cur.pl : ''].filter(Boolean).join(' · ') }}
              </div>
              <div v-if="cur.ex" class="exs">{{ cur.ex }}</div>
              <div v-if="canSpeak">
                <button class="btn sm ghost" @click="speak(cur.de)">Listen</button>
              </div>
            </div>
            <!-- A new word is only met here. It is asked four cards later. -->
            <div v-if="s.mode === 'de'" class="rate">
              <button class="btn ghost" data-act="replace" @click="replace()">Replace</button
              ><button class="btn" data-act="met" @click="met()">Continue</button>
            </div>
            <!-- A typed answer is already checked: right or almost right counts as known. -->
            <div v-else-if="s.result" class="rate">
              <button
                class="btn"
                data-act="cont"
                @click="answer(s.result === 'ok' || s.result === 'half' ? 'yes' : 'no')"
              >
                Continue
              </button>
            </div>
          </template>
        </div>
      </template>
      <div class="card end" v-else>
        <h2 style="margin: 6px 0">Gut gemacht!</h2>
        <div class="counts summary">
          <div class="c t-learned">
            <b>{{ s.stats.ready }}</b
            ><span>I’m ready</span>
          </div>
          <div class="c t-hard">
            <b>{{ s.stats.notReady }}</b
            ><span>not ready</span>
          </div>
          <div class="c t-progress">
            <b>{{ s.stats.fresh.length }}</b
            ><span>new words</span>
          </div>
          <div class="c t-due">
            <b>{{ s.stats.reviewed.length }}</b
            ><span>reviewed</span>
          </div>
        </div>
        <p v-if="s.stats.learned.length" class="sum" data-sum="learned">
          <b>Learned:</b> {{ s.stats.learned.join(', ') }}
        </p>
        <p v-if="s.stats.hard.length" class="sum" data-sum="hard">
          <b>Now difficult:</b> {{ s.stats.hard.join(', ') }}
        </p>
        <div class="row" style="justify-content: center; margin-top: 14px">
          <button class="btn" @click="start()">Another lesson</button
          ><button class="btn ghost" @click="a.inLesson = false">Done</button>
        </div>
      </div>
    </template>
  </div>
</template>
<style scoped>
.addw {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
  margin-top: 10px;
}
@media (min-width: 520px) {
  .addw {
    grid-template-columns: 1fr 1fr;
  }
  .addw .wide {
    grid-column: 1 / -1;
  }
}
.addw label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.addw label span {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--muted);
}
.addw label i {
  font-style: normal;
  font-weight: 600;
  opacity: 0.7;
}
.addw input {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--card);
  outline: none;
}
.addw input:focus {
  border-color: var(--accent);
}
.addw .btn {
  margin-top: 4px;
}
.total {
  font-weight: 600;
  color: var(--muted);
  margin-left: 4px;
}
.summary {
  margin: 12px 0;
}
.sum {
  margin: 6px 0;
  text-align: left;
}
/* Each tile takes its status colour. */
.counts .t-hard {
  --tone: var(--bad);
}
.counts .t-due {
  --tone: var(--mid);
}
.counts .t-progress {
  --tone: var(--accent);
}
.counts .t-learned {
  --tone: var(--ok);
}
.counts .c {
  background: color-mix(in srgb, var(--tone) 12%, var(--card));
}
.counts .c b,
.counts .c span {
  color: var(--tone);
}
.leave {
  width: 100%;
  margin-top: 8px;
  padding: 10px 12px;
  border: 1px dashed var(--line);
  border-radius: 8px;
  background: var(--card);
  color: var(--accent);
  font-weight: 600;
}
.lesson .nm small {
  display: block;
  margin: 0;
}
.lesson .gt {
  display: block;
}
.wtabs {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 2px;
  padding: 2px;
  margin-bottom: 4px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--card);
}
.wtabs button {
  padding: 7px 4px;
  border-radius: 6px;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
}
.wtabs button.on {
  background: var(--soft);
  color: var(--accent);
}
.practised {
  margin-top: 10px;
}
.practised .chip {
  flex: none;
  align-self: center;
}
.chip.learned {
  background: color-mix(in srgb, var(--ok) 16%, var(--card));
  color: var(--ok);
}
.chip.progress {
  color: var(--accent);
}
.chip.hard {
  background: color-mix(in srgb, var(--bad) 16%, var(--card));
  color: var(--bad);
}
</style>
