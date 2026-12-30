import type { APIRoute } from 'astro'
import { shelves, statuses } from '@/lib/bookshelf'

export function getStaticPaths() {
  return statuses.map(status => ({
    params: { status },
    props: {
      index: shelves[status].map(({ id, title, titleAlt, author, tags }) => ({
        id,
        fields: [title, titleAlt, author].filter(Boolean),
        tags,
      })),
    },
  }))
}

export const GET: APIRoute = ({ props }) => Response.json(props.index)
