import type { APIRoute } from 'astro'
import { allLocales, defaultLocale } from '@/config'
import { shelves, statuses } from '@/lib/bookshelf'

// Emit standalone index.html files so static hosts need no redirect rules.
// Fragments never reach the server, so preserve them in the browser.
export function getStaticPaths() {
  return allLocales.flatMap((lang) => {
    const root = lang === defaultLocale ? 'bookshelf/' : `${lang}/bookshelf/`
    return shelves.all.flatMap(({ id, aliases }) => {
      const paths = [
        ...aliases,
        ...statuses.flatMap(status => [id, ...aliases].map(key => `${status}/${key}`)),
      ]
      return paths.map(path => ({
        params: { bookRedirect: root + path },
        props: { destination: `/${root}${id}/` },
      }))
    })
  })
}

export const GET: APIRoute = ({ props: { destination } }) => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex">
<link rel="canonical" href="${destination}">
<script>location.replace("${destination}" + location.search + location.hash)</script>
<noscript><meta http-equiv="refresh" content="0;url=${destination}"></noscript>
<a href="${destination}">${destination}</a>`,
  { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
)
