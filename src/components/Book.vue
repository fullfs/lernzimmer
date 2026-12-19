<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../store'
import { books, seriesCover } from '../content'
import ChapterList from './ChapterList.vue'
const { series } = defineProps<{ series: string }>()
const a = useApp()
const chapters = computed(() => books.filter((b) => b.series === series))
</script>
<template>
  <button class="back" data-act="closeBook" @click="a.series = null">‹ All texts</button>
  <div class="intro">
    <img v-if="seriesCover(series)" :src="seriesCover(series)" width="120" height="120" alt="" />
    <h2>{{ series }}</h2>
    <div class="small muted">
      {{ chapters[0]?.genre }} · {{ chapters.length }}
      {{ chapters.length === 1 ? 'chapter' : 'chapters' }}
    </div>
  </div>
  <section class="card list">
    <ChapterList :series="series" />
  </section>
</template>
<style scoped>
.intro {
  text-align: center;
  margin: 8px 0 18px;
}
.intro img {
  display: block;
  margin: 0 auto 12px;
  border-radius: 20px;
}
.intro h2 {
  margin: 0 0 4px;
}
.list {
  padding: 0;
  overflow: hidden;
}
.list :deep(.row-ch:first-child) {
  border-top: 0;
}
</style>
