import { nextTick, watch } from 'vue'
import { book } from './content'
import { useApp, type Tab, type Translation, type WordsFilter, type WordsView } from './store'

type Screen = {
  tab: Tab
  chapter: string | null
  series?: string | null
  sub: 'read' | 'voc' | 'ex'
  view?: WordsView
  // Changing these replaces the current entry instead of adding one.
  filter?: WordsFilter
  q?: string
  settings: boolean
  practice: boolean
  sheet: boolean
}
type Entry = {
  screen: Screen
  parent?: Screen
  y: number
  translation?: Omit<Translation, 'target'>
}
const library: Screen = {
  tab: 'texts',
  chapter: null,
  series: null,
  sub: 'read',
  settings: false,
  practice: false,
  sheet: false,
}
function same(left: Screen | undefined, right: Screen) {
  return (
    left?.tab === right.tab &&
    left.chapter === right.chapter &&
    (left.series ?? null) === (right.series ?? null) &&
    left.sub === right.sub &&
    (left.view ?? 'lessons') === (right.view ?? 'lessons') &&
    left.settings === right.settings &&
    left.practice === right.practice &&
    left.sheet === right.sheet
  )
}

const paths: Record<Tab, string> = { texts: '', words: 'words', drills: 'drills', dict: 'dictionary' }
const parts = { voc: 'words', ex: 'exercises' } as const
// The address lives after # so the standalone file, the PWA and static hosting need no server routes.
export function address(s: Screen) {
  const query: string[] = []
  const add = (key: string, value: string) => query.push(key + '=' + encodeURIComponent(value))
  let path = paths[s.tab]
  if (s.tab === 'texts' && s.chapter) {
    path = 'read/' + encodeURIComponent(s.chapter)
    if (s.sub !== 'read') add('view', parts[s.sub])
  } else if (s.tab === 'texts' && s.series) path = 'book/' + encodeURIComponent(s.series)
  if (s.tab === 'words' && s.view && s.view !== 'lessons') add('view', s.view)
  if (s.tab === 'words' && s.view === 'practised' && s.filter && s.filter !== 'all')
    add('filter', s.filter)
  if (s.tab === 'dict' && s.q) add('q', s.q)
  if (s.settings) query.push('settings')
  return '#/' + path + (query.length ? '?' + query.join('&') : '')
}
export function parse(hash: string): Screen | null {
  const match = /^#\/([^?]*)(?:\?(.*))?$/.exec(hash)
  if (!match) return null
  const [first = '', second] = match[1].split('/').map(decodeURIComponent)
  const query = new URLSearchParams(match[2] ?? '')
  const view = query.get('view')
  const screen: Screen = { ...library, settings: query.has('settings') }
  if (first === 'read' && second) {
    screen.chapter = second
    screen.sub = view === 'words' ? 'voc' : view === 'exercises' ? 'ex' : 'read'
  } else if (first === 'book' && second) screen.series = second
  else if (first === 'words') {
    screen.tab = 'words'
    screen.view = view === 'practised' || view === 'mine' ? view : 'lessons'
    const filter = query.get('filter')
    screen.filter = filter === 'learned' || filter === 'progress' || filter === 'hard' ? filter : 'all'
  } else if (first === 'drills') screen.tab = 'drills'
  else if (first === 'dictionary') {
    screen.tab = 'dict'
    screen.q = query.get('q') ?? ''
  } else if (first) return null
  return screen
}

