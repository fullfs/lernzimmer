<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ text: string }>()
const parts = computed(() => props.text.match(/^(der|die|das) (.*)$/))
</script>
<template>
  <template v-if="parts"
    ><span :class="'g-' + parts[1]">{{ parts[1] }}</span> {{ parts[2] }}</template
  ><template v-else>{{ text }}</template>
</template>
