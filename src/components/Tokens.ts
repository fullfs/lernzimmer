import { h, type FunctionalComponent } from 'vue'
import { token } from '../content'
export const Tokens: FunctionalComponent<{ text: string }> = ({ text }) => {
  const out = []
  let last = 0
  for (const m of text.matchAll(token)) {
    out.push(text.slice(last, m.index), h('span', { class: 'w' }, m[0]))
    last = m.index + m[0].length
  }
  return [...out, text.slice(last)]
}
Tokens.props = ['text']
