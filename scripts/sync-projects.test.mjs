import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// eslint-disable-next-line test/no-import-node-test -- the sync workflow runs with Node alone
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { decide, sync } from './sync-projects.mjs'

const config = { include: [], exclude: [], curated: {} }

function repo(fullName, stars = 3, pushed = '2025-01-01') {
  const [login, name] = fullName.split('/')
  return {
    full_name: fullName,
    name,
    owner: { login },
    private: false,
    visibility: 'public',
    fork: false,
    stargazers_count: stars,
    created_at: '2024-01-01',
    pushed_at: pushed,
    topics: ['anime', 'userscript'],
  }
}

test('creators need three stars, forks need commits and private repos stay hidden', () => {
  const owned = repo('flynncao/project')
  const include = [owned.full_name]
  const low = { ...owned, stargazers_count: 2 }
  assert.equal(decide(owned, [], config).show, true)
  assert.equal(decide(low, [], config).show, false)
  assert.equal(decide({ ...owned, fork: true }, [], config).show, false)
  assert.equal(decide(low, [], { ...config, include }).show, true)
  assert.equal(decide(owned, [], { include, exclude: include }).show, false)
  assert.equal(decide({ ...owned, private: true }, [], { ...config, include }).show, false)
})

test('top ties below 30% and shares of exactly 30% qualify', () => {
  for (const project of [repo('other/project'), { ...repo('flynncao/fork'), fork: true }]) {
    function evaluate(flynncao, ...others) {
      return decide(project, [
        { login: 'FlynnCao', contributions: flynncao },
        ...others.map((contributions, i) => ({ login: `other${i}`, contributions })),
      ], config)
    }
    assert.deepEqual(evaluate(2, 2, 2, 2), { creator: false, F: 2, T: 8, M: 2, show: true })
    assert.equal(evaluate(3, 7).show, true)
    assert.equal(evaluate(29, 71).show, false)
    assert.equal(evaluate(0, 0).show, false)
  }
})

async function snapshot(t) {
  const dir = await mkdtemp(join(tmpdir(), 'projects-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return pathToFileURL(join(dir, 'projects.json'))
}

test('sync deduplicates authored repos, counts every contributor page and sorts by stars then push', async (t) => {
  const file = await snapshot(t)
  const external = repo('other/project', 3, '2026-01-01')
  const commits = [{ repository: external }, { repository: external }]
  const get = async (path) => {
    const { pathname, searchParams } = new URL(path, 'https://api.github.com')
    switch (pathname) {
      case '/users/flynncao/repos':
        return [repo('flynncao/early'), repo('flynncao/popular', 4)]
      case '/search/commits':
        return { items: commits, total_count: commits.length }
      case '/repos/other/project':
        return external
      case '/repos/other/project/contributors':
        return searchParams.get('page') === '1'
          ? Array.from({ length: 100 }, (_, i) => ({ login: `other${i}`, contributions: 1 }))
          : [{ login: 'flynncao', contributions: 1 }]
      default:
        return []
    }
  }
  await sync(get, true, config, file)
  const projects = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(projects.map(p => p.repo), ['flynncao/popular', 'other/project', 'flynncao/early'])
  assert.equal(projects[1].en, 'anime · userscript')
})

test('an API error after a successful request leaves the previous snapshot intact', async (t) => {
  const file = await snapshot(t)
  await writeFile(file, 'previous')
  const get = async (path) => {
    if (path.startsWith('/users/'))
      return [repo('flynncao/project')]
    throw new Error('Unavailable')
  }
  await assert.rejects(sync(get, true, config, file), /Unavailable/)
  assert.equal(await readFile(file, 'utf8'), 'previous')
})

test('without credentials, check public organizations and fetch explicit includes', async (t) => {
  const file = await snapshot(t)
  const included = { ...repo('other/manual', 0), description: 'Manual project' }
  const responses = {
    '/users/flynncao/repos': [repo('flynncao/small', 1)],
    '/users/flynncao/orgs': [{ login: 'group' }],
    '/orgs/group/repos': [repo('group/public'), { ...repo('group/private'), private: true }],
    '/repos/group/public/contributors': [{ login: 'flynncao', contributions: 1 }],
    '/repos/other/manual': included,
    '/repos/other/manual/contributors': [],
  }
  await sync(async path => responses[path.split('?')[0]], false, {
    ...config,
    include: ['other/manual'],
    curated: { 'other/manual': { zh: '手动收录' } },
  }, file)
  const projects = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(projects.map(p => p.repo), ['group/public', 'other/manual'])
  assert.equal(projects[1].zh, '手动收录')
  assert.equal(projects[1].en, 'Manual project')
})
