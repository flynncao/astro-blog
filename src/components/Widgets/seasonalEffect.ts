/**
 * Seasonal canvas for the homepage and a lighter background on article pages.
 *
 * Winter stays on until 2027-03-01 (local time). From that morning onward the
 * month decides: March–May spring, June–August summer, September–November
 * autumn, December–February winter.
 *
 * Falling snow, rain, mist, petals, wind, leaves, and branches paint behind
 * the page. The snow resting on the site title paints above it. Mobile
 * viewports (width <= 768) keep the same seasons with fewer particles and
 * without spring branches.
 *
 * `prefers-reduced-motion`, or the document's `motion-reduced` class, leaves
 * settled snow, a still summer mist, and no spring or autumn motion.
 *
 * Christmas pairs larger, slower snowflakes with the homepage SVGs on
 * December 24 and 25 in Asia/Shanghai. Seasons follow the visitor's local
 * calendar. The unlinked `?christmas=1` preview works during winter only.
 */

export type Season = 'winter' | 'spring' | 'summer' | 'autumn'

/** Local midnight at the start of 2027-03-01. Earlier dates stay on winter. */
const WINTER_UNTIL = new Date(2027, 2, 1)
const MOBILE_MAX_WIDTH = 768
const MAX_DEVICE_PIXEL_RATIO = 2
const MAX_FRAME_DELTA_SECONDS = 0.05
const SNOW_DURATION_MS = 10 * 60 * 1000
const SNOW_HEIGHT_FRACTION = 0.1

interface View {
  width: number
  height: number
  mobile: boolean
  back: CanvasRenderingContext2D
  front: CanvasRenderingContext2D | null
  isPost: boolean
}

interface Scene {
  init: () => void
  update: (dt: number) => void
  draw: () => void
  /** Settled frame for reduced motion. Omit when the season should stay blank. */
  drawReduced?: () => void
  /** Only the homepage in winter has snow resting on its title. */
  buildCap?: (prefill: boolean) => void
  syncTitle?: () => void
}

interface SnowCap {
  left: number
  top: number
  width: number
  cell: number
  cols: number
  heights: Float32Array
}

interface Flake {
  x: number
  y: number
  r: number
  vy: number
  sway: number
  phase: number
  a: number
  depth: number
}

interface RainStreak {
  x: number
  y: number
  length: number
  width: number
  speed: number
  opacity: number
  depth: number
}

interface Ripple {
  x: number
  y: number
  r: number
  max: number
  life: number
}

interface MistBlob {
  x: number
  y: number
  r: number
  vx: number
  a: number
}

type LeafKind = 'maple' | 'oval' | 'ginkgo'

interface Leaf {
  kind: LeafKind
  size: number
  x: number
  y: number
  vy: number
  vx: number
  rot: number
  vr: number
  flip: number
  vf: number
  sway: number
  phase: number
  ci: number
  a: number
}

interface Petal {
  x: number
  y: number
  size: number
  vy: number
  vx: number
  rot: number
  vr: number
  flip: number
  vf: number
  phase: number
  a: number
}

interface Gust {
  x: number
  y: number
  len: number
  amp: number
  v: number
  a: number
  ph: number
}

interface Blossom {
  u: number
  off: number
  s: number
}

interface BranchSegment {
  x1: number
  y1: number
  x2: number
  y2: number
  w: number
  t0: number
  blossoms: Blossom[]
}

interface Branch {
  segments: BranchSegment[]
  clip: [number, number, number, number]
}

const AUTUMN_LIGHT = ['#b8392b', '#c4472f', '#a8322a', '#cc5a2a', '#c9832f', '#d2a23c', '#9c4a2a']
const AUTUMN_DARK = ['#d6584a', '#e06a4a', '#c94a3e', '#e08a45', '#d9a24a', '#e0bd62', '#c46a48']

const SUMMER_ANGLE = 12 * Math.PI / 180
const SUMMER_DX = -Math.sin(SUMMER_ANGLE)
const SUMMER_DY = Math.cos(SUMMER_ANGLE)

export function seasonForDate(date: Date): Season {
  if (date < WINTER_UNTIL)
    return 'winter'

  const month = date.getMonth() + 1
  if (month >= 3 && month <= 5)
    return 'spring'
  if (month >= 6 && month <= 8)
    return 'summer'
  if (month >= 9 && month <= 11)
    return 'autumn'
  return 'winter'
}

/**
 * Christmas Eve and Christmas Day. Asia/Shanghai, not the local season clock:
 * `seasonForDate` uses `Date#getMonth` and has no named timezone.
 */
export const CHRISTMAS_TIME_ZONE = 'Asia/Shanghai'

export function isChristmasDay(date: Date): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CHRISTMAS_TIME_ZONE,
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date)
  const month = Number(parts.find(part => part.type === 'month')?.value)
  const day = Number(parts.find(part => part.type === 'day')?.value)
  return month === 12 && (day === 24 || day === 25)
}

/** Hidden preview. Only the exact query `christmas=1` turns decorations on early. */
export function isChristmasPreview(search: string): boolean {
  return new URLSearchParams(search).get('christmas') === '1'
}

