interface SearchEntry {
  id: string
  fields: string[]
  tags: string[]
}

function syncLanguageLink(shelf: HTMLElement) {
  const link = document.querySelector<HTMLAnchorElement>('#language-switcher')
  if (link) {
    const suffix = location.pathname.replace(/\/?$/, '/').slice(shelf.dataset.shelf!.length)
    link.href = shelf.dataset.otherRoot + suffix + location.search + location.hash
  }
}

async function copyLink(event: MouseEvent) {
  const button = event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-copy]')
  if (!button || button.classList.contains('copied'))
    return

  const url = new URL(button.dataset.copy!, location.origin).href
  try {
    await navigator.clipboard.writeText(url)
    button.classList.add('copied')
    setTimeout(() => button.classList.remove('copied'), 1500)
  }
  catch {
    // Offer the same URL for manual copying if the browser denies clipboard access.
    // eslint-disable-next-line no-alert
    window.prompt(button.title, url)
  }
}

async function fetchPage(url: string) {
  const response = await fetch(url)
  if (!response.ok)
    throw new Error(`Cannot load ${url}`)
  return response
}

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/^#/, '').trim()
}

function setupSearch(shelf: HTMLElement, container: HTMLElement) {
  const form = container.querySelector('form')!
  const input = form.querySelector('input')!
  const list = container.querySelector<HTMLElement>('#book-list')!
  const note = container.querySelector<HTMLElement>('#search-note')!
  const error = container.querySelector<HTMLElement>('#search-error')!
  const filters = container.querySelectorAll<HTMLAnchorElement>('[data-filter]')
  const status = container.querySelector('[data-filter][aria-current]')!.textContent!
  const pagination = container.querySelector<HTMLElement>('.pagination')
  const size = Number(container.dataset.size)
  const initialPage = Number(container.dataset.page)
  const params = new URLSearchParams(location.search)
  const tag = normalize(params.get('tag') ?? '')
  input.value = params.get('q') ?? ''

  // Search only loads metadata for the current status. Reuse the rendered
  // cards from the static pages containing the current slice of results.
  let index: Promise<SearchEntry[]> | undefined
  const cache = new Map<number, Promise<Element[]>>()
  cache.set(initialPage, Promise.resolve(Array.from(list.children)))
  function loadPage(page: number) {
    if (!cache.has(page)) {
      const url = page === 1 ? form.action : `${form.action}page/${page}/`
      cache.set(page, fetchPage(url).then(async (response) => {
        const template = document.createElement('template')
        template.innerHTML = await response.text()
        return Array.from(template.content.querySelectorAll('#book-list > .book'))
      }))
    }
    return cache.get(page)!
  }

  let revision = 0
  async function search(requestedPage: number) {
    const current = ++revision
    const query = normalize(input.value)
    const url = new URL(location.href)
    if (query)
      url.searchParams.set('q', input.value.trim())
    else
      url.searchParams.delete('q')

    error.hidden = true
    list.setAttribute('aria-busy', 'true')
    try {
      index ??= fetchPage(`/bookshelf/${container.dataset.status}/search.json`).then(response => response.json())
      const entries = await index
      if (current !== revision)
        return

      const matches = entries.map((entry, i) => ({ ...entry, page: 1 + Math.floor(i / size) }))
        .filter(({ tags, fields }) => (!tag || tags.some(value => normalize(value) === tag))
          && (!query || [...tags, ...fields].some(value => normalize(value).includes(query))))
      const pages = Math.ceil(matches.length / size)
      const page = requestedPage > pages ? 1 : requestedPage
      const slice = matches.slice((page - 1) * size, page * size)
      const cards = await Promise.all(slice.map(async ({ id, page }) => {
        const card = (await loadPage(page)).find(item => item.id === id)
        if (!card)
          throw new Error(`Missing book ${id}`)
        return card
      }))
      if (current !== revision || !shelf.isConnected)
        return

      url.pathname = new URL(form.action).pathname + (page > 1 ? `page/${page}/` : '')
      history.replaceState(history.state, '', url)
      syncLanguageLink(shelf)
      filters.forEach((link) => {
        link.search = url.search
      })
      if (pagination) {
        pagination.hidden = pages <= 1
        pagination.querySelectorAll('a').forEach((link, i) => {
          link.hidden = i >= pages
          link.search = url.search
          if (i + 1 === page)
            link.setAttribute('aria-current', 'page')
          else
            link.removeAttribute('aria-current')
        })
      }
      note.hidden = !tag && !query
      note.querySelector('span')!.textContent = [tag && container.dataset.tagNote + tag, query && container.dataset.queryNote + query].filter(Boolean).join(' · ')
      container.querySelector<HTMLElement>('#no-matches')!.hidden = matches.length > 0
      container.querySelector('#results')!.textContent = document.documentElement.matches(':lang(en)')
        ? `${status}, ${matches.length} ${matches.length === 1 ? 'book' : 'books'}`
        : `${status}，共 ${matches.length} 本`
      list.replaceChildren(...cards)
    }
    catch {
      if (current === revision) {
        index = undefined
        cache.clear()
        error.hidden = false
      }
    }
    finally {
      if (current === revision)
        list.removeAttribute('aria-busy')
    }
  }

  let timer: number
  input.addEventListener('input', () => {
    revision++
    clearTimeout(timer)
    timer = window.setTimeout(() => search(1), 150)
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    clearTimeout(timer)
    search(1)
  })
  if (params.has('q') || params.has('tag'))
    search(initialPage)
}

export function setupBookshelf() {
  const shelf = document.querySelector<HTMLElement>('[data-shelf]')
  if (!shelf)
    return

  const root = shelf.dataset.shelf!
  const legacy = location.hash.match(/^#(book-(?:douban|goodreads)-\d+)$/)
  if (legacy) {
    location.replace(`${root}${legacy[1]}/${location.search}`)
    return
  }
  const params = new URLSearchParams(location.search)
  if (`${location.pathname.replace(/\/$/, '')}/` === root && (params.has('q') || params.has('tag'))) {
    location.replace(`${root}all/${location.search}${location.hash}`)
    return
  }

  syncLanguageLink(shelf)
  if (/^#review(?:-douban|-goodreads)?$/.test(location.hash)) {
    const target = document.getElementById(location.hash.slice(1))
    const review = target?.querySelector('details')
    if (review)
      review.open = true
    target?.scrollIntoView()
  }
  if (shelf.dataset.ready)
    return
  shelf.dataset.ready = 'true'
  shelf.addEventListener('click', copyLink)
  const list = shelf.querySelector<HTMLElement>('[data-list]')
  if (list)
    setupSearch(shelf, list)
}
