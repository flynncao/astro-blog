import { execFileSync } from 'node:child_process'
import { readFile, rename, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'

const user = 'flynncao'
const output = new URL('../src/data/projects.json', import.meta.url)

function githubToken() {
  if (process.env.GITHUB_TOKEN)
    return process.env.GITHUB_TOKEN

  try {
    return execFileSync('gh', ['auth', 'token', '--hostname', 'github.com'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  }
  catch {
    return null
  }
}

function github(token) {
  return async (path) => {
    const response = await fetch(`https://api.github.com${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      signal: AbortSignal.timeout(30000),
    })
    if (!response.ok)
      throw new Error(`GitHub returned ${response.status} for ${path}`)

    return response.status === 204 ? [] : response.json()
  }
}

async function list(get, path, query = {}) {
  const results = []
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({ ...query, per_page: 100, page })
    const url = `${path}?${params}`
    let data = await get(url)
    // GitHub search can time out with a 200 response and only partial matches.
    if (data.incomplete_results) {
      await delay(2000)
      data = await get(url)
    }
    if (data.incomplete_results || data.total_count > 1000)
      throw new Error('GitHub commit search returned incomplete results')

    const items = path === '/search/commits' ? data.items : data
    if (!Array.isArray(items))
      throw new Error(`Expected a GitHub list for ${path}`)
    results.push(...items)
    if (data.total_count === results.length || items.length < 100) {
      if (data.total_count != null && results.length !== data.total_count)
        throw new Error('GitHub commit search count changed during sync')
      return results
    }
  }
}

async function candidates(get, authenticated, include) {
  const owned = await list(get, `/users/${user}/repos`, { type: 'owner' })
  if (!owned.length)
    throw new Error('GitHub returned no owned repositories')

  const repos = new Map()
  function add(repo) {
    if (!repo.private && repo.visibility === 'public')
      repos.set(repo.full_name.toLowerCase(), repo)
  }
  owned.forEach(add)

  const names = new Set(include)
  if (authenticated) {
    // Search by author so discovery also works with a repository-scoped workflow token.
    const commits = await list(get, '/search/commits', { q: `author:${user} -user:${user} is:public` })
    for (const { repository } of commits) {
      if (!repository.private)
        names.add(repository.full_name.toLowerCase())
    }
  }
  else {
    const orgs = await list(get, `/users/${user}/orgs`)
    for (const org of orgs) {
      const orgRepos = await list(get, `/orgs/${org.login}/repos`, { type: 'public' })
      orgRepos.forEach(add)
    }
  }

  for (const name of names) {
    if (!repos.has(name))
      add(await get(`/repos/${name}`))
  }
  return [...repos.values()].sort((a, b) =>
    b.stargazers_count - a.stargazers_count
    || (b.pushed_at ?? '').localeCompare(a.pushed_at ?? '')
    || a.full_name.localeCompare(b.full_name))
}

// Public repos qualify at 3+ stars if owned and not forked, or if flynncao
// leads (ties count) or has >=30% of all listed default-branch commits.
// F = flynncao's count, T = total, M = maximum. Exclude wins over include.
export function decide(repo, contributors, { include, exclude }) {
  const key = repo.full_name.toLowerCase()
  const creator = repo.owner.login.toLowerCase() === user && !repo.fork
  let F = 0
  let T = 0
  let M = 0
  for (const { login, contributions } of contributors) {
    if (login?.toLowerCase() === user)
      F += contributions
    T += contributions
    M = Math.max(M, contributions)
  }
  const main = F > 0 && (F === M || F / T >= 0.30)
  const qualifies = repo.stargazers_count >= 3 && (creator || main)
  const show = !repo.private && !exclude.includes(key) && (include.includes(key) || qualifies)
  return { creator, F, T, M, show }
}

export async function sync(get, authenticated, config, destination) {
  const include = config.include.map(name => name.toLowerCase())
  const exclude = config.exclude.map(name => name.toLowerCase())
  const repos = await candidates(get, authenticated, include)
  const projects = []
  process.stdout.write(`Checked ${repos.length} public repositories\nRepo\tStars\tCreator\tF\tT\tM\tDecision\n`)
  for (const repo of repos) {
    const { full_name: name, stargazers_count: stars } = repo
    const key = name.toLowerCase()
    if (stars < 3 && !include.includes(key))
      continue

    const contributors = await list(get, `/repos/${name}/contributors`)
    const { creator, F, T, M, show } = decide(repo, contributors, { include, exclude })
    process.stdout.write(`${name}\t${stars}\t${creator}\t${F}\t${T}\t${M}\t${show ? 'show' : 'hide'}\n`)
    if (!show)
      continue

    const curated = config.curated[key]
    const description = repo.description?.trim() || repo.topics?.join(' · ') || name
    projects.push({
      repo: name,
      title: curated?.title ?? repo.name,
      zh: curated?.zh ?? description,
      en: curated?.en ?? description,
      stars,
      language: repo.language ?? null,
      year: repo.created_at.slice(0, 4),
      links: curated?.links ?? [],
    })
  }

  // Only replace the snapshot after every page and contributor request has succeeded.
  const temporary = new URL(`${destination.href}.tmp`)
  await writeFile(temporary, `${JSON.stringify(projects, null, 2)}\n`)
  await rename(temporary, destination)
}

if (import.meta.main) {
  const token = githubToken()
  const overrides = JSON.parse(await readFile(new URL('../src/data/projects-overrides.json', import.meta.url), 'utf8'))
  await sync(github(token), !!token, overrides, output)
}
