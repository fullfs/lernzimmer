import { computed, ref } from 'vue'
import { useApp, type Card } from './store'
import { shuffle, today, bare, norm } from './utils'
type Retry = { card: Card; at: number; mode: string; retry?: boolean }
type Check = { card: Card; retry: boolean; at: number }
type Rating = 'no' | 'mid' | 'yes'
export type Status = 'learned' | 'progress' | 'hard'
// Learned after three right answers in a row, difficult after three wrong ones.
export function status(s: number[] | undefined): Status | null {
  if (!s) return null
  const run = s[5] ?? 0
  return run >= 3 ? 'learned' : run <= -3 ? 'hard' : 'progress'
}
// The question without notes that give the German answer away, such as "(dafür sorgen)" for sorgen.
export function clue(c: Card) {
  const answer = c.de
    .toLowerCase()
    .replace(/^(der|die|das) /, '')
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 2)
  const gives = (note: string) =>
    note
      .toLowerCase()
      .split(/[^\p{L}]+/u)
      .some((w) => answer.includes(w))
  return c.ru.replace(/\s*\(([^)]*)\)/g, (all, note) => (gives(note) ? '' : all)).trim() || c.ru
}
const IV = [0, 1, 3, 7, 14, 30, 60, 120]
const alternatives = (c: Card) => c.de.split(' / ').map(norm)
const translationWords = (c: Card) =>
  c.ru
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 3)
export function useLesson() {
  const a = useApp()
  const config = computed(() => a.data.vset)
  const st = (c: Card) => a.data.vprog[c.id]
  const active = computed(() => a.cards.filter((c) => included(c)))
  function included(c: Card) {
    const off = config.value.off
    return !off.includes(c.g) && !(off.includes('hard') && status(st(c)) === 'hard')
  }
  const fresh = computed(() => active.value.filter((c) => !st(c)))
  const due = computed(() => active.value.filter((c) => st(c) && st(c)[0] < 9 && st(c)[1] <= today()))
  function rate(c: Card, r: Rating, retry: boolean) {
    const t = today(),
      old = st(c),
      s = old ? [...old] : [0, t, 0, t, 0]
    if (r === 'no') {
      if (old && !retry) s[2]++
      s[0] = 1
      s[1] = t + 1
    } else if (!retry) {
      s[0] = r === 'mid' ? (old ? Math.max(1, s[0]) : 2) : old ? Math.min(7, s[0] + 1) : 3
      const interval = IV[s[0]]
      s[1] = t + (interval >= 14 ? Math.round(interval * (0.9 + Math.random() * 0.2)) : interval)
    }
    // s[5] counts answers in a row: positive for I'm ready, negative for Not ready.
    const run = s[5] ?? 0
    if (r === 'yes') s[5] = Math.max(0, run) + 1
    else if (r === 'no') s[5] = Math.min(0, run) - 1
    s[4] = Math.floor(Date.now() / 1000)
    a.data.vprog[c.id] = s
    if (config.value.later?.includes(c.id))
      config.value.later = config.value.later.filter((x) => x !== c.id)
  }
  // Answered wrong last time: the streak of answers in a row is negative.
  const missed = (c: Card) => !!st(c) && (st(c)[5] ?? 0) < 0
  function create() {
    // My words come first, words put off with Replace after all the others.
    const later = config.value.later ?? []
    const order = config.value.mix === 'rand' ? shuffle([...fresh.value]) : [...fresh.value]
    const rank = (c: Card) => later.indexOf(c.id)
    const waiting = order.filter((c) => rank(c) < 0)
    return {
      fresh: [
        ...waiting.filter((c) => c.g === 'mine'),
        ...waiting.filter((c) => c.g !== 'mine'),
        ...order.filter((c) => rank(c) >= 0).sort((x, y) => rank(x) - rank(y)),
      ],
      // Words answered wrong last time are met again (German with its translation) like new ones.
      missed: shuffle(due.value.filter(missed)),
      reviews: shuffle(due.value.filter((c) => !missed(c))),
      again: [] as Retry[],
      // Met words, asked four cards later, and postponed words, asked at the end of the lesson.
      checks: [] as Check[],
      // Words that I don't know has already brought back once.
      returned: [] as string[],
      step: 0,
      done: 0,
      newSeen: 0,
      taken: 0,
      limit: config.value.len,
      cur: undefined as Card | undefined,
      mode: 'de',
      back: false,
      retry: false,
      typed: '',
      // Multiple choice when the German word is not typed: the right one and four wrong ones.
      options: [] as string[],
      result: '',
      syn: '',
      // Per-lesson results for the summary screen.
      stats: {
        ready: 0,
        notReady: 0,
        fresh: [] as string[],
        reviewed: [] as string[],
        learned: [] as string[],
        hard: [] as string[],
      },
    }
  }
  const session = ref<ReturnType<typeof create>>()
  function start() {
    session.value = create()
    a.inLesson = true
    next()
    window.scrollTo(0, 0)
  }
  function next() {
    const s = session.value!
    s.step++
    s.back = false
    s.result = ''
    s.typed = ''
    s.syn = ''
    // The lesson ends once it has had as many answers as its length and every met word is checked.
    if (s.done >= s.limit && !s.checks.length) {
      s.cur = undefined
      return
    }
    // Meeting a word and answering alternate where both are possible; a lesson starts with an answer.
    const lastMet = s.cur ? s.mode === 'de' : true
    const room = s.taken < s.limit && s.done + s.checks.length < s.limit
    const canMeet =
      room && (s.missed.length || (s.fresh.length && s.newSeen < (config.value.perLesson ?? 10)))
    const canAsk = room && s.reviews.length
    const readyCheck = s.checks.findIndex((x) => x.at <= s.step)
    const readyRetry = s.again.findIndex((x) => x.at <= s.step)
    let item: Retry | undefined, card: Card | undefined, check: Check | undefined
    const meet = () => {
      card = s.missed.shift() ?? (s.newSeen++, s.fresh.shift())
      s.taken++
    }
    const earliest = () => s.checks.reduce((m, x, i) => (x.at < s.checks[m].at ? i : m), 0)
    if (room) {
      if (canMeet && !lastMet) meet()
      else if (readyCheck >= 0) check = s.checks.splice(readyCheck, 1)[0]
      else if (readyRetry >= 0) item = s.again.splice(readyRetry, 1)[0]
      else if (canAsk) {
        card = s.reviews.shift()
        s.taken++
      } else if (canMeet) meet()
      else if (s.checks.length) check = s.checks.splice(earliest(), 1)[0]
      else item = s.again.shift()
    }
    // Once nothing more is drawn, met and postponed words are asked before any retries.
    else if (s.checks.length) check = s.checks.splice(readyCheck >= 0 ? readyCheck : earliest(), 1)[0]
    else item = s.again.splice(Math.max(0, readyRetry), 1)[0]
    s.cur = item?.card ?? card ?? check?.card
    s.mode = item?.mode ?? (card && (!st(card) || missed(card)) ? 'de' : 'ru')
    s.retry = item ? (item.retry ?? true) : !!check?.retry
    // Meeting a word shows its answer straight away.
    s.back = s.mode === 'de'
    s.options = s.cur && s.mode === 'ru' && !typed(s.cur) ? options(s.cur) : []
  }
  function answer(r: Rating) {
    const s = session.value!
    if (!s.cur || !s.back) return
    // I don't know brings the word back once, four cards later; a wrong answer takes it out of
    // this lesson. Both count as wrong.
    const again = s.result === 'skip' && !s.returned.includes(s.cur.id)
    if (again) s.returned.push(s.cur.id)
    record(r, again)
    next()
    window.scrollTo(0, 0)
  }
  // again: a wrong answer comes back later in the lesson.
  function record(r: Rating, again: boolean) {
    const s = session.value!,
      c = s.cur!
    const isNew = !st(c)
    const before = status(st(c))
    const t = s.stats
    if (r === 'yes') t.ready++
    else t.notReady++
    if (isNew && !t.fresh.includes(c.id)) t.fresh.push(c.id)
    else if (!isNew && !s.retry && !t.fresh.includes(c.id) && !t.reviewed.includes(c.id))
      t.reviewed.push(c.id)
    rate(c, r, s.retry)
    const after = status(st(c))
    if (after !== before && after === 'learned') t.learned.push(c.de)
    if (after !== before && after === 'hard') t.hard.push(c.de)
    if (r === 'no' && again) s.again.push({ card: c, at: s.step + 4, mode: s.mode })
    s.done++
  }

  // Phrases are never typed: they are too long to spell out.
  const typed = (c: Card) => config.value.typing && c.p !== 'p'
  // Wrong options are random words, of the same part of speech while there are enough.
  function options(c: Card) {
    const words = (same: boolean) =>
      shuffle([...new Set(a.cards.filter((o) => (o.p === c.p) === same).map((o) => o.de))])
    const wrong = [...new Set([...words(true), ...words(false)])].filter((de) => de !== c.de)
    return shuffle([c.de, ...wrong.slice(0, 4)])
  }
  function pick(de: string) {
    const s = session.value!,
      c = s.cur
    if (!c || s.back) return
    s.typed = de
    s.result = de === c.de ? 'ok' : 'bad'
    s.back = true
  }
  // Continue after meeting a new word: nothing is counted yet.
  function met() {
    const s = session.value!,
      c = s.cur
    if (!c || s.mode !== 'de') return
    s.checks.push({ card: c, retry: false, at: s.step + 4 })
    next()
    window.scrollTo(0, 0)
  }
  // Postpone: the word goes to the end of the lesson, with no answer counted.
  function later() {
    const s = session.value!,
      c = s.cur
    if (!c || s.back) return
    s.checks.push({ card: c, retry: s.retry, at: Infinity })
    next()
    window.scrollTo(0, 0)
  }
  // Replace: another word takes this one's place. A new word being met goes after the other
  // new words with nothing counted; a word to be answered counts as a wrong answer.
  function replace() {
    const s = session.value!,
      c = s.cur
    if (!c || (s.back && s.mode !== 'de')) return
    if (s.mode === 'de') {
      // A word missed last time is simply left for another lesson.
      if (!st(c)) {
        config.value.later = [...(config.value.later ?? []).filter((x) => x !== c.id), c.id]
        s.newSeen--
      }
    } else record('no', false)
    if (!s.retry) s.taken--
    next()
    window.scrollTo(0, 0)
  }

  // dunno: I don't know, which counts as a wrong answer.
  function reveal(typed = '', dunno = false) {
    const s = session.value!,
      c = s.cur!
    if (dunno) s.result = 'skip'
    else if (typed.trim()) {
      const given = norm(typed),
        want = alternatives(c)
      if (given && want.includes(given)) s.result = 'ok'
      else if (want.some((w) => bare(w) === bare(given) && bare(w) !== w)) s.result = 'half'
      else {
        const mine = new Set(translationWords(c))
        const other = a.cards.find(
          (o) =>
            o.id !== c.id &&
            alternatives(o).includes(given) &&
            translationWords(o).some((w) => mine.has(w)),
        )
        if (other) {
          s.syn = other.de
          a.notify('That’s a synonym. Try another word.')
          return
        }
        s.result = 'bad'
      }
      s.typed = typed.trim()
    }
    s.syn = ''
    s.back = true
  }
  return {
    session,
    st,
    missed,
    config,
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
  }
}