/** Winter snow plus December 24–25, or `?christmas=1` while it is still winter. */
export function christmasDecorationsEnabled(date: Date, search: string): boolean {
  if (seasonForDate(date) !== 'winter')
    return false
  return isChristmasPreview(search) || isChristmasDay(date)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function rgba(channels: string, alpha: number): string {
  return `rgba(${channels},${alpha.toFixed(3)})`
}

function isDark(): boolean {
  return document.documentElement.classList.contains('dark')
}

function titleRect(): DOMRect | null {
  const title = document.querySelector('header h1') ?? document.getElementById('site-title-link')
  if (!title)
    return null

  const rect = title.getBoundingClientRect()
  if (!rect.width)
    return null

  return rect
}

function countForArea(view: View, areaPerItem: number, min: number, max: number): number {
  const count = clamp(Math.round((view.width * view.height) / areaPerItem), min, max)
  return view.isPost ? Math.round(count * 0.4) : count
}

// Only winter uses this key. A local calendar day belongs to a single season.
function snowStart(now: Date): number {
  try {
    const saved = Number(localStorage.getItem('snow-start'))
    if (saved > 0 && saved <= now.getTime() && new Date(saved).toDateString() === now.toDateString())
      return saved
    localStorage.setItem('snow-start', String(now.getTime()))
  }
  catch {
    // Fall back to the current page's clock without writing on each frame.
  }
  return now.getTime()
}

/** Draw the six branches once at 2× the largest flake size. */
function createSnowflake(color: string): HTMLCanvasElement | null {
  const stamp = document.createElement('canvas')
  stamp.width = 48
  stamp.height = 48
  const ctx = stamp.getContext('2d')
  if (!ctx)
    return null

  ctx.translate(24, 24)
  ctx.lineWidth = 3
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  ctx.beginPath()
  for (let arm = 0; arm < 6; arm++) {
    ctx.moveTo(0, -5)
    ctx.lineTo(0, -22)
    ctx.moveTo(-6, -17)
    ctx.lineTo(0, -11)
    ctx.lineTo(6, -17)
    ctx.moveTo(0, -5)
    ctx.rotate(Math.PI / 3)
    ctx.lineTo(0, -5)
  }
  ctx.stroke()
  return stamp
}

function createWinter(view: View, christmas: boolean, startedAt: number): Scene {
  const snowflakes = christmas
    ? { light: createSnowflake('#768aac'), dark: createSnowflake('#ecf2fc') }
    : null
  let flakes: Flake[] = []
  let ground = new Float32Array(0)
  let groundDepth = 0
  let cell = 4
  let cap: SnowCap | null = null
  let capTarget = 13
  let time = 0

  function groundCell(): number {
    return view.mobile ? 3 : 4
  }

  function capShape(index: number, cols: number): number {
    const span = Math.max(1, cols - 1)
    const u = index / span
    const ends = Math.min(1, Math.sin(Math.PI * clamp(u, 0, 1)) * 3.2 + 0.15)
    const uneven = 0.86 + 0.14 * Math.sin(u * 23) * Math.sin(u * 7 + 1.3)
    return ends * uneven
  }

  function snowDepth(): number {
    const max = view.height * SNOW_HEIGHT_FRACTION
    const dusting = Math.min(max, view.mobile ? 4 : 7)
    const progress = clamp((Date.now() - startedAt) / SNOW_DURATION_MS, 0, 1)
    return dusting + (max - dusting) * progress
  }

  function spawn(anywhere: boolean): Flake {
    const depth = Math.random()
    // Seed the sparser Christmas flakes in view from the first frame.
    const top = christmas ? 0 : -view.height
    return {
      x: randomBetween(-40, view.width + 40),
      y: anywhere ? randomBetween(top, view.height) : randomBetween(-60, -8),
      r: christmas
        ? 6 + depth * (view.mobile ? 4 : 6)
        : 0.9 + depth * (view.mobile ? 1.8 : 2.4),
      vy: 22 + depth * 48,
      sway: randomBetween(0.4, 1.2),
      phase: randomBetween(0, Math.PI * 2),
      a: 0.35 + depth * 0.5,
      depth,
    }
  }

  function fillCap(scale: number): void {
    if (!cap)
      return

    for (let index = 0; index < cap.cols; index++)
      cap.heights[index] = capShape(index, cap.cols) * capTarget * scale
  }

  function buildCap(prefill: boolean): void {
    if (view.isPost)
      return
    const rect = titleRect()
    if (!rect) {
      cap = null
      return
    }

    const old = cap
    const nextCell = 2
    const cols = Math.ceil(rect.width / nextCell) + 1
    cap = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      cell: nextCell,
      cols,
      heights: new Float32Array(cols),
    }
    capTarget = view.mobile ? 8 : 13

    if (prefill || !old) {
      fillCap(0.45)
      return
    }

    for (let index = 0; index < cols; index++) {
      const sourceIndex = Math.min(old.cols - 1, Math.round(index * old.cols / cols))
      cap.heights[index] = old.heights[sourceIndex] ?? 0
    }
  }

  function relax(values: Float32Array, amount: number): void {
    for (let index = 1; index < values.length - 1; index++) {
      const average = ((values[index - 1] ?? 0) + (values[index + 1] ?? 0)) / 2
      values[index] = (values[index] ?? 0) + (average - (values[index] ?? 0)) * amount
    }
  }

  function addCap(column: number, amount: number): void {
    if (!cap)
      return

    for (let offset = -3; offset <= 3; offset++) {
      const index = column + offset
      if (index < 0 || index >= cap.cols)
        continue

      const limit = capTarget * capShape(index, cap.cols) * 1.15 + 1
      const weight = Math.exp(-(offset * offset) / 4)
      cap.heights[index] = Math.min(limit, (cap.heights[index] ?? 0) + amount * weight)
    }
  }

  function drawPile(
    ctx: CanvasRenderingContext2D,
    values: Float32Array,
    step: number,
    left: number,
    yOf: (value: number) => number,
    dark: boolean,
    isCap: boolean,
    baseY: number,
  ): void {
    let visible = false
    for (let index = 0; index < values.length; index++) {
      if ((values[index] ?? 0) > 0.4) {
        visible = true
        break
      }
    }
    if (!visible)
      return

    const bottomY = isCap ? baseY : view.height + 2
    ctx.save()
    if (!isCap && dark)
      ctx.globalAlpha = 0.25
    ctx.beginPath()
    ctx.moveTo(left, bottomY)
    for (let index = 0; index < values.length; index++)
      ctx.lineTo(left + index * step, yOf(values[index] ?? 0))
    ctx.lineTo(left + (values.length - 1) * step, bottomY)
    ctx.closePath()

    let crest = view.height
    for (let index = 0; index < values.length; index++)
      crest = Math.min(crest, yOf(values[index] ?? 0))

    const gradient = ctx.createLinearGradient(0, crest, 0, isCap ? crest + 16 : view.height)
    if (dark) {
      gradient.addColorStop(0, 'rgba(240,245,255,0.96)')
      gradient.addColorStop(1, 'rgba(196,210,232,0.86)')
    }
    else {
      gradient.addColorStop(0, 'rgba(232,238,247,0.98)')
      gradient.addColorStop(1, 'rgba(196,208,228,0.92)')
    }
    ctx.fillStyle = gradient
    if (!dark) {
      ctx.shadowColor = 'rgba(90,110,145,0.28)'
      ctx.shadowBlur = 3
      ctx.shadowOffsetY = 1
    }
    ctx.fill()
    ctx.shadowColor = 'transparent'

    ctx.beginPath()
    for (let index = 0; index < values.length; index++) {
      const x = left + index * step
      const y = yOf(values[index] ?? 0)
      if (index === 0)
        ctx.moveTo(x, y)
      else
        ctx.lineTo(x, y)
    }
    ctx.lineWidth = 1
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.55)' : 'rgba(120,138,170,0.55)'
    ctx.stroke()
    ctx.restore()
  }

  return {
    init() {
      const count = christmas
        ? countForArea(view, 18000, 24, view.mobile ? 40 : 100)
        : countForArea(view, 9000, 40, view.mobile ? 70 : 190)
      flakes = Array.from({ length: count }, () => spawn(true))
      if (view.isPost)
        return
      cell = groundCell()
      const columns = Math.ceil(view.width / cell) + 1
      ground = new Float32Array(columns)
      // Fixed profile, scaled by elapsed time so resizes and navigation keep the same snow.
      for (let index = 0; index < columns; index++) {
        const x = index * cell
        ground[index] = (1 + 0.35 * Math.sin(x * 0.011 + 0.7) + 0.18 * Math.sin(x * 0.037 + 2.1)) / 1.53
      }
      groundDepth = snowDepth()
      buildCap(true)
    },
    buildCap,
    syncTitle() {
      if (!cap)
        return

      const rect = titleRect()
      if (!rect)
        return

      cap.top = rect.top
      cap.left = rect.left
    },
    update(elapsed: number) {
      // Keep the same drift trajectory at half speed on Christmas.
      const dt = christmas ? elapsed * 0.5 : elapsed
      time += dt
      const wind = 14 + 10 * Math.sin(time * 0.23)
      if (!view.isPost)
        groundDepth = snowDepth()

      for (let index = 0; index < flakes.length; index++) {
        const flake = flakes[index]
        if (!flake)
          continue

        flake.y += flake.vy * dt
        flake.x += (wind * (0.4 + flake.depth) + Math.sin(time * flake.sway + flake.phase) * 12) * dt

        if (cap && flake.x >= cap.left - 2 && flake.x <= cap.left + cap.width + 2) {
          const column = clamp(Math.round((flake.x - cap.left) / cap.cell), 0, cap.cols - 1)
          const surface = cap.top - (cap.heights[column] ?? 0)
          if (flake.y + flake.r >= surface && flake.y < cap.top + 4) {
            addCap(column, 0.9 + flake.r * 0.5)
            flakes[index] = spawn(false)
            continue
          }
        }

        const groundSurface = view.height - (ground[Math.round(flake.x / cell)] ?? 0) * groundDepth
        if (flake.y + flake.r >= groundSurface) {
          flakes[index] = spawn(false)
          continue
        }

        if (flake.x < -60 || flake.x > view.width + 60)
          flakes[index] = spawn(false)
      }

      if (cap)
        relax(cap.heights, 0.06)
    },
    draw() {
      const dark = isDark()
      const ctx = view.back
      const stamp = dark ? snowflakes?.dark : snowflakes?.light

      if (stamp) {
        ctx.save()
        for (const { x, y, r, a } of flakes) {
          ctx.globalAlpha = a * (dark ? 0.6 : 0.8)
          ctx.drawImage(stamp, x - r, y - r, 2 * r, 2 * r)
        }
        ctx.restore()
      }
      else {
        const flakeColor = dark ? '236,242,252' : '118,138,172'
        for (const flake of flakes) {
          ctx.beginPath()
          ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2)
          ctx.fillStyle = rgba(flakeColor, dark ? flake.a * 0.9 : flake.a * 0.85)
          ctx.fill()
        }
      }

      if (!view.front)
        return

      drawPile(ctx, ground, cell, 0, value => view.height - value * groundDepth, dark, false, view.height)
      if (!cap)
        return

      const snowCap = cap
      drawPile(
        view.front,
        snowCap.heights,
        snowCap.cell,
        snowCap.left,
        value => snowCap.top - value + 1.5,
        dark,
        true,
        snowCap.top + 2,
      )
    },
    drawReduced() {
      fillCap(1)
      flakes = []
      this.draw()
    },
  }
}

