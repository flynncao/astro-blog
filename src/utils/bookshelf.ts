const BOOKSHELF_URL = import.meta.env.PUBLIC_BOOKSHELF_URL || 'https://books.flynncao.uk/'

// Absolute URLs are returned as-is; relative settings are based on the homepage path.
export function getBookshelfUrl(pathname: string) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(BOOKSHELF_URL))
    return BOOKSHELF_URL

  const depth = pathname.split('/').filter(Boolean).length
  return '../'.repeat(depth) + BOOKSHELF_URL
}
