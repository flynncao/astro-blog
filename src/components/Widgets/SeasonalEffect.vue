<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { christmasDecorationsEnabled, mountSeasonalEffect } from './seasonalEffect'

const backRef = ref<HTMLCanvasElement | null>(null)
const frontRef = ref<HTMLCanvasElement | null>(null)
const hollyRef = ref<HTMLElement | null>(null)
const showChristmas = ref(false)

let dispose: (() => void) | undefined
let removeHollyListeners: (() => void) | undefined

function titleRect(): DOMRect | null {
  const title = document.querySelector('header h1') ?? document.getElementById('site-title-link')
  if (!title)
    return null

  const rect = title.getBoundingClientRect()
  if (!rect.width)
    return null

  return rect
}

function placeHolly(): void {
  const holly = hollyRef.value
  if (!holly)
    return

  const rect = titleRect()
  if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
    holly.classList.remove('is-placed')
    return
  }

  const link = document.getElementById('site-title-link')?.getBoundingClientRect()
  const textTop = link && link.width ? link.top : rect.top
  const width = holly.offsetWidth || 46
  const height = holly.offsetHeight || 29
  const narrow = window.innerWidth <= 768
  const x = rect.left + (rect.width - width) * 0.55
  const y = textTop - height - (narrow ? 8 : 2)
  holly.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
  holly.classList.add('is-placed')
}

function watchHolly(): void {
  let scheduled = false
  const onChange = () => {
    if (scheduled)
      return
    scheduled = true
    requestAnimationFrame(() => {
      scheduled = false
      placeHolly()
    })
  }

  window.addEventListener('resize', onChange, { passive: true })
  window.addEventListener('scroll', onChange, { passive: true })
  window.addEventListener('load', onChange)
  void document.fonts?.ready.then(onChange)
  onChange()

  removeHollyListeners = () => {
    window.removeEventListener('resize', onChange)
    window.removeEventListener('scroll', onChange)
    window.removeEventListener('load', onChange)
  }
}

onMounted(() => {
  const now = new Date()
  showChristmas.value = christmasDecorationsEnabled(now, window.location.search)
  document.documentElement.classList.toggle('season-christmas', showChristmas.value)

  const back = backRef.value
  const front = frontRef.value
  if (back && front)
    dispose = mountSeasonalEffect(back, front)

  if (!showChristmas.value)
    return

  void nextTick(() => {
    watchHolly()
  })
})

