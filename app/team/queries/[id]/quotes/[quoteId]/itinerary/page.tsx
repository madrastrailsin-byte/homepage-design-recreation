import { notFound, redirect } from 'next/navigation'
import { createSupabaseSessionClient } from '../../../../../../../lib/supabase/session'
import ItineraryBuilder from './ItineraryBuilder'
import PricingReviewItinerary from './PricingReviewItinerary'
import { pricingReviewQuote } from '../pricing/pricingReviewQuote'

export default async function ItineraryPage({ params }: {
  params: Promise<{ id: string; quoteId: string }>
}) {
  const { id, quoteId } = await params
  if (process.env.NODE_ENV === 'development' && process.env.CRM_PRICING_REVIEW === '1' &&
    id === pricingReviewQuote.queryId && quoteId === pricingReviewQuote.id) {
    return <PricingReviewItinerary pricingHref={`/team/queries/${id}/quotes/${quoteId}/pricing`} />
  }
  const supabase = await createSupabaseSessionClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) redirect('/team/login')

  // Existing Supabase RLS enforces that the signed-in user can access this query.
  const { data: quote } = await supabase.from('team_vendor_quotes')
    .select('id').eq('id', quoteId).eq('query_id', id).maybeSingle()
  if (!quote) notFound()
  return <ItineraryBuilder />
}
