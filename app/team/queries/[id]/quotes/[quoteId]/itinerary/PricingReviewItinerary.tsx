'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import ItineraryDocument from '@/app/itinerary/[slug]/ItineraryDocument'
import type { PublicPriceSnapshot } from '@/lib/team/itineraryPricing'

export default function PricingReviewItinerary({ pricingHref }: { pricingHref: string }) {
  const [baseOnly, setBaseOnly] = useState(true)
  const [prices, setPrices] = useState<(PublicPriceSnapshot & { reviewWarnings?: string[] }) | null>(null)
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('crm-pricing-review-itinerary')
      if (saved) setPrices(JSON.parse(saved))
    } catch { /* The back link lets the reviewer regenerate the sample. */ }
  }, [])

  return <>
    <div className="flex flex-wrap items-center gap-4 bg-[#eeece5] px-6 py-3 text-sm text-[#153e40] print:hidden">
      <Link href={pricingHref} className="underline">← Back to Pricing</Link>
      <span>Local itinerary preview · Sample only</span>
      {prices && <label className="flex items-center gap-2">
        <input type="checkbox" checked={baseOnly} onChange={event => setBaseOnly(event.target.checked)} />
        Show base price only
      </label>}
      {prices && <button type="button" className="underline" onClick={() => window.print()}>Print / Save PDF</button>}
    </div>
    {!!prices?.reviewWarnings?.length && <p className="bg-[#eeece5] px-6 pb-3 text-sm text-[#153e40] print:hidden">Collection review pending. The full-price view uses quote taxes only.</p>}
    {prices ? <ItineraryDocument basePricePreview={baseOnly} p={{
      title: 'Itinerary pricing review', introduction: 'Local sample quotation.',
      heroImageUrl: '', customerName: 'Ramanathan test fixture', reference: 'Local review',
      destination: 'South Africa', travelDate: '', days: [], inclusions: [], exclusions: [],
      importantNotes: '', changesMade: '', validityDate: '',
      options: prices.options.map((price, index) => ({
        name: `Package Option ${index + 1}`, hotels: [], prices: baseOnly ? {
          ...price, gst: 0, tcs: 0,
          totalWithoutFlights: price.landBeforeTax ?? 0,
          totalWithFlights: (price.landBeforeTax ?? 0) + (price.flightsBeforeTax ?? 0),
        } : price,
      })),
    }} /> : <p className="p-6">Save prices in the local Pricing tab to open the sample itinerary.</p>}
  </>
}
