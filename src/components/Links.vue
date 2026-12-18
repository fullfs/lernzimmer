<script setup lang="ts">
const props = defineProps<{ query: string; english?: boolean }>()
// The Android Translate app claims translate.google.com links but drops the text;
// a country domain isn't claimed, so it opens in the browser with the word filled in.
const googleHost = /Android/i.test(navigator.userAgent) ? 'translate.google.de' : 'translate.google.com'
function onlineLinks(q: string) {
  const e = encodeURIComponent(props.english ? q : q.replace(/^(der|die|das) /, ''))
  const pair = props.english ? 'sl=en&tl=de' : 'sl=de&tl=en'
  const links = [
    [`https://${googleHost}/?${pair}&text=${encodeURIComponent(q)}`, 'Google'],
    [
      `https://en.pons.com/translate/${props.english ? 'english-german' : 'german-english'}/${e}`,
      'PONS',
    ],
  ]
  if (!props.english)
    links.push(
      [`https://www.dwds.de/wb/${e}`, 'DWDS'],
      [`https://de.wiktionary.org/wiki/${e}`, 'Wiktionary'],
    )
  return links
}
</script>
<template>
  <div class="links">
    <a
      v-for="[url, name] in onlineLinks(query)"
      :key="name"
      :href="url"
      target="_blank"
      rel="noopener"
      >{{ name }}</a
    >
  </div>
</template>
