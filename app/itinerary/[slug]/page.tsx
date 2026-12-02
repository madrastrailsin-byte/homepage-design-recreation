import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import ItineraryDocument, { itineraryCoverUrl } from './ItineraryDocument'
import { isUploadedItineraryCover, lookup } from './lookup'
import styles from './itinerary-print.module.css'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }
type ShareMetadataParams = Params & { searchParams: Promise<{ preview?: string | string[]; compact?: string | string[]; square?: string | string[] }> }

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
  const { preview, compact, square } = await searchParams
  const itineraryPath = `/itinerary/${slug}`
  // A versioned share link needs a distinct identity for preview crawlers.
  const versionedPath = typeof preview === 'string' && /^[1-9][0-9]{0,8}$/.test(preview)
    ? `${itineraryPath}?preview=${preview}`
    : itineraryPath
  const cover = itineraryCoverUrl(heroImageUrl)
  const isDefaultCover = cover.startsWith('/')
  const canResize = isDefaultCover || isUploadedItineraryCover(cover)
  const useSquare = square === '1' && canResize
  const useThumbnail = compact === '1' && canResize && !useSquare
  const shareParams = new URLSearchParams(versionedPath.split('?')[1])
  if (compact === '1') shareParams.set('compact', '1')
  if (square === '1') shareParams.set('square', '1')
  const canonical = shareParams.size ? `${itineraryPath}?${shareParams}` : itineraryPath
  const resizedCover = `/_next/image?${new URLSearchParams({ url: cover, w: '256', q: '75' })}`
  const image = {
    url: useSquare ? `${itineraryPath}/share-image` : useThumbnail ? resizedCover : cover,
    alt: isDefaultCover ? 'MadrasTrails itinerary cover' : `${destination} itinerary cover`,
    ...(useSquare ? { type: 'image/jpeg', width: 300, height: 300 } : {}),
    ...(isDefaultCover && !useThumbnail && !useSquare ? { type: 'image/jpeg', width: 1086, height: 1448 } : {}),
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
