<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchPostEffect } from 'vue'
import houses from '@/assets/christmas/houses.svg?url&no-inline'
import sleigh from '@/assets/christmas/sleigh.svg?url&no-inline'
import tree from '@/assets/christmas/tree.svg?url&no-inline'
import { christmasDecorationsEnabled, mountSeasonalEffect } from './seasonalEffect'

const props = defineProps<{ isPost: boolean }>()
const weatherDate = ref<Date | null>(null)
const backRef = ref<HTMLCanvasElement | null>(null)
const frontRef = ref<HTMLCanvasElement | null>(null)
const showChristmas = computed(() => !props.isPost && weatherDate.value
  && christmasDecorationsEnabled(weatherDate.value, window.location.search))

const button = ref<HTMLElement | null>(null)

function toggleWeather() {
  weatherDate.value = weatherDate.value ? null : new Date()
  try {
    localStorage.setItem('weather-enabled', String(!!weatherDate.value))
  }
  catch {
    // The toggle still works for this page when storage is blocked.
  }
}

onMounted(() => {
  button.value = document.getElementById('weather-toggle-button')
  button.value?.addEventListener('click', toggleWeather)
  try {
    if (localStorage.getItem('weather-enabled') !== 'false')
      weatherDate.value = new Date()
  }
  catch {
    weatherDate.value = new Date()
  }
})

onBeforeUnmount(() => button.value?.removeEventListener('click', toggleWeather))

watchPostEffect((onCleanup) => {
  const now = weatherDate.value
  button.value?.setAttribute('aria-pressed', String(!!now))
  const back = backRef.value
  if (!now || !back)
    return

  // Recreate the scene at local midnight even if the reader stays on the page.
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const timer = window.setTimeout(() => {
    weatherDate.value = new Date()
  }, midnight.getTime() - Date.now())
  document.documentElement.classList.toggle('season-christmas', !!showChristmas.value)
  const dispose = mountSeasonalEffect(back, frontRef.value, now)
  onCleanup(() => {
    clearTimeout(timer)
    dispose()
    document.documentElement.classList.remove('season-christmas')
  })
})
</script>

<template>
  <canvas
    v-if="weatherDate"
    id="season-back"
    ref="backRef"
    aria-hidden="true"
    class="pointer-events-none fixed left-0 top-0 z-[-1] h-full w-full"
  />
  <canvas
    v-if="weatherDate && !isPost"
    id="season-front"
    ref="frontRef"
    aria-hidden="true"
    class="pointer-events-none fixed left-0 top-0 z-[5] h-full w-full"
  />
  <!-- Follow the homepage navigation, which scrolls on mobile and is fixed on desktop. -->
  <Teleport v-if="showChristmas" to="nav[aria-label='Site Navigation']">
    <div class="christmas-decorations" data-christmas-decorations aria-hidden="true">
      <img class="christmas-sleigh" :src="sleigh" alt="">
      <img class="christmas-tree" :src="tree" alt="">
    </div>
  </Teleport>
  <Teleport v-if="showChristmas" to="footer">
    <img class="christmas-houses" :src="houses" width="224" height="72" alt="" aria-hidden="true">
  </Teleport>
</template>

<style scoped>
.christmas-decorations,
.christmas-houses {
  pointer-events: none;
  user-select: none;
  /* Embedded SVG palettes follow the blog theme, including manual changes. */
  color-scheme: light;
}

:global(html.dark .christmas-decorations),
:global(html.dark .christmas-houses) {
  color-scheme: dark;
}

.christmas-decorations {
  position: relative;
  height: 0;
}

.christmas-houses {
  display: block;
  width: min(14rem, 100%);
  height: auto;
  /* Extend into the mobile layout's bottom padding to meet the snow. */
  margin: 1rem auto -2.5rem;
}

.christmas-sleigh,
.christmas-tree {
  position: absolute;
  max-width: none;
}

.christmas-sleigh {
  right: 2%;
  bottom: 7.25rem;
  width: min(14.5rem, 77%);
}

.christmas-tree {
  right: 7%;
  bottom: -1.5rem;
  width: 7.75rem;
}

@media (min-width: 1024px) {
  /* Use the space below the fixed footer without shifting its links. */
  .christmas-houses {
    position: absolute;
    bottom: -5rem;
    margin: 0;
  }

  .christmas-tree {
    right: -2rem;
    bottom: 0.5rem;
    width: 10rem;
  }

  .christmas-sleigh {
    right: -1rem;
    bottom: clamp(12.5rem, 50vh - 13rem, 15rem);
    width: clamp(15rem, 40vh - 4rem, 17rem);
  }
}

/* On short desktops the space above the title is clearer than the gap below it. */
@media (min-width: 1024px) and (max-height: 767px) {
  .christmas-sleigh {
    position: fixed;
    top: 0.3rem;
    bottom: auto;
    right: max(6rem, 50vw - 34rem);
    width: 11.5rem;
  }
}

/* Keep the tree clear of the title when the navigation reaches the header. */
@media (min-width: 1024px) and (max-height: 660px) {
  .christmas-tree {
    position: fixed;
    left: 0.375rem;
    width: clamp(5rem, 50vw - 35.5rem, 9rem);
  }
}

@media (prefers-reduced-motion: no-preference) {
  :global(html:not(.motion-reduced) .christmas-sleigh) {
    animation: christmas-float 7s ease-in-out infinite alternate;
  }
}

@keyframes christmas-float {
  0%,
  20% {
    transform: translateY(0);
  }

  80%,
  100% {
    transform: translateY(-3px);
  }
}
</style>
