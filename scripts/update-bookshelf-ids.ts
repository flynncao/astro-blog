import { writeFileSync } from 'node:fs'
import catalog from '../src/data/bookshelf-catalog.json' with { type: 'json' }
import frozen from '../src/data/bookshelf-ids.json' with { type: 'json' }
import { assignBookIds } from '../src/lib/book-metadata.ts'

const { registry } = assignBookIds(frozen, catalog.books)
const rows = registry.map(row => `  ${JSON.stringify(row)}`)
writeFileSync(new URL('../src/data/bookshelf-ids.json', import.meta.url), `[\n${rows.join(',\n')}\n]\n`)
