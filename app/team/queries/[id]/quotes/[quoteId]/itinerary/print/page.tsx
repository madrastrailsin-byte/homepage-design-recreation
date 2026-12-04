import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createSupabaseSessionClient } from '@/lib/supabase/session'
import { buildPublicPayload } from '@/lib/team/publicItinerary'
import ItineraryDocument from '@/app/itinerary/[slug]/ItineraryDocument'
import { lookup } from '@/app/itinerary/[slug]/lookup'
import PrintButton from './PrintButton'

export const dynamic = 'force-dynamic'

export default async function PrivatePrintPage({
  params,
}: {
  params: Promise<{ id: string; quoteId: string }>
}) {
  const { id, quoteId } = await params
  const supabase = await createSupabaseSessionClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/team/login')

  const { data: member } = await supabase
    .from('team_members').select('user_id')
    .eq('user_id', user.id).maybeSingle()

  if (!member) notFound()

  const { data: query } = await supabase
    .from('team_queries')
    .select('customer_name,reference,destination,travel_date,owner_id')
    .eq('id', id).maybeSingle()

  const { data: quote } = await supabase
    .from('team_vendor_quotes')
    .select('options,travellers,itinerary')
    .eq('id', quoteId).eq('query_id', id).maybeSingle()

  if (!query || !quote) notFound()

  const back = `/team/queries/${id}/quotes/${quoteId}/itinerary`

  try {
    const [{ data: agent }, { data: publication }] = await Promise.all([
      supabase.from('team_members').select('display_name,phone_number')
        .eq('user_id', query.owner_id).maybeSingle(),
      supabase.from('team_shared_itineraries').select('slug')
        .eq('query_id', id).eq('quote_id', quoteId).eq('is_published', true).maybeSingle(),
    ])

    const consultant = agent?.display_name && agent?.phone_number
      ? { name: agent.display_name, phone: agent.phone_number }
      : undefined

    const payload = buildPublicPayload(
      quote.itinerary, query, quote, consultant, 'preview'
    )

    const published = publication ? await lookup(publication.slug) : null
    if (published?.status === 'published' &&
      published.itinerary.options.length === payload.options.length &&
      published.itinerary.options.every((option, index) => {
        const draft = payload.options[index]
        return option.name === draft.name &&
          Math.ceil(option.prices.totalWithFlights) === Math.ceil(draft.prices.totalWithFlights)
      })) {
      payload.revision = published.itinerary.revision
    }

    return (
      <>
        <div className="flex items-center justify-between bg-[#eeece5] px-6 py-3 text-sm text-[#153e40] print:hidden">
          <Link href={back} className="rounded-full border border-[#d8d5cd] px-5 py-2 text-sm">← Back to editor</Link>

          <PrintButton />
        </div>

        {payload.options.some(option => !option.prices.packageLines &&
          (option.prices.landBeforeTax ?? 0) + (option.prices.discountInr ?? 0) > 0) && (
          <p className="bg-[#eeece5] px-6 pb-3 text-sm text-[#153e40] print:hidden">
            This quote has saved totals only. Open Pricing Calculator and select Save Prices &amp; Continue to Itinerary to generate the itemized prices.
          </p>
        )}
        <ItineraryDocument p={payload} />
      </>
    )
  } catch (error) {
    return (
      <main className="min-h-screen bg-[#f5f3ec] p-10 text-[#e8e6df]">
        <Link href={back} className="rounded-full border border-[#d8d5cd] px-5 py-2 text-sm">← Back to editor</Link>
        <h1 className="mt-8 text-2xl">Complete itinerary details</h1>
        <p className="mt-4">{error instanceof Error ? error.message : 'Preview unavailable.'}</p>
      </main>
    )
  }
}