function createSummer(view: View): Scene {
  let streaks: RainStreak[] = []
  let ripples: Ripple[] = []
  let mist: MistBlob[] = []
  const waterDepth = () => clamp(view.height * 0.006, 2, 6)

  function resetStreak(streak: RainStreak): void {
    const depth = Math.random()
    streak.depth = depth
    streak.x = randomBetween(-40, view.width + 80)
    streak.y = randomBetween(-120, -20)
    streak.length = 26 + depth * 34
    streak.width = 0.8 + depth * 0.9
    streak.speed = 380 + depth * 300
    streak.opacity = Math.random()
  }

  function drawMist(): void {
    if (view.isPost)
      return
    const dark = isDark()
    const ctx = view.back
    const base = dark ? '120,140,175' : '128,146,176'
    const veil = ctx.createLinearGradient(0, 0, 0, view.height)
    veil.addColorStop(0, `rgba(${base},${dark ? 0.05 : 0.035})`)
    veil.addColorStop(0.6, `rgba(${base},${dark ? 0.1 : 0.07})`)
    veil.addColorStop(1, `rgba(${base},${dark ? 0.2 : 0.15})`)
    ctx.fillStyle = veil
    ctx.fillRect(0, 0, view.width, view.height)

    for (const blob of mist) {
      const radial = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, blob.r)
      radial.addColorStop(0, rgba(base, (dark ? 0.1 : 0.08) * blob.a))
      radial.addColorStop(1, `rgba(${base},0)`)
      ctx.fillStyle = radial
      ctx.fillRect(blob.x - blob.r, blob.y - blob.r, blob.r * 2, blob.r * 2)
    }

    const depth = waterDepth()
    ctx.fillStyle = rgba(base, 0.32)
    ctx.fillRect(0, view.height - depth, view.width, depth)
  }

  return {
    init() {
      const count = countForArea(view, 26000, 28, view.mobile ? 40 : 80)
      streaks = []
      for (let index = 0; index < count; index++) {
        const streak: RainStreak = {
          x: 0,
          y: 0,
          length: 0,
          width: 0,
          speed: 0,
          opacity: 0,
          depth: 0,
        }
        resetStreak(streak)
        streak.y = randomBetween(-80, view.height)
        streaks.push(streak)
      }
      ripples = []
      mist = Array.from({ length: view.isPost ? 0 : 5 }, (_, index) => ({
        x: randomBetween(0, view.width),
        y: randomBetween(view.height * 0.35, view.height),
        r: randomBetween(view.width * 0.25, view.width * 0.5),
        vx: randomBetween(4, 10) * (index % 2 ? -1 : 1),
        a: randomBetween(0.5, 1),
      }))
    },
    update(dt: number) {
      for (const streak of streaks) {
        streak.x += SUMMER_DX * streak.speed * dt
        streak.y += SUMMER_DY * streak.speed * dt
        if (streak.y - streak.length > view.height) {
          if (!view.isPost && Math.random() < 0.35) {
            ripples.push({
              x: streak.x,
              y: view.height - waterDepth(),
              r: 1,
              max: randomBetween(6, 14) + streak.depth * 6,
              life: 0,
            })
          }
          resetStreak(streak)
        }
        else if (streak.x < -60) {
          resetStreak(streak)
        }
      }

      for (let index = ripples.length - 1; index >= 0; index--) {
        const ripple = ripples[index]
        if (!ripple)
          continue
        ripple.life += dt
        ripple.r += dt * 14
        if (ripple.life > 1.1)
          ripples.splice(index, 1)
      }

      for (const blob of mist) {
        blob.x += blob.vx * dt
        if (blob.x - blob.r > view.width)
          blob.x = -blob.r
        if (blob.x + blob.r < 0)
          blob.x = view.width + blob.r
      }
    },
    draw() {
      const dark = isDark()
      const ctx = view.back
      drawMist()

      const color = dark ? '176,196,228' : '92,112,146'
      const minOpacity = dark ? 0.26 : 0.28
      const maxOpacity = dark ? 0.48 : 0.5
      for (const streak of streaks) {
        const tailX = streak.x - SUMMER_DX * streak.length
        const tailY = streak.y - SUMMER_DY * streak.length
        const gradient = ctx.createLinearGradient(tailX, tailY, streak.x, streak.y)
        gradient.addColorStop(0, `rgba(${color},0)`)
        gradient.addColorStop(1, `rgba(${color},1)`)
        ctx.beginPath()
        ctx.moveTo(tailX, tailY)
        ctx.lineTo(streak.x, streak.y)
        ctx.lineWidth = streak.width
        ctx.globalAlpha = minOpacity + streak.opacity * (maxOpacity - minOpacity)
        ctx.strokeStyle = gradient
        ctx.stroke()
      }
      ctx.globalAlpha = 1

      for (const ripple of ripples) {
        const alpha = (1 - ripple.life / 1.1) * (dark ? 0.35 : 0.32)
        ctx.beginPath()
        ctx.ellipse(ripple.x, ripple.y, ripple.r, ripple.r * 0.32, 0, 0, Math.PI * 2)
        ctx.strokeStyle = rgba(color, alpha)
        ctx.lineWidth = 0.9
        ctx.stroke()
      }
    },
    drawReduced() {
      drawMist()
    },
  }
}

