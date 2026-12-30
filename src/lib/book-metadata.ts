import { createHash } from 'node:crypto'

interface BookSource {
  name: string
  url: string
}

function sourceId(source: BookSource) {
  const slug = new URL(source.url).pathname.split('/').filter(Boolean).pop()
  const id = slug?.match(/^\d+/)?.[0]
  if (!id)
    throw new Error(`Missing book ID in ${source.url}`)
  return `book-${source.name === '豆瓣' ? 'douban' : 'goodreads'}-${id}`
}

// A build and the catalog sync must mint the same token before it is frozen.
// Once recorded, any known alias is enough to recover the original ID.
function newBookId(aliases: string[]) {
  const seed = [...aliases].sort().join(' ')
  return `book-${createHash('sha256').update(seed).digest('hex').slice(0, 12)}`
}

// Each row is [permanent ID, ...aliases]. Never match by title or language.
export function assignBookIds(frozen: string[][], books: { sources: BookSource[] }[]) {
  const rows = frozen.map(row => /^book-(?:douban|goodreads)-/.test(row[0])
    ? [newBookId(row), ...row]
    : [...row])
  const byKey = new Map<string, string[]>()
  for (const row of rows) {
    for (const key of row) {
      if (byKey.has(key))
        throw new Error(`Duplicate bookshelf ID: ${key}`)
      byKey.set(key, row)
    }
  }
  const active = new Set<string>()
  const ids = books.map(({ sources }) => {
    const keys = sources.map(sourceId)
    if (!keys.length)
      throw new Error('Missing book sources')

    // Never silently retire an existing permalink if two registered books conflict.
    const matches = new Set(keys.map(key => byKey.get(key)).filter(row => row !== undefined))
    if (matches.size > 1)
      throw new Error(`Conflicting permanent book IDs for ${keys.join(', ')}`)
    let [row] = matches
    if (!row) {
      const id = newBookId(keys)
      if (byKey.has(id))
        throw new Error(`Duplicate bookshelf ID: ${id}`)
      row = [id]
      rows.push(row)
      byKey.set(id, row)
    }
    if (active.has(row[0]))
      throw new Error(`Multiple catalog entries share an ID: ${keys.join(', ')}`)
    active.add(row[0])
    for (const key of keys) {
      if (!byKey.has(key)) {
        row.push(key)
        byKey.set(key, row)
      }
    }
    return row
  })
  return { ids, registry: rows }
}
