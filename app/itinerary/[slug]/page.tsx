import type { Metadata } from 'next'
import { cache } from 'react'
import { notFound } from 'next/navigation'
import { createSupabaseSessionClient } from '../../../lib/supabase/session'
import ItineraryDocument, { itineraryCoverUrl } from './ItineraryDocument'
import { isPublicItineraryPayload, type PublicItineraryPayload } from '../../../lib/team/publicItinerary'
import styles from './itinerary-print.module.css'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }
type Lookup =
  | { status: 'published'; itinerary: PublicItineraryPayload }
  | { status: 'unavailable' }
  | null

const lookup = cache(async (slug: string): Promise<Lookup> => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) return null
  const supabase = await createSupabaseSessionClient()
  const { data, error } = await supabase.rpc('get_shared_itinerary', { p_slug: slug })
  if (error || !data || typeof data !== 'object') return null
  const result = data as { status?: unknown; payload?: unknown }
  if (result.status === 'unavailable') return { status: 'unavailable' }
  if (result.status !== 'published' || !isPublicItineraryPayload(result.payload)) return null
  return { status: 'published', itinerary: result.payload }
})

type ShareMetadataParams = Params & { searchParams: Promise<{ preview?: string | string[]; compact?: string | string[] }> }

export async function generateMetadata({ params, searchParams }: ShareMetadataParams): Promise<Metadata> {
  const { slug } = await params
  const result = await lookup(slug)
  const robots = { index: false, follow: false }
  if (!result || result.status !== 'published') return {
    title: { absolute: 'Itinerary Temporarily Unavailable | MadrasTrails' },
    robots,
    alternates: null,
    openGraph: null,
    twitter: null,
  }

  const { destination, heroImageUrl } = result.itinerary
  const title = `${destination} | Your Bespoke Journey`
  const description = 'Curated stays. Signature experiences. A journey designed exclusively for you.'
  const { preview, compact } = await searchParams
  const itineraryPath = `/itinerary/${slug}`
  // A versioned share link needs a distinct identity for preview crawlers.
  const versionedPath = typeof preview === 'string' && /^[1-9][0-9]{0,8}$/.test(preview)
    ? `${itineraryPath}?preview=${preview}`
    : itineraryPath
  const cover = itineraryCoverUrl(heroImageUrl)
  const isDefaultCover = cover.startsWith('/')
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const uploadedCoverPrefix = supabaseUrl?.startsWith('https://')
    ? new URL('/storage/v1/object/public/itinerary-covers/', supabaseUrl).href
    : undefined
  const useThumbnail = compact === '1' && (isDefaultCover || (
    uploadedCoverPrefix !== undefined && cover.startsWith(uploadedCoverPrefix) && !/[?#]/.test(cover)
  ))
  const canonical = compact === '1'
    ? `${versionedPath}${versionedPath.includes('?') ? '&' : '?'}compact=1`
    : versionedPath
  const image = {
    url: useThumbnail ? `/_next/image?${new URLSearchParams({ url: cover, w: '256', q: '75' })}` : cover,
    alt: isDefaultCover ? 'MadrasTrails itinerary cover' : `${destination} itinerary cover`,
    ...(isDefaultCover && !useThumbnail ? { type: 'image/jpeg', width: 1086, height: 1448 } : {}),
  }

  return {
    title: { absolute: title },
    description,
    robots,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, siteName: 'MadrasTrails', type: 'website', images: [image] },
    twitter: { card: 'summary', title, description, images: [image] },
  }
}

export default async function SharedItineraryPage({ params }: Params) {
  const { slug } = await params
  const result = await lookup(slug)
  if (!result) notFound()
  if (result.status === 'unavailable') return (
    <main className={styles.unavailableCanvas}>
      <div className={styles.unavailableCard}>
        <img src="/images/madrastrails-itinerary-logo.png" alt="MadrasTrails" className={styles.unavailableBrand} />
        <h1 className="font-serif">Itinerary Temporarily Unavailable</h1>
        <p>This itinerary is being updated. Please contact MadrasTrails for assistance.</p>
      </div>
    </main>
  )

  return <ItineraryDocument p={result.itinerary} />
}