function maplePath(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.beginPath()
  ctx.moveTo(0, -1 * size)
  ctx.lineTo(0.2 * size, -0.55 * size)
  ctx.lineTo(0.62 * size, -0.7 * size)
  ctx.lineTo(0.46 * size, -0.28 * size)
  ctx.lineTo(0.95 * size, -0.1 * size)
  ctx.lineTo(0.55 * size, 0.12 * size)
  ctx.lineTo(0.62 * size, 0.42 * size)
  ctx.lineTo(0.22 * size, 0.28 * size)
  ctx.lineTo(0.1 * size, 0.5 * size)
  ctx.lineTo(0.06 * size, 1.05 * size)
  ctx.lineTo(-0.06 * size, 1.05 * size)
  ctx.lineTo(-0.1 * size, 0.5 * size)
  ctx.lineTo(-0.22 * size, 0.28 * size)
  ctx.lineTo(-0.62 * size, 0.42 * size)
  ctx.lineTo(-0.55 * size, 0.12 * size)
  ctx.lineTo(-0.95 * size, -0.1 * size)
  ctx.lineTo(-0.46 * size, -0.28 * size)
  ctx.lineTo(-0.62 * size, -0.7 * size)
  ctx.lineTo(-0.2 * size, -0.55 * size)
  ctx.closePath()
}

