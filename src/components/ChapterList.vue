<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../store'
import { books, showExercises, type Chapter } from '../content'
const { series } = defineProps<{ series: string }>()
const a = useApp()
const chapters = computed(() => books.filter((b) => b.series === series).sort((a, b) => a.num - b.num))
const done = (t: Chapter) => t.ex?.filter((_, i) => a.data.read.done[t.id]?.[i]).length || 0
// Share of the chapter read, from the saved reading position; null if never opened.
// A chapter scrolled to the end counts as read even after scrolling back.
function progress(t: Chapter) {
  if (a.data.read.seen[t.id] === 2) return 100
  const pos = a.data.read.pos[t.id]
  if (pos === undefined && !a.data.read.seen[t.id]) return null
  const index = typeof pos === 'number' ? pos : (pos?.index ?? 0)
  return t.sents.length > 1 ? Math.min(100, Math.round((index * 100) / (t.sents.length - 1))) : 100
}
</script>
<template>
  <button
    v-for="t in chapters"
    :key="t.id"
    class="row-ch"
    data-act="open"
    :data-id="t.id"
    @click="a.open(t.id)"
  >
    <span class="n">{{ t.num }}</span>
    <span class="body">
      <span class="t">{{ t.title }}</span>
      <span class="sub">{{ t.sents.length }} {{ t.sents.length === 1 ? 'sentence' : 'sentences' }}</span>
      <span v-if="t.unfinished" class="sub" data-hint="unfinished">To be continued</span>
      <template v-if="showExercises && t.ex?.length">
        <span class="sub">Exercises: {{ done(t) }} of {{ t.ex.length }}</span>
      </template>
    </span>
    <span v-if="progress(t) !== null" class="state">{{ progress(t) }}%</span>
    <span v-else class="state new">new</span>
    <span class="go" aria-hidden="true">›</span>
  </button>
</template>
<style scoped>
.row-ch {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  text-align: left;
  border-top: 1px solid var(--line);
}
.row-ch:active {
  background: var(--soft);
}
@media (hover: hover) {
  .row-ch:hover {
    background: var(--hover);
  }
  .row-ch:hover .t {
    color: var(--hover-ink);
  }
}
.row-ch .n {
  width: 28px;
  flex: none;
  text-align: center;
  font-weight: 700;
  color: var(--muted);
}
.row-ch .body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row-ch .t {
  font-weight: 600;
  line-height: 1.25;
}
.row-ch .sub {
  font-size: 0.82rem;
  color: var(--muted);
}
.row-ch .state {
  flex: none;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--muted);
}
.row-ch .state.new {
  color: var(--accent);
}
.row-ch .go {
  flex: none;
  font-size: 1.3rem;
  color: var(--muted);
}
</style>