onBeforeUnmount(() => {
  dispose?.()
  dispose = undefined
  removeHollyListeners?.()
  removeHollyListeners = undefined
  document.documentElement.classList.remove('season-christmas')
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
  <div
    v-if="showChristmas"
    class="christmas-decorations"
    data-christmas-decorations
    aria-hidden="true"
  >
    <svg class="christmas-star star-a" viewBox="0 0 20 20">
      <path d="M10 1.1 12.1 7.1 18.5 7.4 13.5 11.5 15.3 17.8 10 14.4 4.7 17.8 6.5 11.5 1.5 7.4 7.9 7.1Z" />
    </svg>
    <svg class="christmas-star star-b" viewBox="0 0 20 20">
      <path d="M10 1.1 12.1 7.1 18.5 7.4 13.5 11.5 15.3 17.8 10 14.4 4.7 17.8 6.5 11.5 1.5 7.4 7.9 7.1Z" />
    </svg>
    <svg class="christmas-star star-c" viewBox="0 0 20 20">
      <path d="M10 1.1 12.1 7.1 18.5 7.4 13.5 11.5 15.3 17.8 10 14.4 4.7 17.8 6.5 11.5 1.5 7.4 7.9 7.1Z" />
    </svg>

    <div ref="hollyRef" class="christmas-holly">
      <svg viewBox="0 0 64 40" width="46" height="29">
        <path
          fill="var(--christmas-holly)"
          d="M8 28c8-2 12-10 14-16 1 7 6 14 14 16-8 1-12 6-14 12-2-6-8-11-14-12Z"
        />
        <path
          fill="var(--christmas-holly-deep)"
          d="M33 26c7-1 14-8 18-14-1 8 2 14 8 16-8 2-12 7-13 13-2-6-7-13-13-15Z"
        />
        <path
          fill="var(--christmas-berry)"
          d="M30 27.5a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 0 1 6.6 0Zm8.2-1.2a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0Zm-3.2 5.4a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z"
        />
      </svg>
    </div>

    <svg class="christmas-bauble" viewBox="0 0 24 46">
      <path
        fill="none"
        stroke="var(--christmas-gold)"
        stroke-width="1.1"
        d="M12 0v7"
      />
      <rect
        x="8"
        y="7"
        width="8"
        height="3.2"
        rx="1"
        fill="var(--christmas-gold)"
      />
      <circle cx="12" cy="24" r="8.2" fill="var(--christmas-bauble)" />
      <ellipse
        cx="9.1"
        cy="20.6"
        rx="2"
        ry="3"
        fill="var(--christmas-shine)"
      />
    </svg>
  </div>
</template>

<style scoped>
.christmas-decorations {
  display: contents;
}

:global(html.season-christmas) {
  --christmas-holly: #2c6844;
  --christmas-holly-deep: #1d4c31;
  --christmas-berry: #a3333c;
  --christmas-gold: #a6843c;
  --christmas-bauble: #8d3038;
  --christmas-shine: rgb(255 255 255 / 0.45);
}

:global(html.dark.season-christmas) {
  --christmas-holly: #7dba96;
  --christmas-holly-deep: #3e7d58;
  --christmas-berry: #e07078;
  --christmas-gold: #e4c56d;
  --christmas-bauble: #d25d66;
  --christmas-shine: rgb(255 255 255 / 0.28);
}

.christmas-star,
.christmas-holly,
.christmas-bauble {
  position: fixed;
  pointer-events: none;
}

.christmas-star {
  z-index: -1;
  fill: var(--christmas-gold);
  opacity: 0.82;
  animation: christmas-twinkle 7.5s ease-in-out infinite;
}

.star-a {
  top: 0.45rem;
  left: 22%;
  width: 0.7rem;
  height: 0.7rem;
  animation-duration: 6.4s;
}

.star-b {
  top: 0.45rem;
  right: 1.15rem;
  width: 0.5rem;
  height: 0.5rem;
  animation-duration: 8.2s;
  animation-delay: -2.4s;
}

.star-c {
  display: none;
}

.christmas-holly {
  z-index: 6;
  top: 0;
  left: 0;
  visibility: hidden;
}

.christmas-holly.is-placed {
  visibility: visible;
}

.christmas-holly svg {
  display: block;
  transform-origin: 58% 88%;
  animation: christmas-sway 9s ease-in-out infinite;
}

.christmas-bauble {
  z-index: 6;
  top: 0;
  left: 0.45rem;
  width: 0.95rem;
  height: 1.85rem;
  transform-origin: 50% 0;
  animation: christmas-swing 7.6s ease-in-out infinite;
}

@media (min-width: 1024px) {
  .star-a {
    top: 16vh;
    left: 1.7rem;
    width: 0.85rem;
    height: 0.85rem;
  }

  .star-b {
    top: 9.5rem;
    right: auto;
    left: 3.6rem;
    width: 0.55rem;
    height: 0.55rem;
  }

  .star-c {
    display: block;
    top: 30vh;
    left: 1.35rem;
    width: 0.62rem;
    height: 0.62rem;
    animation-duration: 9s;
    animation-delay: -3.1s;
  }

  .christmas-bauble {
    left: 2.15rem;
    width: 1.05rem;
    height: 2.05rem;
  }
}

@keyframes christmas-twinkle {
  0%,
  100% {
    opacity: 0.38;
  }

  50% {
    opacity: 0.92;
  }
}

@keyframes christmas-sway {
  0%,
  100% {
    transform: rotate(-2.4deg);
  }

  50% {
    transform: rotate(2.4deg);
  }
}

@keyframes christmas-swing {
  0%,
  100% {
    transform: rotate(-4deg);
  }

  50% {
    transform: rotate(4deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .christmas-star,
  .christmas-holly svg,
  .christmas-bauble {
    animation: none;
  }
}

:global(html.motion-reduced) .christmas-star,
:global(html.motion-reduced) .christmas-holly svg,
:global(html.motion-reduced) .christmas-bauble {
  animation: none;
}
</style>
