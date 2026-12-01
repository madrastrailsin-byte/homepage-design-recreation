import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { createSupabaseSessionClient } from '../../../lib/supabase/session'
import ItineraryDocument from './ItineraryDocument'
import { isPublicItineraryPayload, type PublicItineraryPayload } from '../../../lib/team/publicItinerary'
import styles from './itinerary-print.module.css'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ slug: string }> }
type Lookup =
  | { status: 'published'; itinerary: PublicItineraryPayload }
  | { status: 'unavailable' }
  | null

async function lookup(slug: string): Promise<Lookup> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) return null
  const supabase = await createSupabaseSessionClient()
  const { data, error } = await supabase.rpc('get_shared_itinerary', { p_slug: slug })
  if (error || !data || typeof data !== 'object') return null
  const result = data as { status?: unknown; payload?: unknown }
  if (result.status === 'unavailable') return { status: 'unavailable' }
  if (result.status !== 'published' || !isPublicItineraryPayload(result.payload)) return null
  return { status: 'published', itinerary: result.payload }
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params
  const result = await lookup(slug)
  if (!result || result.status !== 'published') return {
    title: 'Itinerary Temporarily Unavailable | MadrasTrails',
    robots: { index: false, follow: false },
  }
  const p = result.itinerary
  const title = `${p.title} | MadrasTrails`
  const description = `A thoughtfully curated ${p.destination} journey by MadrasTrails.`
  return {
    title, description, robots: { index: false, follow: false },
    openGraph: {
      title, description, type: 'website',
      ...(p.heroImageUrl ? { images: [{ url: p.heroImageUrl }] } : {}),
    },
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
