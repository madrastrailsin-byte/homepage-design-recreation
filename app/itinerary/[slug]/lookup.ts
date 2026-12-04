import { cache } from 'react'
import { createSupabaseSessionClient } from '../../../lib/supabase/session'
import type { PublicItineraryPayload } from '../../../lib/team/publicItinerary'
import { publicItinerarySchema } from '../../../lib/team/publicItineraryValidation'

type Lookup =
  | { status: 'published'; itinerary: PublicItineraryPayload }
  | { status: 'unavailable' }
  | null

export const lookup = cache(async (slug: string): Promise<Lookup> => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) return null
  const supabase = await createSupabaseSessionClient()
  const { data, error } = await supabase.rpc('get_shared_itinerary', { p_slug: slug })
  if (error || !data || typeof data !== 'object') return null
  const result = data as { status?: unknown; payload?: unknown }
  if (result.status === 'unavailable') return { status: 'unavailable' }
  if (result.status !== 'published') return null
  const payload = publicItinerarySchema.safeParse(result.payload)
  return payload.success ? { status: 'published', itinerary: payload.data } : null
})

export function isUploadedItineraryCover(cover: string): boolean {
  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!storage?.startsWith('https://')) return false
  try {
    const image = new URL(cover)
    const bucket = new URL('/storage/v1/object/public/itinerary-covers/', storage)
    return image.origin === bucket.origin && image.pathname.startsWith(bucket.pathname)
      && !image.username && !image.password && !image.search && !image.hash
  } catch {
    return false
  }
}