function ovalLeafPath(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.beginPath()
  ctx.moveTo(0, -1 * size)
  ctx.quadraticCurveTo(0.62 * size, -0.45 * size, 0.4 * size, 0.35 * size)
  ctx.quadraticCurveTo(0.22 * size, 0.75 * size, 0, 0.85 * size)
  ctx.quadraticCurveTo(-0.22 * size, 0.75 * size, -0.4 * size, 0.35 * size)
  ctx.quadraticCurveTo(-0.62 * size, -0.45 * size, 0, -1 * size)
  ctx.closePath()
}

function ginkgoPath(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.beginPath()
  ctx.moveTo(0, 0.55 * size)
  ctx.quadraticCurveTo(-0.95 * size, 0.15 * size, -0.75 * size, -0.55 * size)
  ctx.quadraticCurveTo(-0.3 * size, -0.8 * size, -0.05 * size, -0.52 * size)
  ctx.quadraticCurveTo(0.25 * size, -0.85 * size, 0.75 * size, -0.55 * size)
  ctx.quadraticCurveTo(0.95 * size, 0.15 * size, 0, 0.55 * size)
  ctx.closePath()
  ctx.moveTo(0, 0.5 * size)
  ctx.lineTo(0.05 * size, 1.1 * size)
}

function leafKind(): LeafKind {
  const roll = Math.random()
  if (roll < 0.62)
    return 'maple'
  if (roll < 0.84)
    return 'oval'
  return 'ginkgo'
}

