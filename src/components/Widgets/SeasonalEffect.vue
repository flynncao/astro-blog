<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { mountSeasonalEffect } from './seasonalEffect'

const backRef = ref<HTMLCanvasElement | null>(null)
const frontRef = ref<HTMLCanvasElement | null>(null)

let dispose: (() => void) | undefined

onMounted(() => {
  const back = backRef.value
  const front = frontRef.value
  if (!back || !front)
    return

  dispose = mountSeasonalEffect(back, front)
})

onBeforeUnmount(() => {
  dispose?.()
  dispose = undefined
})
</script>

<template>
  <canvas
    id="season-back"
    ref="backRef"
    aria-hidden="true"
    class="pointer-events-none fixed left-0 top-0 z-[-1] h-full w-full"
  />
  <canvas
    id="season-front"
    ref="frontRef"
    aria-hidden="true"
    class="pointer-events-none fixed left-0 top-0 z-[5] h-full w-full"
  />
</template>
