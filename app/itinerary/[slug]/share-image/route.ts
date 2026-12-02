import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { isUploadedItineraryCover, lookup } from '../lookup'

export const runtime = 'nodejs'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const result = await lookup(slug)
  if (result?.status !== 'published') return new Response(null, { status: 404 })

  const cover = result.itinerary.heroImageUrl
  try {
    let source: Buffer
    if (!cover) {
      source = await readFile(path.join(process.cwd(), 'public/images/itinerary-default-cover.jpg'))
    } else {
      if (!isUploadedItineraryCover(cover)) return new Response(null, { status: 404 })
      const image = await fetch(cover, {
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      })
      if (!image.ok || !image.headers.get('content-type')?.startsWith('image/')) {
        return new Response(null, { status: 502 })
      }
      source = Buffer.from(await image.arrayBuffer())
      if (source.length > 5_000_000) return new Response(null, { status: 502 })
    }
    const thumbnail = await sharp(source, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize(300, 300, { fit: 'cover' })
      .jpeg({ quality: 82 })
      .toBuffer()
    return new Response(new Uint8Array(thumbnail), {
      headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
    })
  } catch {
    return new Response(null, { status: 502 })
  }
}
