<script setup lang="ts">
defineProps<{ query: string }>()
function onlineLinks(q: string) {
  const cyr = /[а-яё]/i.test(q),
    e = encodeURIComponent(q.replace(/^(der|die|das) /, ''))
  const L = [
    [
      cyr
        ? `https://translate.google.com/?sl=ru&tl=de&text=${encodeURIComponent(q)}`
        : `https://translate.google.com/?sl=de&tl=ru&text=${encodeURIComponent(q)}`,
      'Google',
    ],
  ]
  if (!cyr)
    L.push(
      [`https://de.pons.com/%C3%BCbersetzung/deutsch-russisch/${e}`, 'PONS'],
      [`https://www.dwds.de/wb/${e}`, 'DWDS'],
      [`https://de.wiktionary.org/wiki/${e}`, 'Wiktionary'],
    )
  else L.push([`https://de.pons.com/%C3%BCbersetzung/russisch-deutsch/${encodeURIComponent(q)}`, 'PONS'])
  return L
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