function createAutumn(view: View): Scene {
  let leaves: Leaf[] = []
  let time = 0

  function resetLeaf(leaf: Leaf, anywhere: boolean): void {
    leaf.kind = leafKind()
    leaf.size = randomBetween(view.mobile ? 8 : 10, view.mobile ? 13 : 17)
    leaf.x = randomBetween(-30, view.width + 30)
    leaf.y = anywhere ? randomBetween(-view.height * 0.3, view.height) : randomBetween(-80, -20)
    leaf.vy = randomBetween(28, 58)
    leaf.vx = randomBetween(-18, -4)
    leaf.rot = randomBetween(0, Math.PI * 2)
    leaf.vr = randomBetween(-1.2, 1.2)
    leaf.flip = randomBetween(0, Math.PI * 2)
    leaf.vf = randomBetween(1.2, 2.6)
    leaf.sway = randomBetween(0.5, 1.1)
    leaf.phase = randomBetween(0, Math.PI * 2)
    leaf.ci = Math.floor(Math.random() * AUTUMN_LIGHT.length)
    leaf.a = randomBetween(0.62, 0.88)
  }

  return {
    init() {
      const count = countForArea(view, 48000, 12, view.mobile ? 14 : 32)
      leaves = []
      for (let index = 0; index < count; index++) {
        const leaf = {} as Leaf
        resetLeaf(leaf, true)
        leaves.push(leaf)
      }
    },
    update(dt: number) {
      time += dt
      const gust = 1 + 0.6 * Math.max(0, Math.sin(time * 0.35))
      for (const leaf of leaves) {
        leaf.y += leaf.vy * dt
        leaf.x += (leaf.vx * gust + Math.sin(time * leaf.sway + leaf.phase) * 22) * dt
        leaf.rot += leaf.vr * dt
        leaf.flip += leaf.vf * dt
        if (leaf.y - leaf.size * 1.2 > view.height || leaf.x < -60)
          resetLeaf(leaf, false)
      }
    },
    draw() {
      const dark = isDark()
      const palette = dark ? AUTUMN_DARK : AUTUMN_LIGHT
      const ctx = view.back

      for (const leaf of leaves) {
        ctx.save()
        ctx.translate(leaf.x, leaf.y)
        ctx.rotate(leaf.rot)
        ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(leaf.flip)))
        if (leaf.kind === 'maple')
          maplePath(ctx, leaf.size)
        else if (leaf.kind === 'oval')
          ovalLeafPath(ctx, leaf.size)
        else
          ginkgoPath(ctx, leaf.size)

        ctx.globalAlpha = leaf.a * (dark ? 0.9 : 0.85)
        ctx.fillStyle = palette[leaf.ci] ?? palette[0]
        ctx.fill()
        if (leaf.kind === 'ginkgo') {
          ctx.strokeStyle = palette[leaf.ci] ?? palette[0]
          ctx.lineWidth = 1
          ctx.stroke()
        }
        else {
          ctx.globalAlpha *= 0.35
          ctx.strokeStyle = dark ? '#3a1a14' : '#5a1e14'
          ctx.lineWidth = 0.7
          ctx.beginPath()
          ctx.moveTo(0, -0.7 * leaf.size)
          ctx.lineTo(0, 0.6 * leaf.size)
          ctx.stroke()
        }
        ctx.restore()
      }
      ctx.globalAlpha = 1
    },
  }
}

function petalPath(ctx: CanvasRenderingContext2D, size: number): void {
  ctx.beginPath()
  ctx.moveTo(0, 1 * size)
  ctx.bezierCurveTo(-0.75 * size, 0.55 * size, -0.62 * size, -0.55 * size, -0.16 * size, -0.82 * size)
  ctx.lineTo(0, -0.58 * size)
  ctx.lineTo(0.16 * size, -0.82 * size)
  ctx.bezierCurveTo(0.62 * size, -0.55 * size, 0.75 * size, 0.55 * size, 0, 1 * size)
  ctx.closePath()
}

function drawBlossom(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string,
  dark: boolean,
): void {
  for (let index = 0; index < 5; index++) {
    const angle = (Math.PI * 2 * index) / 5 - Math.PI / 2
    ctx.save()
    ctx.translate(x + Math.cos(angle) * size * 0.55, y + Math.sin(angle) * size * 0.55)
    ctx.rotate(angle + Math.PI / 2)
    petalPath(ctx, size * 0.62)
    ctx.fillStyle = rgba(color, dark ? 0.78 : 0.75)
    ctx.fill()
    ctx.restore()
  }
  ctx.beginPath()
  ctx.arc(x, y, size * 0.18, 0, Math.PI * 2)
  ctx.fillStyle = dark ? 'rgba(250,220,170,0.7)' : 'rgba(214,160,90,0.6)'
  ctx.fill()
}

