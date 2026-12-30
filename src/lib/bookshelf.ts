import catalog from '@/data/bookshelf-catalog.json'
import frozen from '@/data/bookshelf-ids.json'
import { assignBookIds } from './book-metadata'
import { dateStamp, shelfEntry } from './readings'

export const pageSize = 20
export const statuses = ['all', 'reading', 'read', 'want-to-read'] as const
export type Status = typeof statuses[number]

function shelfStatus(status: string): Exclude<Status, 'all'> {
  if (status === 'to-read')
    return 'want-to-read'
  if (status === 'reading' || status === 'read' || status === 'want-to-read')
    return status
  throw new Error(`Unknown bookshelf status: ${status}`)
}

const { ids } = assignBookIds(frozen, catalog.books)
const books = catalog.books.map((entry, i) => {
  const book = shelfEntry(entry)
  const [id, ...aliases] = ids[i]
  const sources = [...book.sources].map(source => ({ ...source, status: shelfStatus(source.status) }))
  const primary = sources.find(source => source.name === '豆瓣') ?? sources[0]
  const tags = [...new Set(sources.flatMap(source => source.tags ?? []))]
  return { ...book, id, aliases, sources, primary, tags, status: shelfStatus(book.status) }
}).sort((a, b) => (dateStamp(b.date) || 0) - (dateStamp(a.date) || 0))

export type BookEntry = typeof books[number]

export const shelves = {
  'all': books,
  'reading': books.filter(book => book.status === 'reading'),
  'read': books.filter(book => book.status === 'read'),
  'want-to-read': books.filter(book => book.status === 'want-to-read'),
}

export function pagePath(root: string, status: Status, page = 1) {
  return `${root}${status}/${page === 1 ? '' : `page/${page}/`}`
}
