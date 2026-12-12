'use client'

import { useWorkspaceParameter } from '@/app/team/useWorkspaceParameter'
import ReturnToDashboard from '@/app/team/ReturnToDashboard'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useTeamQuote } from '@/lib/team/useTeamQuote'
import { createSupabaseBrowserClient } from '@/lib/supabase/browser'
import { isInFollowUp, isProtectedBooking, usesNewQuote, type TripType } from '@/lib/team/bookingWorkflow'
import { pricingFingerprint } from '@/lib/team/itineraryPricing'
import QueryWorkspaceHeader from '../../QueryWorkspaceHeader'
import styles from '../../QueryWorkspace.module.css'
import workspaceStyles from './PricingWorkspace.module.css'
import PricingOverview from './PricingOverview'
import {
  calculate, CUSTOMER_TYPES, FX_ENDPOINT, type PricingQuote, type PricingSettings, type FxState,
} from './pricingModel'

export type { PricingQuote } from './pricingModel'

export default function PricingCalculator({ reviewQuote, newQuote = false, refined = false, tripType = null }: {
  reviewQuote?: PricingQuote
  newQuote?: boolean
  refined?: boolean
  tripType?: TripType | null
}) {
  const { id, quoteId } = useParams<{ id: string; quoteId: string }>()
  const router = useRouter()
  const protectedBooking = isProtectedBooking(id)
  const quoteContext = newQuote ? { tripType, refined } : undefined
  const { quote, loaded, message, setMessage, saveQuote, flush } = useTeamQuote<PricingQuote>(id, quoteId, reviewQuote, refined)
  const [activeOptionId, setActiveOptionId] = useWorkspaceParameter('option')
  const [fx, setFx] = useState<FxState>({ rates: null, updatedAt: null, status: 'loading' })

  useEffect(() => {
    if (reviewQuote) return
    const controller = new AbortController()
    fetch(FX_ENDPOINT, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('FX request failed')
        const data: { result?: string; rates?: Record<string, number>; time_last_update_unix?: number } = await response.json()
        if (data.result !== 'success' || !data.rates || !Number.isFinite(data.rates.INR) || data.rates.INR <= 0) {
          throw new Error('FX data invalid')
        }
        setFx({ rates: data.rates, updatedAt: data.time_last_update_unix ? data.time_last_update_unix * 1000 : null, status: 'ready' })
      })
      .catch(() => {
        if (!controller.signal.aborted) setFx({ rates: null, updatedAt: null, status: 'error' })
      })
    return () => controller.abort()
  }, [reviewQuote])

  function updatePricing(optionId: string, patch: Partial<PricingSettings>) {
    if (!quote || protectedBooking) return
    const next: PricingQuote = {
      ...quote,
      updatedAt: new Date().toISOString(),
      options: (quote.options || []).map(option => option.id === optionId ? {
        ...option,
        pricing: {
          ...option.pricing,
          ...patch,
          pricingValidationVersion: 1,
        },
      } : option),
    }
    saveQuote(next)
  }

  async function continueToItinerary() {
    if (!quote || protectedBooking) return
    const results = (quote.options || []).map(option => ({ option, result: calculate(option, quote.travellers, fx.rates, quoteContext) }))
    if (!results.length || results.some(({ result }) =>
      !result.ready || result.financialIssues.length > 0 || !result.categoryCountsValid || !result.reconciled || result.count < 1)) {
      const issues = results.flatMap(({ result }) => [
        ...(!result.discountValid ? ['Check the saved discount against the package price.'] : []),
        ...result.financialIssues,

        ...(!result.ready || !result.categoryCountsValid || !result.reconciled || result.count < 1 ? ['Check supplier costs, traveller counts and totals.'] : []),
      ])
      setMessage([...new Set(issues)].join(' ') || 'Add a package option before continuing.')
      return
    }
    const pricedOptions = results.map(({ option }) => ({
      ...option,
      pricing: { ...option.pricing, pricingValidationVersion: 1 as const },
    }))
    if (!reviewQuote && results.some(({ option }) => option.pricing?.pricingValidationVersion !== 1)) {
      saveQuote({ ...quote, options: pricedOptions })
    }
    if (!(await flush())) return
    const prices = {
      fingerprint: pricingFingerprint(pricedOptions, quote.travellers, newQuote ? tripType : undefined, refined),
      ...(newQuote ? { tripType } : {}),
      savedAt: new Date().toISOString(),
      options: results.map(({ option, result }) => {
        const bundleVisa = result.settings.absorbVisa === true
        return ({
        optionId: option.id,
        showCustomerTaxes: result.settings.showCustomerTaxes !== false,
        landBeforeTax: result.sellingSubtotal,
        packageLines: bundleVisa ? [{ label: 'Package cost', amount: result.sellingSubtotal }] : result.packageLines.filter(line => line.amount > 0),
        ...(!bundleVisa && result.discount > 0 ? { discountInr: result.discount } : {}),
        flightsBeforeTax: result.flightsSellingPrice,
        totalWithFlights: result.expectedTotals.allIncluded,
        totalWithoutFlights: result.expectedTotals.withTaxes,
        // Customer-visible tax components from the existing calculator; no
        // supplier costs, markup or internal exchange rates are saved here.
        gst: result.gst,
        tcs: result.tcs,
        ...(result.settings.customerTerms && result.gst > 0 ? { gstRate: Number(result.settings.customerTerms.gst.rate) } : {}),
        ...(result.settings.customerTerms && result.tcs > 0 ? { tcsRate: Number(result.settings.customerTerms.tcs.rate) } : {}),
        gstWithoutFlights: result.gst - result.flightGst,
        tcsWithoutFlights: result.tcs - result.flightTcs,
        perPerson: CUSTOMER_TYPES.map(type => ({
          label: type.label,
          count: result.counts[type.key],
          landBeforeTax: result.perPersonPrices[type.key].base,
          originalLandPerPerson: bundleVisa ? result.perPersonPrices[type.key].base : result.counts[type.key] > 0
            ? result.landByBasis[type.key] / result.counts[type.key] + result.landByBasis.group / result.count
            : 0,
          withFlights: result.perPersonPrices[type.key].allIncluded,
          withoutFlights: result.perPersonPrices[type.key].withTaxes,
        })),
      })}),
    }
    const itineraryHref = `/team/queries/${encodeURIComponent(id)}/quotes/${encodeURIComponent(quoteId)}/itinerary`
    if (reviewQuote) {
      try {
        const reviewWarnings = [...new Set(results.flatMap(({ result }) => result.collectionIssues))]
        sessionStorage.setItem('crm-pricing-review-itinerary', JSON.stringify({ ...prices, fingerprint: pricingFingerprint(quote.options || [], quote.travellers), reviewWarnings }))
        router.push(itineraryHref)
      } catch {
        setMessage('Your browser could not save the local itinerary preview.')
      }
      return
    }
    const supabase = createSupabaseBrowserClient()
    const { data: customer } = await supabase.from('team_queries').select('id,status,trip_type').eq('id', id).maybeSingle()
    const currentNewQuote = customer && usesNewQuote(customer)
    if (!customer || currentNewQuote !== newQuote || isInFollowUp(customer) !== refined || (newQuote && customer.trip_type !== tripType)) {
      setMessage('The booking changed. Reload before saving prices.')
      return
    }
    const existing = await supabase.from('team_vendor_quotes')
      .select('itinerary,updated_at,options,travellers').eq('id', quoteId).eq('query_id', id).maybeSingle()
    if (existing.error || !existing.data) {
      setMessage(existing.error?.message || 'Unable to load itinerary draft. Run the SQL migration first.')
      return
    }
    if (pricingFingerprint(existing.data.options, existing.data.travellers, newQuote ? tripType : undefined, refined) !== prices.fingerprint) {
      setMessage('Pricing changed elsewhere. Reload and check the amounts before continuing.')
      return
    }
    const raw = existing.data.itinerary
    const draft = raw && typeof raw === 'object' && !Array.isArray(raw)
      ? raw as Record<string, unknown> : {}
    const saved = await supabase.from('team_vendor_quotes')
      .update({ itinerary: { ...draft, prices } })
      .eq('id', quoteId).eq('query_id', id).eq('updated_at', existing.data.updated_at).select('id').maybeSingle()
    if (saved.error || !saved.data) {
      setMessage(saved.error?.message || 'Unable to save customer prices.')
      return
    }
    router.push(itineraryHref)
  }

  const editorHref = `/team/queries/${encodeURIComponent(id)}/quotes/${encodeURIComponent(quoteId)}`
  if (!loaded) return <main className="p-10">Loading pricing…</main>
  if (!quote) return <main className="p-10">Quotation not found. <ReturnToDashboard /></main>

  const options = quote.options || []
  const travellers = quote.travellers
  const activeOption = options.find(option => option.id === activeOptionId) ?? options[0]

  return (
    <main className={`${styles.editor} ${styles.visiblePricing}`}>
      <div className="mx-auto max-w-6xl">
        {reviewQuote && <p className={styles.pricingNote}>Local review · Sample quotation · Changes stay in this browser.</p>}
        <ReturnToDashboard beforeLeave={flush} />
        <QueryWorkspaceHeader activeTab="pricing" title="Pricing Calculator"
          context={quote.vendorName}
          quotationId={quoteId}
          onNavigate={async tab => {
            if (tab === 'customer') {
              if (await flush()) router.push(`/team/queries/${encodeURIComponent(id)}`)
              return
            }

            if (tab === 'itinerary') { await continueToItinerary(); return }
            if (await flush()) router.push(editorHref)
          }} />


        {options.length > 1 && <nav aria-label="Package options" className="mt-2 flex flex-wrap gap-2">
          {options.map((option, index) => <button type="button" key={option.id}
            className="rounded-md border border-[#d8d5cd] px-3 py-1 text-sm aria-pressed:bg-[#e8e6df]"
            aria-pressed={option.id === activeOption?.id} onClick={() => setActiveOptionId(option.id)}>
            {option.name || `Package option ${index + 1}`}
          </button>)}
        </nav>}
        {(activeOption ? [activeOption] : []).map(option => {
          const result = calculate(option, travellers, fx.rates, quoteContext)
          return (
            <section key={option.id} className={styles.visiblePricingOption}>
              <div className={styles.pricingTitle}>
                <h2>{option.name || 'Package pricing'}</h2>
                <Link href={editorHref} onClick={async event => { event.preventDefault(); if (await flush()) router.push(editorHref) }}>Edit supplier costs</Link>
              </div>
              <div className={workspaceStyles.optionLayout}>
                <PricingOverview newQuote={newQuote} refined={refined} tripType={tripType} readOnly={!!reviewQuote || protectedBooking} option={option} result={result} update={patch => updatePricing(option.id, patch)} />
              </div>
            </section>
          )
        })}
        {!options.length && <p className={styles.empty}>No package options yet. <Link href={editorHref} onClick={async event => { event.preventDefault(); if (await flush()) router.push(editorHref) }}>Add package options first.</Link></p>}
        <div className={styles.saveBar}>
          <p>Save customer prices for all package options.</p>
          <button type="button" disabled={protectedBooking} onClick={() => { void continueToItinerary() }} className={styles.savePrices}>{reviewQuote ? 'Continue to Itinerary Preview →' : 'Save Prices & Continue to Itinerary →'}</button>
        </div>
        <p role="status" className={styles.pricingNote}>{message}</p>

      </div>
    </main>
  )
}