function createSpring(view: View): Scene {
  let petals: Petal[] = []
  let gusts: Gust[] = []
  let branches: Branch[] = []
  let time = 0
  let grown = 0
  let maxGrown = 0

  function resetPetal(petal: Petal, anywhere: boolean): void {
    petal.x = randomBetween(-20, view.width + 120)
    petal.y = anywhere ? randomBetween(-40, view.height) : randomBetween(-60, -10)
    if (!anywhere && Math.random() < 0.35) {
      petal.x = view.width + randomBetween(10, 80)
      petal.y = randomBetween(-20, view.height * 0.6)
    }
    petal.size = randomBetween(5.5, 9.5)
    petal.vy = randomBetween(18, 36)
    petal.vx = randomBetween(-46, -22)
    petal.rot = randomBetween(0, Math.PI * 2)
    petal.vr = randomBetween(-1.4, 1.4)
    petal.flip = randomBetween(0, Math.PI * 2)
    petal.vf = randomBetween(1.5, 3)
    petal.phase = randomBetween(0, Math.PI * 2)
    petal.a = randomBetween(0.55, 0.82)
  }

  function newGust(anywhere: boolean): Gust {
    return {
      x: anywhere ? randomBetween(-view.width * 0.3, view.width) : view.width + randomBetween(20, 200),
      y: randomBetween(view.height * 0.05, view.height * 0.95),
      len: randomBetween(view.width * 0.12, view.width * 0.3),
      amp: randomBetween(6, 16),
      v: randomBetween(70, 130),
      a: randomBetween(0.16, 0.3),
      ph: randomBetween(0, Math.PI * 2),
    }
  }

  function buildBranches(): void {
    branches = []
    let randomState = 11
    const random = () => {
      randomState = (randomState * 16807) % 2147483647
      return randomState / 2147483647
    }

    const main = document.querySelector('main')
    const contentLeft = main ? main.getBoundingClientRect().left : view.width * 0.0725
    const header = document.querySelector('header')
    const sideLeft = header ? header.getBoundingClientRect().left : view.width
    let segments: BranchSegment[] = []

    function grow(x: number, y: number, angle: number, length: number, width: number, depth: number, start: number): void {
      const x2 = x + Math.cos(angle) * length
      const y2 = y + Math.sin(angle) * length
      const blossoms: Blossom[] = []
      if (depth <= 2) {
        const blossomCount = 1 + Math.floor(random() * 3)
        for (let index = 0; index < blossomCount; index++) {
          blossoms.push({
            u: 0.3 + random() * 0.7,
            off: (random() - 0.5) * 8,
            s: 3.2 + random() * 2.4,
          })
        }
      }
      segments.push({ x1: x, y1: y, x2, y2, w: width, t0: start, blossoms })
      if (depth <= 0)
        return

      const children = random() < 0.8 ? 2 : 1
      for (let index = 0; index < children; index++) {
        const spread = children === 1
          ? (random() - 0.5) * 0.5
          : (index === 0 ? -1 : 1) * (0.3 + random() * 0.3)
        grow(
          x2,
          y2,
          angle + spread,
          length * (0.7 + random() * 0.08),
          width * 0.68,
          depth - 1,
          start + 0.8,
        )
      }
    }

    if (!view.mobile && contentLeft >= 90) {
      const depth = contentLeft >= 150 ? 5 : 4
      segments = []
      grow(contentLeft * 0.32, view.height + 8, -Math.PI / 2 + 0.06, Math.min(120, view.height * 0.15), 4.2, depth, 0)
      branches.push({ segments, clip: [0, 0, contentLeft - 6, view.height] })
    }

    if (!view.mobile && view.width - sideLeft > 260) {
      segments = []
      grow(view.width + 6, view.height * 0.62, Math.PI + 0.55, 70, 3.2, 4, 0)
      branches.push({ segments, clip: [sideLeft + 230, 0, view.width, view.height] })
    }

    maxGrown = 0
    for (const branch of branches) {
      for (const segment of branch.segments)
        maxGrown = Math.max(maxGrown, segment.t0 + 1.6)
    }
  }

  return {
    init() {
      const count = countForArea(view, 60000, 8, view.mobile ? 12 : 24)
      petals = []
      for (let index = 0; index < count; index++) {
        const petal = {} as Petal
        resetPetal(petal, true)
        petals.push(petal)
      }
      if (view.isPost)
        return
      const gustCount = view.mobile ? 3 : 6
      gusts = Array.from({ length: gustCount }, () => newGust(true))
      buildBranches()
      grown = 0
    },
    update(dt: number) {
      time += dt
      grown = Math.min(maxGrown, grown + dt * 0.55)
      const gust = 1 + 0.5 * Math.max(0, Math.sin(time * 0.4))
      for (const petal of petals) {
        petal.y += (petal.vy + Math.sin(time * 1.3 + petal.phase) * 6) * dt
        petal.x += petal.vx * gust * dt
        petal.rot += petal.vr * dt
        petal.flip += petal.vf * dt
        if (petal.y > view.height + 20 || petal.x < -40)
          resetPetal(petal, false)
      }
      for (let index = 0; index < gusts.length; index++) {
        const gustLine = gusts[index]
        if (!gustLine)
          continue
        gustLine.x -= gustLine.v * dt
        if (gustLine.x + gustLine.len < -20)
          gusts[index] = newGust(false)
      }
    },
    draw() {
      const dark = isDark()
      const ctx = view.back
      const windColor = dark ? '190,205,230' : '110,128,160'
      for (const gustLine of gusts) {
        const steps = 28
        for (let step = 0; step < steps; step++) {
          const start = step / steps
          const end = (step + 1) / steps
          const fade = Math.sin(Math.PI * (start + end) / 2)
          ctx.beginPath()
          ctx.moveTo(
            gustLine.x + gustLine.len * start,
            gustLine.y + Math.sin(start * 5 + gustLine.ph + time * 0.6) * gustLine.amp * 0.4 - start * 18,
          )
          ctx.lineTo(
            gustLine.x + gustLine.len * end,
            gustLine.y + Math.sin(end * 5 + gustLine.ph + time * 0.6) * gustLine.amp * 0.4 - end * 18,
          )
          ctx.strokeStyle = rgba(windColor, gustLine.a * fade)
          ctx.lineWidth = 1.1
          ctx.stroke()
        }
      }

      const blossom = dark ? '236,170,190' : '226,140,168'
      for (const branch of branches) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(
          branch.clip[0],
          branch.clip[1],
          branch.clip[2] - branch.clip[0],
          branch.clip[3] - branch.clip[1],
        )
        ctx.clip()
        for (const segment of branch.segments) {
          const progress = clamp(grown - segment.t0, 0, 1)
          if (progress <= 0)
            continue

          const endX = segment.x1 + (segment.x2 - segment.x1) * progress
          const endY = segment.y1 + (segment.y2 - segment.y1) * progress
          ctx.beginPath()
          ctx.moveTo(segment.x1, segment.y1)
          ctx.lineTo(endX, endY)
          ctx.lineWidth = segment.w
          ctx.lineCap = 'round'
          ctx.strokeStyle = dark ? 'rgba(214,196,190,0.55)' : 'rgba(92,70,64,0.48)'
          ctx.stroke()
          if (progress < 1)
            continue

          const bloom = clamp((grown - segment.t0 - 1) / 0.6, 0, 1)
          if (bloom <= 0)
            continue

          for (const flower of segment.blossoms) {
            drawBlossom(
              ctx,
              segment.x1 + (segment.x2 - segment.x1) * flower.u + flower.off * 0.4,
              segment.y1 + (segment.y2 - segment.y1) * flower.u + flower.off,
              flower.s * bloom,
              blossom,
              dark,
            )
          }
        }
        ctx.restore()
      }

      for (const petal of petals) {
        ctx.save()
        ctx.translate(petal.x, petal.y)
        ctx.rotate(petal.rot)
        ctx.scale(0.45 + 0.55 * Math.abs(Math.cos(petal.flip)), 1)
        petalPath(ctx, petal.size)
        ctx.fillStyle = rgba(blossom, petal.a)
        ctx.fill()
        ctx.restore()
      }
    },
  }
}

