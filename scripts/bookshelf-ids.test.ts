import assert from 'node:assert/strict'
// eslint-disable-next-line test/no-import-node-test -- the catalog workflow runs with Node alone
import { it } from 'node:test'
import catalog from '../src/data/bookshelf-catalog.json' with { type: 'json' }
import frozen from '../src/data/bookshelf-ids.json' with { type: 'json' }
import { assignBookIds } from '../src/lib/book-metadata.ts'

const douban = { name: '豆瓣', url: 'https://book.douban.com/subject/123/' }
const goodreads = { name: 'Goodreads', url: 'https://www.goodreads.com/book/show/456-title' }

it('the registered catalog has one distinct permanent ID per book', () => {
  const { registry, ids } = assignBookIds(frozen, catalog.books)
  assert.deepEqual(registry, frozen)
  assert.equal(new Set(ids.map(([id]) => id)).size, catalog.books.length)
  for (const [id, ...aliases] of ids) {
    assert.match(id, /^book-[a-f0-9]{12}$/)
    assert.ok(aliases.length)
    for (const alias of aliases)
      assert.match(alias, /^book-(?:douban|goodreads)-\d+$/)
  }
})

it('a legacy dual-source row keeps both aliases under one ID', () => {
  const aliases = ['book-douban-123', 'book-goodreads-456']
  const { ids: [[id, ...saved]] } = assignBookIds([aliases], [{ sources: [goodreads, douban] }])
  assert.match(id, /^book-[a-f0-9]{12}$/)
  assert.deepEqual(saved, aliases)
})

it('adding another edition and later rereading it preserves the original ID', () => {
  const first = assignBookIds([], [{ sources: [goodreads] }])
  const both = assignBookIds(first.registry, [{ sources: [douban, goodreads] }])
  const reread = assignBookIds(both.registry, [{ sources: [douban] }])
  assert.deepEqual(reread.ids, [[first.ids[0][0], 'book-goodreads-456', 'book-douban-123']])
  assert.deepEqual(reread.registry, both.registry)
})

it('reordering separate entries with the same title preserves both identities', () => {
  const books = [douban, goodreads].map(source => ({ title: 'Same title', sources: [source] }))
  const first = assignBookIds([], books)
  assert.notEqual(first.ids[0][0], first.ids[1][0])
  assert.deepEqual(assignBookIds(first.registry, books.reverse()).ids, [...first.ids].reverse())
  assert.throws(() => assignBookIds(first.registry, [books[0], books[0]]), /share an ID/)
  assert.throws(() => assignBookIds(first.registry, [{ sources: [douban, goodreads] }]), /Conflicting/)
})
