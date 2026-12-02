import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createElement } from 'react'
import { ImageResponse } from 'next/og'
import { isUploadedItineraryCover, lookup } from '../lookup'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const result = await lookup(slug)
  if (result?.status !== 'published') return new Response(null, { status: 404 })

  const cover = result.itinerary.heroImageUrl
  try {
    let source: Buffer
    let contentType = 'image/jpeg'
    if (!cover) {
      source = await readFile(path.join(process.cwd(), 'public/images/itinerary-default-cover.jpg'))
    } else {
      if (!isUploadedItineraryCover(cover)) return new Response(null, { status: 404 })
      const image = await fetch(cover, {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      })
      const imageType = image.headers.get('content-type')?.split(';')[0]
      if (!image.ok || !imageType || !['image/jpeg', 'image/png', 'image/webp'].includes(imageType)) {
        return new Response(null, { status: 502 })
      }
      contentType = imageType
      source = Buffer.from(await image.arrayBuffer())
      if (source.length > 5_000_000) return new Response(null, { status: 502 })
    }
    return new ImageResponse(
      createElement('img', {
        src: `data:${contentType};base64,${source.toString('base64')}`,
        alt: '',
        width: 300,
        height: 300,
        style: { objectFit: 'cover' },
      }),
      { width: 300, height: 300, headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    return new Response(null, { status: 502 })
  }
}
