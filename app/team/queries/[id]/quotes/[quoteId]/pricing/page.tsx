import { notFound, redirect } from 'next/navigation'
import { createSupabaseSessionClient } from '../../../../../../../lib/supabase/session'
import { isInFollowUp, usesNewQuote } from '@/lib/team/bookingWorkflow'
import PricingCalculator from './PricingCalculator'
import { pricingReviewQuote } from './pricingReviewQuote'

export default async function PricingPage({ params }: {
  params: Promise<{ id: string; quoteId: string }>
}) {
  const { id, quoteId } = await params
  if (process.env.NODE_ENV === 'development' && process.env.CRM_PRICING_REVIEW === '1' &&
    id === pricingReviewQuote.queryId && quoteId === pricingReviewQuote.id) {
    return <PricingCalculator reviewQuote={pricingReviewQuote} />
  }
  const supabase = await createSupabaseSessionClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) redirect('/team/login')
  const { data: quote } = await supabase.from('team_vendor_quotes')
    .select('id').eq('id', quoteId).eq('query_id', id).maybeSingle()
  const { data: booking } = await supabase.from('team_queries')
    .select('id,status,trip_type').eq('id', id).maybeSingle()
  if (!quote || !booking) notFound()
  return <PricingCalculator newQuote={usesNewQuote(booking)} refined={isInFollowUp(booking)} tripType={booking.trip_type} />
}