export function installNavigation() {
  const a = useApp()
  function screen(): Screen {
    return {
      tab: a.tab,
      chapter: a.chapter,
      series: a.series,
      sub: a.sub,
      view: a.wordsView,
      filter: a.wordsFilter,
      q: a.query,
      settings: a.settings,
      practice: a.tab === 'words' ? a.inLesson : a.tab === 'drills' && a.inDrill,
      sheet: !!a.sheet,
    }
  }
  function update(entry: Entry, push = false) {
    const state = { lernzimmer: entry }
    const url = address(entry.screen)
    try {
      if (push) history.pushState(state, '', url)
      else history.replaceState(state, '', url)
    } catch {
      // Some file:// pages refuse URL changes; history still works without them.
      if (push) history.pushState(state, '')
      else history.replaceState(state, '')
    }
  }
  function snapshot(next: Screen): Entry {
    // DOM references used for highlighting cannot be stored in history.
    const translation = a.sheet
      ? JSON.parse(JSON.stringify(a.sheet, (key, v) => (key === 'target' ? undefined : v)))
      : undefined
    return { screen: next, y: window.scrollY, translation }
  }
  const linked = parse(location.hash)
  const saved: Entry | undefined = history.state?.lernzimmer
  let current: Entry = saved ?? { screen: library, y: 0 }
  const practiceAvailable = new Set<Tab>()
  function restore(entry: Entry) {
    current = entry
    const dest = entry.screen
    a.chapter = book(dest.chapter)?.id ?? null
    a.series = dest.series ?? null
    a.sub = dest.sub
    a.tab = dest.tab
    a.wordsView = dest.view ?? 'lessons'
    a.wordsFilter = dest.filter ?? 'all'
    a.query = dest.q ?? ''
    a.settings = dest.settings
    if (dest.tab === 'words') a.inLesson = dest.practice && practiceAvailable.has(dest.tab)
    if (dest.tab === 'drills') a.inDrill = dest.practice && practiceAvailable.has(dest.tab)
    a.sheet = entry.translation ?? null
    if (!same(dest, screen())) {
      current = { ...entry, screen: screen() }
      update(current)
    }
    nextTick(() => {
      if (!a.reading) window.scrollTo(0, entry.y)
    })
  }
  // Fields the address leaves out, such as the book last shown under Texts, may differ.
  if (saved && (!linked || address(saved.screen) === address(linked))) {
    // A reload keeps the history entry: scroll position, parent and open translation.
    restore({
      ...saved,
      screen: linked ? { ...saved.screen, filter: linked.filter, q: linked.q } : saved.screen,
    })
  } else if (linked) {
    // A link or an edited address. Give anything but the library a library parent.
    restore({ screen: linked, y: 0 })
    if (!same(current.screen, library)) {
      const target = current
      update({ screen: library, y: 0 })
      current = { ...target, parent: library }
      update(current, true)
    } else update(current)
  } else {
    update(current)
    // A cold start may reopen the last chapter directly. Give it a library parent.
    if (a.chapter) {
      current = { ...snapshot(screen()), parent: library }
      update(current, true)
    }
  }
  let reversing = false
  function sync() {
    if (reversing) return
    const next = screen()
    if (next.practice) practiceAvailable.add(next.tab)
    if (same(current.screen, next)) {
      current = next.sheet ? { ...snapshot(next), parent: current.parent } : { ...current, screen: next }
      update(current)
      return
    }
    const old = current.screen
    // Closing an overlay or leaving a session should consume its entry.
    if (
      same(current.parent, next) &&
      (old.sheet ||
        old.settings ||
        (old.practice && !next.practice) ||
        (old.tab === 'texts' && old.chapter && !next.chapter) ||
        (old.tab === 'texts' && old.series && !next.series && !next.chapter))
    ) {
      reversing = true
      history.back()
      return
    }
    const replace = old.sheet || (old.settings && !next.settings)
    if (!replace) update({ ...current, y: window.scrollY })
    current = { ...snapshot(next), parent: replace ? current.parent : old }
    update(current, !replace)
  }
  // Batch Pinia changes from the same click before Vue replaces the previous screen.
  watch([screen, () => a.sheet], sync)
  window.addEventListener('popstate', (event) => {
    let entry: Entry | undefined = event.state?.lernzimmer
    if (!entry) {
      // The address was edited by hand.
      const linked = parse(location.hash)
      if (!linked) return
      restore({ screen: linked, parent: current.screen, y: 0 })
      update(current)
      return
    }
    if (reversing) {
      reversing = false
      current = entry
      if (!same(entry.screen, screen())) sync()
      else if (!a.reading) window.scrollTo(0, entry.y)
      return
    }
    restore(entry)
  })
}