function createScene(season: Season, view: View, christmas: boolean, now: Date): Scene {
  switch (season) {
    case 'winter': return createWinter(view, christmas, snowStart(now))
    case 'spring': return createSpring(view)
    case 'summer': return createSummer(view)
    case 'autumn': return createAutumn(view)
  }
}

export function mountSeasonalEffect(backCanvas: HTMLCanvasElement, frontCanvas: HTMLCanvasElement | null, now: Date): () => void {
  const backContext = backCanvas.getContext('2d')
  const front = frontCanvas?.getContext('2d') ?? null
  if (!backContext)
    return () => {}

  const back: CanvasRenderingContext2D = backContext
  const season = seasonForDate(now)
  const christmas = christmasDecorationsEnabled(now, window.location.search)
  backCanvas.dataset.season = season
  backCanvas.dataset.christmas = christmas ? '1' : '0'

  const view: View = {
    width: 0,
    height: 0,
    mobile: false,
    isPost: !frontCanvas,
    back,
    front,
  }
  const scene = createScene(season, view, christmas, now)
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

  let disposed = false
  let animationFrame: number | null = null
  let lastFrame: number | null = null

  function reducedMotion(): boolean {
    return document.documentElement.classList.contains('motion-reduced') || motionQuery.matches
  }

  function clearAll(): void {
    back.clearRect(0, 0, view.width, view.height)
    front?.clearRect(0, 0, view.width, view.height)
  }

  function renderStatic(): void {
    clearAll()
    scene.drawReduced?.()
  }

  function stop(): void {
    if (animationFrame !== null)
      cancelAnimationFrame(animationFrame)
    animationFrame = null
    lastFrame = null
  }

  function frame(timestamp: number): void {
    animationFrame = null
    if (disposed || document.visibilityState !== 'visible')
      return
    if (reducedMotion()) {
      renderStatic()
      return
    }

    const dt = lastFrame === null
      ? 0
      : Math.min((timestamp - lastFrame) / 1000, MAX_FRAME_DELTA_SECONDS)
    lastFrame = timestamp
    clearAll()
    scene.update(dt)
    scene.draw()
    animationFrame = requestAnimationFrame(frame)
  }

  function start(): void {
    if (reducedMotion()) {
      stop()
      renderStatic()
      return
    }
    if (animationFrame !== null)
      return

    lastFrame = null
    animationFrame = requestAnimationFrame(frame)
  }

  function resize(): void {
    view.width = window.innerWidth
    view.height = window.innerHeight
    view.mobile = view.width <= MOBILE_MAX_WIDTH

    const pixelRatio = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO)
    for (const canvas of [backCanvas, frontCanvas]) {
      if (!canvas)
        continue
      canvas.width = Math.round(view.width * pixelRatio)
      canvas.height = Math.round(view.height * pixelRatio)
    }
    back.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    front?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    scene.init()
    if (reducedMotion())
      renderStatic()
  }

  function refreshWinterCap(): void {
    if (disposed || view.isPost || !scene.buildCap)
      return

    scene.buildCap(false)
    if (reducedMotion())
      renderStatic()
  }

  function onScroll(): void {
    if (view.isPost || !scene.syncTitle)
      return

    scene.syncTitle()
    if (reducedMotion() && animationFrame === null) {
      clearAll()
      scene.draw()
    }
  }

  function onMotionChange(): void {
    stop()
    scene.init()
    start()
  }

  function onThemeChange(): void {
    if (reducedMotion())
      renderStatic()
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'visible')
      start()
    else
      stop()
  }

  function onLoad(): void {
    refreshWinterCap()
  }

  resize()
  start()

  window.addEventListener('resize', resize, { passive: true })
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('load', onLoad)
  document.addEventListener('theme-changed', onThemeChange)
  document.addEventListener('visibilitychange', onVisibilityChange)
  motionQuery.addEventListener('change', onMotionChange)
  void document.fonts?.ready.then(() => {
    refreshWinterCap()
  })

  return () => {
    disposed = true
    stop()
    window.removeEventListener('resize', resize)
    window.removeEventListener('scroll', onScroll)
    window.removeEventListener('load', onLoad)
    document.removeEventListener('theme-changed', onThemeChange)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    motionQuery.removeEventListener('change', onMotionChange)
  }
}
