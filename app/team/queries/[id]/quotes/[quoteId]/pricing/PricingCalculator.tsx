'use client'

import Link from 'next/link'
import QueryWorkspaceHeader from '../../QueryWorkspaceHeader'
import styles from '../../QueryWorkspace.module.css'
import { useParams, useRouter } from 'next/navigation'
import { useTeamQuote } from '../../../../../../../lib/team/useTeamQuote'
import { useEffect, useState } from 'react'
import { createSupabaseBrowserClient } from '../../../../../../../lib/supabase/browser'
import { pricingFingerprint, type PackagePriceLine } from '../../../../../../../lib/team/itineraryPricing'

import {
  calculateCollectionTaxes, cashReview, customerAmounts, customerDefaults, paise, paymentModes, paymentTotals,
  settlementAmounts, usesPreTaxSplits,
  profitAmounts, supplierAmounts, supplierDefaults,
  type CustomerPayment, type CustomerTax, type CustomerTerms, type PaymentSplit, type Recovery, type SupplierTerms, type TaxSettlement,
} from '../../../../../../../lib/team/pricingFinance'

type CostCategory = 'land' | 'visa' | 'insurance' | 'flight' | 'additional'
type PricingBasis = 'group' | 'adult' | 'childWithBed' | 'childWithoutBed' | 'child' | 'person'
type ActiveBasis = 'group' | 'adult' | 'childWithBed' | 'childWithoutBed'
type PriceVariant = 'base' | 'withFlights' | 'withTaxes' | 'allIncluded'
type CostAllocation = { base: number; flights: number; gst: number; tcs: number; flightGst: number; flightTcs: number }
type CustomerType = 'adult' | 'childWithBed' | 'childWithoutBed'

type Cost = {
  id: string
  category: CostCategory
  description: string
  currency: string
  amount: number | ''
  pricingBasis?: PricingBasis
  quantityOverride?: number | ''
  selectedChildIndices?: number[]
  rateOverride?: string
  supplierTerms?: SupplierTerms
}

type Travellers = { adults: number; children: number; childAges?: Array<number | ''> }
type Hotel = { id: string; city: string; name: string; stars: string; nights: number }

type PricingSettings = {
  markupPct: string
  customerTerms?: CustomerTerms
  customerPayments?: CustomerPayment[]
  collectionPricingVersion?: 1
  taxSettlement?: TaxSettlement
  reconciliationKey?: string
  illustrativePricing?: boolean
  relatedCash?: string
  directExpenses?: string
  tcsRecoveries?: Recovery[]
  absorbVisa?: boolean
  agreedPackagePrice?: number
  visaMarkupApplies?: boolean
  insuranceMarkupApplies?: boolean
  flightMarkupApplies?: boolean
  discountInr?: number
  gstPct: string // Land-package GST rate; preserves the existing saved value.
  tcsPct: string
  // Legacy flags retained only to read older browser data; v5 ignores their tax rates.
  gstApplies?: boolean
  tcsApplies?: boolean
  taxSettingsVersion?: number
  visaTaxesIncluded?: boolean
  insuranceTaxesIncluded?: boolean
  additionalTaxesIncluded?: boolean
  gstVisaApplies: boolean
  gstVisaPct: string
  gstInsuranceApplies: boolean
  gstInsurancePct: string
  tcsVisaIncluded: boolean
  tcsInsuranceIncluded: boolean
  tcsFlightsIncluded: boolean
  gstFlightsApplies: boolean
  tcsFlightsApplies: boolean
  childWithBedCount?: string
  adultCustomerPrice?: string
  childWithBedCustomerPrice?: string
  childWithoutBedCustomerPrice?: string
  // v4 customer allocations are pre-tax and exclude flights; old final-price fields remain untouched.
  adultBasePrice?: string
  childWithBedBasePrice?: string
  childWithoutBedBasePrice?: string
}

type PackageOption = {
  id: string
  name: string
  hotels: Hotel[]
  costs: Cost[]
  pricing?: Partial<PricingSettings>
}

export type PricingQuote = {
  id: string
  queryId: string
  vendorName: string
  title: string
  options?: PackageOption[]
  travellers?: Travellers
  updatedAt?: string
}

type FxState = {
  rates: Record<string, number> | null
  updatedAt: number | null
  status: 'loading' | 'ready' | 'error'
}

const FX_ENDPOINT = 'https://open.er-api.com/v6/latest/USD'
const DEFAULT_PRICING: PricingSettings = {
  markupPct: '0',
  gstPct: '5',
  tcsPct: '2',
  taxSettingsVersion: 5,
  visaTaxesIncluded: false,
  insuranceTaxesIncluded: false,
  gstVisaApplies: false,
  gstVisaPct: '',
  gstInsuranceApplies: false,
  gstInsurancePct: '',
  tcsVisaIncluded: false,
  tcsInsuranceIncluded: false,
  tcsFlightsIncluded: false,
  gstFlightsApplies: false,
  tcsFlightsApplies: false,
}

const inputClass = 'mt-2 w-full rounded-lg border border-[#d8d5cd] bg-white px-3 py-3 text-sm outline-none focus:border-[#bdbbb4]'
const money = (value: number) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0,
}).format(Math.ceil(value))

const preciseMoney = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2,
})
const COMPONENTS: { key: CostCategory; label: string }[] = [
  { key: 'land', label: 'Land package' },
  { key: 'visa', label: 'Visa' },
  { key: 'insurance', label: 'Travel insurance' },
  { key: 'flight', label: 'Flights' },
  { key: 'additional', label: 'Additional services' },
]
const CUSTOMER_TYPES: { key: CustomerType; label: string }[] = [
  { key: 'adult', label: 'Adult' },
  { key: 'childWithBed', label: 'Child with bed' },
  { key: 'childWithoutBed', label: 'Child without bed' },
]

function getQuantity(cost: Cost, travellers?: Travellers): number | null {
  const basis = cost.pricingBasis ?? 'group'
  if (basis === 'group') return 1
  if (basis === 'child' || basis === 'person') return null // Legacy: reclassify in editor.
  if (cost.quantityOverride !== undefined) {
    const value = cost.quantityOverride
    return value !== '' && Number.isInteger(value) && value > 0 ? value : null
  }
  if (basis === 'adult') {
    const adults = travellers?.adults
    return adults !== undefined && Number.isInteger(adults) && adults > 0 ? adults : null
  }
  const indices = cost.selectedChildIndices
  return indices?.length && new Set(indices).size === indices.length ? indices.length : null
}

function getRate(cost: Cost, rates: Record<string, number> | null): number | null {
  if (!/^[A-Z]{3}$/.test(cost.currency)) return null
  if (cost.currency === 'INR') return 1
  if (cost.rateOverride !== undefined) {
    const value = Number(cost.rateOverride)
    return cost.rateOverride.trim() && Number.isFinite(value) && value > 0 ? value : null
  }
  if (!rates || !Number.isFinite(rates.INR) || rates.INR <= 0) return null
  const foreignRate = rates[cost.currency]
  return Number.isFinite(foreignRate) && foreignRate > 0 ? rates.INR / foreignRate : null
}

function costInr(cost: Cost, travellers: Travellers | undefined, rates: Record<string, number> | null): number | null {
  const quantity = getQuantity(cost, travellers)
  if (quantity === null || cost.amount === '' || !Number.isFinite(cost.amount) || cost.amount < 0) return null
  if (cost.amount === 0) return 0
  const rate = getRate(cost, rates)
  if (rate === null) return null
  const value = cost.amount * quantity * rate
  return Number.isFinite(value) ? value : null
}

function parsePercent(value: string): number | null {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 && n <= 1000 ? n : null
}

function inferredChildrenWithBed(option: PackageOption, travellers?: Travellers): number {
  const children = Math.max(0, Math.floor(travellers?.children ?? 0))
  const withBed = (option.costs || [])
    .filter(c => c.pricingBasis === 'childWithBed')
    .map(c => getQuantity(c, travellers) ?? 0)
  if (withBed.length) return Math.min(children, Math.max(...withBed))
  const withoutBed = (option.costs || [])
    .filter(c => c.pricingBasis === 'childWithoutBed')
    .map(c => getQuantity(c, travellers) ?? 0)
  if (withoutBed.length) return Math.max(0, children - Math.max(...withoutBed))
  return children
}

function calculate(option: PackageOption, travellers: Travellers | undefined, rates: Record<string, number> | null) {
  const byCategory: Record<CostCategory, number> = { land: 0, visa: 0, insurance: 0, flight: 0, additional: 0 }
  const byBasis: Record<ActiveBasis, CostAllocation> = {
    group: { base: 0, flights: 0, gst: 0, tcs: 0, flightGst: 0, flightTcs: 0 },
    adult: { base: 0, flights: 0, gst: 0, tcs: 0, flightGst: 0, flightTcs: 0 },
    childWithBed: { base: 0, flights: 0, gst: 0, tcs: 0, flightGst: 0, flightTcs: 0 },
    childWithoutBed: { base: 0, flights: 0, gst: 0, tcs: 0, flightGst: 0, flightTcs: 0 },
  }
  const settings = { ...DEFAULT_PRICING, ...option.pricing }
  const markupPct = parsePercent(settings.markupPct)
  const validPercentages = markupPct !== null
  // Fixed demo policy: GST 5% and TCS 2% on land, with switches for other non-flight services.
  // Missing selections retain the calculation used by existing quotations.
  const markupApplies: Record<CostCategory, boolean> = {
    land: true,
    visa: settings.visaMarkupApplies === true,
    insurance: settings.insuranceMarkupApplies === true,
    flight: settings.flightMarkupApplies === true,
    additional: true,
  }
  const taxIncluded: Record<CostCategory, boolean> = {
    land: true,
    visa: settings.visaTaxesIncluded === true,
    insurance: settings.insuranceTaxesIncluded === true,
    flight: false,
    additional: settings.additionalTaxesIncluded !== false,
  }
  const supplier = new Map<string, ReturnType<typeof supplierAmounts>>()
  let eligibleBuying = 0
  let incompleteRows = 0
  let packageMarkup = 0
  let flightMarkup = 0
  let gst = 0
  let tcs = 0
  let flightGst = 0
  let flightTcs = 0

  const rows: Array<{ category: CostCategory; basis: ActiveBasis; value: number; description: string; markup: number }> = []
  for (const cost of option.costs || []) {
    const value = costInr(cost, travellers, rates)
    const basis = cost.pricingBasis ?? 'group'
    if (value === null || !Object.prototype.hasOwnProperty.call(byCategory, cost.category) ||
      !Object.prototype.hasOwnProperty.call(byBasis, basis)) {
      incompleteRows += 1
      continue
    }
    supplier.set(cost.id, supplierAmounts(value, cost.supplierTerms))
    if (markupApplies[cost.category]) eligibleBuying += value
    byCategory[cost.category] += value
    const rowMarkup = markupApplies[cost.category] ? value * (markupPct ?? 0) / 100 : 0
    rows.push({ category: cost.category, basis: basis as ActiveBasis, value, description: cost.description, markup: rowMarkup })
    if (cost.category === 'flight') flightMarkup += rowMarkup
    else packageMarkup += rowMarkup
  }
  const eligibleSupplier = byCategory.land + byCategory.visa + byCategory.insurance + byCategory.additional
  const visaSell = settings.absorbVisa
    ? rows.filter(row => row.category === 'visa').reduce((sum, row) => sum + row.value + row.markup, 0) : 0
  const calculatedPackage = eligibleSupplier + packageMarkup - visaSell
  const originalSellingPrice = settings.agreedPackagePrice ?? calculatedPackage
  const packageScale = calculatedPackage > 0 ? originalSellingPrice / calculatedPackage : 1
  const savedDiscount = settings.discountInr ?? 0
  const discountPaise = Math.round(savedDiscount * 100)
  const discountValid = typeof savedDiscount === 'number' && savedDiscount >= 0
    && Number.isSafeInteger(discountPaise) && discountPaise / 100 === savedDiscount
    && (savedDiscount === 0 || (incompleteRows === 0 && validPercentages
      && discountPaise <= Math.floor(originalSellingPrice * 100 + 1e-7)))
  // Reduce each eligible row by the same proportion before its existing taxes.
  const discount = discountValid ? savedDiscount : 0
  const reduction = discount > 0 ? discount / originalSellingPrice : 0
  const preTaxSales = originalSellingPrice - discount + byCategory.flight + flightMarkup
  const customerTax = settings.customerTerms ? customerAmounts(preTaxSales, settings.customerTerms) : null
  const supplierTotals = [...supplier.values()].reduce((total, row) => ({
    payable: total.payable + row.payable,
    tcs: total.tcs + row.tcs,
    gst: total.gst + row.gst,
    nonRecoverableGst: total.nonRecoverableGst + row.nonRecoverableGst,
    valid: total.valid && row.valid,
  }), { payable: 0, tcs: 0, gst: 0, nonRecoverableGst: 0, valid: true })
  const payments = settings.customerPayments ?? []
  const payment = paymentTotals(payments)
  const collection = usesPreTaxSplits(payments) ? calculateCollectionTaxes(payments, preTaxSales, settings.customerTerms) : null
  const collectionBase = paise(preTaxSales)
  const paymentMatches = !!collection?.valid && payment.valid && collection.base === collectionBase
  const cash = cashReview(collection?.cash ?? payment.cash, settings.relatedCash ?? '')
  // Allocate option-level customer taxes across the existing traveller and flight breakdown.
  let allocatedSales = 0
  let allocatedGst = 0
  let allocatedTcs = 0

  const landByBasis: Record<ActiveBasis, number> = { group: 0, adult: 0, childWithBed: 0, childWithoutBed: 0 }
  const originalComponents = { land: 0, visa: 0, insurance: 0 }
  const additionalServices: PackagePriceLine[] = []
  for (const { category, basis, value, description, markup: rowMarkup } of rows) {
    const isFlight = category === 'flight'
    if (category === 'visa' && settings.absorbVisa) continue
    const beforeDiscount = (value + rowMarkup) * (isFlight ? 1 : packageScale)
    if (category === 'land') landByBasis[basis] += beforeDiscount
    if (category === 'additional') {
      if (beforeDiscount > 0) additionalServices.push({ label: description?.trim() || 'Additional service', amount: beforeDiscount })
    } else if (category !== 'flight') {
      originalComponents[category] += beforeDiscount
    }
    const rowBase = isFlight ? 0 : beforeDiscount * (1 - reduction)
    const rowFlights = isFlight ? beforeDiscount : 0
    let rowGst = isFlight
      ? (settings.gstFlightsApplies ? rowFlights * 0.05 : 0)
      : (taxIncluded[category] ? rowBase * 0.05 : 0)
    let rowTcs = isFlight
      ? (settings.tcsFlightsApplies ? (rowFlights + rowGst) * 0.02 : 0)
      : (taxIncluded[category] ? (rowBase + rowGst) * 0.02 : 0)
    if (collection || customerTax) {
      allocatedSales += rowBase + rowFlights
      const share = preTaxSales > 0 ? Math.min(1, allocatedSales / preTaxSales) : 0
      const nextGst = Math.round((collection?.gst ?? customerTax?.gst ?? 0) * share)
      const nextTcs = Math.round((collection?.tcs ?? customerTax?.tcs ?? 0) * share)
      rowGst = (nextGst - allocatedGst) / 100
      rowTcs = (nextTcs - allocatedTcs) / 100
      allocatedGst = nextGst
      allocatedTcs = nextTcs
    }
    const allocation = byBasis[basis]
    allocation.base += rowBase
    allocation.flights += rowFlights
    if (isFlight) {
      allocation.flightGst += rowGst
      allocation.flightTcs += rowTcs
      flightGst += rowGst
      flightTcs += rowTcs
    } else {
      allocation.gst += rowGst
      allocation.tcs += rowTcs
    }
    gst += rowGst
    tcs += rowTcs
  }

  const packageLines: PackagePriceLine[] = [
    { label: 'Land package', amount: originalComponents.land },
    ...additionalServices,
    { label: 'Visa', amount: originalComponents.visa },
    { label: 'Travel insurance', amount: originalComponents.insurance },
  ].filter(line => line.amount > 0)
  // Round displayed line totals cumulatively so they add to the displayed package price.
  let subtotal = 0
  for (const line of packageLines) {
    const previousPaise = Math.round(subtotal * 100)
    subtotal += line.amount
    line.amount = (Math.round(subtotal * 100) - previousPaise) / 100
  }
  const supplierTotal = eligibleSupplier + byCategory.flight
  const sellingSubtotal = originalSellingPrice - discount
  const flightsSellingPrice = byCategory.flight + flightMarkup
  const profit = profitAmounts({
    preTaxSales, preTaxBuying: supplierTotal, eligibleBuying,
    supplierTcs: supplierTotals.tcs, supplierGst: supplierTotals.gst,
    expenses: settings.directExpenses ?? '', recoveries: settings.tcsRecoveries ?? [],
  })
  const actualProfit = profit.operating / 100
  const actualMarkup = profit.markup
  const totalWithFlights = sellingSubtotal + flightsSellingPrice
  const total = collection && paymentMatches ? collection.gross / 100 : totalWithFlights + gst + tcs
  const adults = Math.max(0, Math.floor(travellers?.adults ?? 0))
  const children = Math.max(0, Math.floor(travellers?.children ?? 0))
  const count = adults + children
  const inferred = inferredChildrenWithBed(option, travellers)
  const withBedCount = inferred
  const childSplitValid = Number.isInteger(withBedCount) && withBedCount >= 0 && withBedCount <= children
  const withoutBedCount = childSplitValid ? children - withBedCount : 0
  const counts: Record<CustomerType, number> = {
    adult: adults,
    childWithBed: childSplitValid ? withBedCount : 0,
    childWithoutBed: withoutBedCount,
  }
  const categoryCountsValid = childSplitValid && count > 0 &&
    (Object.values(byBasis.adult).every(v => v === 0) || adults > 0) &&
    (Object.values(byBasis.childWithBed).every(v => v === 0) || counts.childWithBed > 0) &&
    (Object.values(byBasis.childWithoutBed).every(v => v === 0) || counts.childWithoutBed > 0)

  // Supplier rows marked 'Entire Group' are shared equally across all travellers.
  // Individual rows are assigned to their explicit adult/child supplier-pricing basis.
  function perPerson(type: CustomerType, field: keyof CostAllocation): number {
    const categoryCount = counts[type]
    if (!categoryCount || !count) return 0
    return byBasis[type][field] / categoryCount + byBasis.group[field] / count
  }

  const suggestedBase: Record<CustomerType, number> = {
    adult: perPerson('adult', 'base'),
    childWithBed: perPerson('childWithBed', 'base'),
    childWithoutBed: perPerson('childWithoutBed', 'base'),
  }
  const perPersonFlights: Record<CustomerType, number> = {
    adult: perPerson('adult', 'flights'),
    childWithBed: perPerson('childWithBed', 'flights'),
    childWithoutBed: perPerson('childWithoutBed', 'flights'),
  }
  const perPersonTaxes: Record<CustomerType, number> = {
    adult: perPerson('adult', 'gst') + perPerson('adult', 'tcs'),
    childWithBed: perPerson('childWithBed', 'gst') + perPerson('childWithBed', 'tcs'),
    childWithoutBed: perPerson('childWithoutBed', 'gst') + perPerson('childWithoutBed', 'tcs'),
  }
  // Read-only customer split always derives from the supplier cost pricing basis.
  const basePrices = suggestedBase
  const perPersonPrices: Record<CustomerType, Record<PriceVariant, number>> = {
    adult: { base: 0, withFlights: 0, withTaxes: 0, allIncluded: 0 },
    childWithBed: { base: 0, withFlights: 0, withTaxes: 0, allIncluded: 0 },
    childWithoutBed: { base: 0, withFlights: 0, withTaxes: 0, allIncluded: 0 },
  }
  const allocatedTotals: Record<PriceVariant, number> = { base: 0, withFlights: 0, withTaxes: 0, allIncluded: 0 }
  for (const type of CUSTOMER_TYPES) {
    const key = type.key
    const base = basePrices[key]
    const flight = perPersonFlights[key]
    const taxes = perPersonTaxes[key]
    perPersonPrices[key] = {
      base,
      withFlights: base + flight,
      withTaxes: base + taxes,
      allIncluded: base + flight + taxes
        + perPerson(key, 'flightGst')
        + perPerson(key, 'flightTcs'),
    }
    for (const variant of ['base', 'withFlights', 'withTaxes', 'allIncluded'] as PriceVariant[]) {
      allocatedTotals[variant] += perPersonPrices[key][variant] * counts[key]
    }
  }
  const expectedTotals: Record<PriceVariant, number> = {
    base: sellingSubtotal,
    withFlights: totalWithFlights,
    withTaxes: sellingSubtotal + gst + tcs - flightGst - flightTcs,
    allIncluded: total,
  }
  const difference = allocatedTotals.base - expectedTotals.base
  const reconciled = (Object.keys(expectedTotals) as PriceVariant[])
    .every(variant => Math.abs(allocatedTotals[variant] - expectedTotals[variant]) <= 0.02)
  const ready = (option.costs || []).length > 0 && incompleteRows === 0 && validPercentages && discountValid
  const financialIssues = [
    ...(!supplierTotals.valid ? ['Check supplier tax amounts and payment splits.'] : []),
    ...(customerTax && !customerTax.valid ? ['Check the quote’s customer tax amounts and exemption basis.'] : []),
    ...(!profit.valid ? ['Check expenses and TCS recovery references and amounts.'] : []),
  ]
  const statutory = collection?.statutory
  const settlement = statutory && settlementAmounts(settings.taxSettlement, statutory.gst, statutory.tcs)
  const taxMismatch = statutory && collection && (collection.gst !== statutory.gst || collection.tcs !== statutory.tcs)
  const collectionIssues = [
    ...(!paymentMatches ? ['Reconcile the collection splits to the full pre-tax selling price before issuing prices.'] : []),
    ...(!collection?.reviewed ? ['Record the applicable customer GST and TCS treatment and its legal basis.'] : []),
    ...(taxMismatch ? ['Planned customer tax must match the statutory GST and TCS separately. Resolve any shortfall or excess before issuing prices.'] : []),
    ...(settlement && !settlement.valid ? ['Check statutory payments and their challan or credit reference.'] : []),
    ...(!cash.valid ? ['Enter a valid amount for other cash received.'] : []),
    ...(cash.flagged ? ['Cash reaches the ₹2,00,000 receipt restriction. This cash plan is blocked. Review aggregate cash for the same payer, day, transaction and event.'] : []),
    ...(settings.illustrativePricing ? ['Illustrative arithmetic only. This sample is ineligible for issuance and distribution.'] : []),
  ]
  const reconciliationKey = pricingFingerprint({ inputs: [
    payments, settings.customerTerms, settings.relatedCash, settings.taxSettlement,
    settings.directExpenses, collectionBase, supplierTotals.payable, profit.projectedCash,
  ] }, null)
  const eligible = ready && categoryCountsValid && reconciled && financialIssues.length === 0 &&
    collectionIssues.length === 0 && collection?.reconciled && settings.reconciliationKey === reconciliationKey
  const distributable = eligible ? Math.max(0, profit.projectedCash) : null
  const cashReturn = supplierTotals.payable > 0 ? profit.projectedCash / supplierTotals.payable * 100 : null
  return {
    byCategory, settings, incompleteRows, validPercentages, ready, financialIssues, collectionIssues, profit, supplier, supplierTotals, collection, collectionBase, paymentMatches, settlement, reconciliationKey, distributable, cashReturn,
    eligibleSupplier, supplierTotal, packageMarkup, packageAdjustment: originalSellingPrice - eligibleSupplier - packageMarkup, flightsSellingPrice, originalSellingPrice, discount, discountValid, actualProfit, actualMarkup, sellingSubtotal, totalWithFlights,
    gst, tcs, flightGst, flightTcs, total, count, counts, children, childSplitValid, categoryCountsValid,
    packageLines, landByBasis, suggestedBase, perPersonPrices, allocatedTotals, expectedTotals, difference, reconciled,
  }
}
function PercentField({ label, value, onChange, disabled = false }: {
  label: string; value: string; onChange: (value: string) => void; disabled?: boolean
}) {
  return (
    <label className="block text-sm">
      {label}
      <div className="relative">
        <input type="text" inputMode="decimal" value={value} disabled={disabled}
          onFocus={event => event.currentTarget.select()}
          onChange={event => {
            if (/^\d*(?:\.\d*)?$/.test(event.target.value)) onChange(event.target.value)
          }}
          className={`${inputClass} pr-9 disabled:bg-[#f3f0e9]`} aria-label={label} />
        <span className="absolute right-3 top-1/2 mt-1 -translate-y-1/2 text-[#777771]">%</span>
      </div>
    </label>
  )
}

function TaxCheckbox({ label, ariaLabel, checked, onChange }: {
  label: string; ariaLabel?: string; checked: boolean; onChange: (checked: boolean) => void
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" aria-label={ariaLabel} checked={checked} onChange={event => onChange(event.target.checked)}
        className="peer sr-only" />
      <span aria-hidden="true" className="grid h-4 w-4 shrink-0 place-items-center rounded-[3px] border border-[#8e968e] bg-transparent text-[#292929] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[#292929]">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5"
          strokeLinecap="round" strokeLinejoin="round"
          className={`h-3 w-3 ${checked ? 'opacity-100' : 'opacity-0'}`}>
          <path d="M3 8.1 6.4 11.3 13 4.7" />
        </svg>
      </span>
      <span>{label}</span>
    </label>
  )
}

function CompactField({ label, value, onChange, numeric = false, placeholder }: {
  label: string; value: string; onChange: (value: string) => void; numeric?: boolean; placeholder?: string
}) {
  return <label className="block min-w-0 text-sm">{label}
    <input className={`${inputClass} mt-1 px-2 py-1.5`} value={value} placeholder={placeholder}
      inputMode={numeric ? 'decimal' : undefined}
      onChange={event => {
        const next = event.target.value
        if (!numeric || /^\d*(?:\.\d*)?$/.test(next)) onChange(next)
      }} />
  </label>
}

function PaymentFields({ payments, onChange }: {
  payments: PaymentSplit[]; onChange: (payments: PaymentSplit[]) => void
}) {
  return <div className="space-y-2">
    {payments.map((payment, index) => <div key={payment.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2">
      <label className="block text-sm">Payment mode
        <select className={`${inputClass} mt-1 px-2 py-1.5`} value={payment.mode} onChange={event => {
          const mode = paymentModes.find(entry => entry === event.currentTarget.value)
          if (mode) onChange(payments.map((row, i) => i === index ? { ...row, mode } : row))
        }}>{paymentModes.map(mode => <option key={mode}>{mode}</option>)}</select>
      </label>
      <CompactField label="Amount (INR)" numeric value={payment.amount}
        onChange={amount => onChange(payments.map((row, i) => i === index ? { ...row, amount } : row))} />
      <button type="button" className="py-2 text-sm underline" onClick={() => onChange(payments.filter(row => row.id !== payment.id))}>Remove</button>
    </div>)}
    <button type="button" className="text-sm underline" onClick={() => onChange([...payments, { id: crypto.randomUUID(), mode: 'Bank Transfer', amount: '' }])}>Add payment split</button>
  </div>
}

function CustomerCollection({ settings, result, onChange }: {
  settings: PricingSettings; result: ReturnType<typeof calculate>; onChange: (rows: CustomerPayment[]) => void
}) {
  const rows = settings.customerPayments ?? []
  const collection = result.collection
  const legacy = rows.length > 0 && !collection
  const assigned = paymentTotals(rows).total
  const remaining = result.collectionBase - assigned
  const format = (amount: number) => Number.isFinite(amount) ? preciseMoney.format(amount / 100) : 'Pending'
  const update = (index: number, patch: Partial<CustomerPayment>) =>
    onChange(rows.map((row, i) => i === index ? { ...row, ...patch } : row))

  if (legacy) return <div className="space-y-2">
    <p className={styles.pricingNote}>Saved legacy plan · amounts include tax. Remove the legacy rows to enter a reconciled pre-tax plan. The saved itinerary prices remain in the itinerary.</p>
    <PaymentFields payments={rows} onChange={onChange} />
  </div>

  return <div className="space-y-2">
    <p className={styles.pricingNote}>Package before tax {format(result.collectionBase)}. Allocate the consideration and planned GST and TCS to each payment.</p>
    {rows.length > 0 && <div className={styles.sheetScroll}>
      <table className={styles.sheetTable}>
        <caption className="sr-only">Customer collection split</caption>
        <thead><tr><th>Method</th><th>Amount before tax</th><th>Planned GST</th><th>Planned TCS</th><th>Collect</th><th>Actual received</th><th>Receipt reference</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{rows.map((row, index) => {
          const allocation = collection?.rows[index]
          return <tr key={row.id}>
            <td><select aria-label={`Payment ${index + 1} method`} className={`${inputClass} mt-0 px-2 py-1.5`} value={row.mode} onChange={event => {
              const mode = paymentModes.find(item => item === event.currentTarget.value)
              if (mode) update(index, { mode })
            }}>{paymentModes.map(mode => <option key={mode} value={mode}>{mode === 'Bank Transfer' ? 'Bank Transfer (NEFT/RTGS)' : mode}</option>)}</select></td>
            <td><input aria-label={`Payment ${index + 1} amount before tax`} className={`${inputClass} mt-0 px-2 py-1.5`} inputMode="decimal" value={row.amount}
              onChange={event => { if (/^\d*(?:\.\d{0,2})?$/.test(event.target.value)) update(index, { amount: event.target.value }) }} /></td>
            <td><CompactField label={`GST · payment ${index + 1}`} numeric value={row.gst ?? (allocation?.gst ? String(allocation.gst / 100) : '')}
              onChange={gst => update(index, { gst })} /></td>
            <td><CompactField label={`TCS · payment ${index + 1}`} numeric value={row.tcs ?? (allocation?.tcs ? String(allocation.tcs / 100) : '')}
              onChange={tcs => update(index, { tcs })} /></td>
            <td>{format(allocation?.total ?? 0)}</td>
            <td><CompactField label={`Received · payment ${index + 1}`} numeric value={row.received ?? ''}
              onChange={received => update(index, { received })} /></td>
            <td><CompactField label={`Reference · payment ${index + 1}`} value={row.receiptReference ?? ''}
              onChange={receiptReference => update(index, { receiptReference })} /></td>
            <td><button type="button" className="underline" onClick={() => onChange(rows.filter(payment => payment.id !== row.id))}>Remove</button></td>
          </tr>
        })}</tbody>
      </table>
    </div>}
    <button type="button" className="underline" onClick={() => onChange([...rows, {
      id: crypto.randomUUID(), mode: 'Bank Transfer', amount: remaining > 0 ? String(remaining / 100) : '', gst: '', tcs: '',
    }])}>Add payment{rows.length > 0 ? ' for remaining balance' : ''}</button>
    {rows.length > 0 && <p className={styles.pricingNote}>{remaining < 0 ? 'Overallocated' : 'Unallocated'} consideration {format(Math.abs(remaining))} · Actual received {format(collection?.received ?? 0)}</p>}
  </div>
}

function CustomerTaxFields({ name, tax, update }: {
  name: string; tax: CustomerTax; update: (tax: CustomerTax) => void
}) {
  return <fieldset className="space-y-2">
    <legend className="font-medium">{name}</legend>
    <TaxCheckbox label={`${name} applies`} checked={tax.applies} onChange={applies => update({ ...tax, applies })} />
    {tax.applies && <>
      <CompactField label={`${name} rate (%)`} numeric value={tax.rate} onChange={rate => update({ ...tax, rate })} />
      <CompactField label={`${name} exempt consideration (INR)`} numeric value={tax.exempt} onChange={exempt => update({ ...tax, exempt })} />
    </>}
    <CompactField label={`${name} legal basis or exemption evidence`} value={tax.basis} onChange={basis => update({ ...tax, basis })} />
  </fieldset>
}

function AdvancedPricing({ option, result, updatePricing, updateCost, travellers, rates }: {
  option: PackageOption; result: ReturnType<typeof calculate>; travellers?: Travellers
  rates: FxState['rates']; updatePricing: (patch: Partial<PricingSettings>) => void
  updateCost: (id: string, patch: Partial<Cost>) => void
}) {
  const { settings, supplierTotals, profit, settlement, collection } = result
  const customerTerms = settings.customerTerms ?? customerDefaults
  const updateTerms = (patch: Partial<CustomerTerms>) => updatePricing({ customerTerms: { ...customerTerms, ...patch } })
  const taxSettlement = settings.taxSettlement ?? { gst: '', tcs: '', reference: '' }
  const updateSettlement = (patch: Partial<TaxSettlement>) => updatePricing({ taxSettlement: { ...taxSettlement, ...patch } })
  const detailClass = 'my-3 rounded-lg border border-[#d8d5cd] px-3 py-2 text-sm'
  const gridClass = 'my-2 grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-4'
  const fmt = (value: number) => Number.isFinite(value) ? preciseMoney.format(value / 100) : 'Pending'
  return <>
    <details className={detailClass}>
      <summary className="cursor-pointer">Supplier currency, taxes &amp; payment splits</summary>
      {option.costs.map(cost => {
        const terms = cost.supplierTerms ?? supplierDefaults
        const amounts = result.supplier.get(cost.id)
        const converted = costInr(cost, travellers, rates)
        const setTerms = (patch: Partial<SupplierTerms>) => updateCost(cost.id, { supplierTerms: { ...terms, ...patch } })
        const label = COMPONENTS.find(component => component.key === cost.category)?.label ?? ''
        const description = cost.description?.trim()
        const gst = { ...terms.gst, rate: terms.gst.rate || '5' }
        const tcs = { ...terms.tcs, rate: terms.tcs.rate || '2' }
        return <fieldset key={cost.id} className="mt-3 border-t border-[#d8d5cd] pt-2">
          <legend className="pr-2 font-medium">{label}{description && description.toLowerCase() !== label.toLowerCase() ? ` · ${description}` : ''}</legend>
          {cost.category !== 'visa' && <p className={styles.pricingNote}>{(cost.pricingBasis ?? 'group') === 'group' ? 'Group cost' : `${getQuantity(cost, travellers) ?? '—'} travellers`} · {cost.currency} {cost.amount} · INR buying cost {converted === null ? 'Pending' : preciseMoney.format(converted)}</p>}
          <div className="my-2 flex flex-wrap items-end gap-x-4 gap-y-2">
            {cost.category === 'visa' ? <div className="w-28"><CompactField label={`Amount (${cost.currency})`} numeric value={String(cost.amount)}
              onChange={amount => updateCost(cost.id, { amount: amount === '' ? '' : Number(amount) })} /></div> : <>
              <div className="w-24"><CompactField label="Currency" value={cost.currency} onChange={currency => {
                if (/^[a-zA-Z]{0,3}$/.test(currency)) updateCost(cost.id, { currency: currency.toUpperCase(), rateOverride: undefined })
              }} /></div>
              {cost.currency !== 'INR' && <div className="w-28"><CompactField label="ROE · INR / unit" numeric value={cost.rateOverride ?? ''}
                placeholder={getRate(cost, rates)?.toFixed(4) ?? 'Enter rate'} onChange={rateOverride => updateCost(cost.id, { rateOverride: rateOverride || undefined })} /></div>}
            </>}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
              <TaxCheckbox label={`GST (${gst.rate}%)`} checked={gst.applies} onChange={applies => setTerms({ gst: { ...gst, applies } })} />
              <TaxCheckbox label={`TCS (${tcs.rate}%)`} checked={tcs.applies} onChange={applies => setTerms({ tcs: { ...tcs, applies } })} />
              <TaxCheckbox label="Include GST & TCS" checked={gst.applies && tcs.applies} onChange={applies => setTerms({ gst: { ...gst, applies }, tcs: { ...tcs, applies } })} />
            </div>
          </div>
          <div className={gridClass}>
            {gst.applies && <CompactField label="Supplier GST rate (%)" numeric value={gst.rate} onChange={rate => setTerms({ gst: { ...gst, rate } })} />}
            {tcs.applies && <CompactField label="Supplier TCS rate (%)" numeric value={tcs.rate} onChange={rate => setTerms({ tcs: { ...tcs, rate } })} />}
            {tcs.applies && <TaxCheckbox label="Include GST in supplier TCS base" checked={terms.tcsOnGst}
              onChange={tcsOnGst => setTerms({ tcsOnGst })} />}
          </div>
          <p className={styles.pricingNote}>{amounts ? `GST ${fmt(amounts.gst)} · TCS ${fmt(amounts.tcs)} · Payable ${fmt(amounts.payable)}` : 'Supplier payable pending'}</p>
          {(cost.category !== 'visa' || terms.payments.length > 0) && <details className="mb-2"><summary className="cursor-pointer">Payment splits</summary>
            <PaymentFields payments={terms.payments} onChange={payments => setTerms({ payments })} />
          </details>}
        </fieldset>
      })}
    </details>
    <details className={detailClass}>
      <summary className="cursor-pointer">Customer collections</summary>
      <div className="my-2 space-y-2">
        <CustomerCollection settings={settings} result={result} onChange={customerPayments => updatePricing({ customerPayments, ...(usesPreTaxSplits(customerPayments) || settings.collectionPricingVersion ? { collectionPricingVersion: 1 } : {}) })} />
        {settings.customerPayments?.some(payment => payment.mode === 'Cash') && <div className="max-w-md">
          <CompactField label="Other cash from the same customer (INR)" numeric value={settings.relatedCash ?? ''}
            placeholder="Leave blank if none" onChange={relatedCash => updatePricing({ relatedCash })} />
          <p className={styles.pricingNote}>Only additional cash for the same day, transaction or event. The Cash row above is counted automatically.</p>
        </div>}
        <h3 className="font-medium">Customer statutory tax assessment</h3>
        <p className={styles.pricingNote}>Assess the full sale after applicable discounts. Payment method does not determine tax treatment.</p>
        <div className={gridClass}>
          <CustomerTaxFields name="GST" tax={customerTerms.gst} update={gst => updateTerms({ gst })} />
          <CustomerTaxFields name="TCS" tax={customerTerms.tcs} update={tcs => updateTerms({ tcs })} />
          {customerTerms.tcs.applies && <div className="space-y-2">
            <TaxCheckbox label="Include GST in customer TCS base" checked={customerTerms.tcsOnGst} onChange={tcsOnGst => updateTerms({ tcsOnGst })} />
            {customerTerms.tcsOnGst && <CompactField label="GST excluded from TCS base (INR)" numeric value={customerTerms.gstExcludedFromTcs}
              onChange={gstExcludedFromTcs => updateTerms({ gstExcludedFromTcs })} />}
          </div>}
        </div>
        {collection?.statutory && <>
          <p className={styles.pricingNote}>Assessed GST {fmt(collection.statutory.gst)} · Assessed TCS {fmt(collection.statutory.tcs)}</p>
          <div className={gridClass}>
            <CompactField label="GST settled (INR)" numeric value={taxSettlement.gst} onChange={gst => updateSettlement({ gst })} />
            <CompactField label="TCS remitted (INR)" numeric value={taxSettlement.tcs} onChange={tcs => updateSettlement({ tcs })} />
            <CompactField label="Challan or credit references" value={taxSettlement.reference} onChange={reference => updateSettlement({ reference })} />
          </div>
          {settlement && <p className={styles.pricingNote}>Reserve outstanding GST {fmt(settlement.gstOutstanding)} · TCS {fmt(settlement.tcsOutstanding)}</p>}
          {collection.reconciled && result.collectionIssues.length === 0 && <TaxCheckbox
            label="Confirm cleared receipts, cash compliance, supplier costs, expenses and statutory reserves"
            checked={settings.reconciliationKey === result.reconciliationKey}
            onChange={checked => updatePricing({ reconciliationKey: checked ? result.reconciliationKey : '' })} />}
        </>}
      </div>
    </details>
    <details className={detailClass}>
      <summary className="cursor-pointer">Internal expenses &amp; supplier TCS recovery</summary>
      <p className={styles.pricingNote}>Enter only extra booking expenses already incurred. Add a supplier TCS recovery only after it is received; it goes to Company Corpus.</p>
      <div className={gridClass}>
        <CompactField label="Direct expenses (INR)" placeholder="Leave blank if none" numeric value={settings.directExpenses ?? ''} onChange={directExpenses => updatePricing({ directExpenses })} />
      </div>
      <p className={styles.pricingNote}>Supplier outflow {fmt(supplierTotals.payable)} · Non-recoverable GST {fmt(supplierTotals.nonRecoverableGst)} · Supplier TCS reserved {fmt(supplierTotals.tcs)}</p>
      <h3 className="mt-2 font-medium">Company Corpus only</h3>
      {(settings.tcsRecoveries ?? []).map(entry => <div key={entry.id} className={gridClass}>
        <CompactField label="Recovery reference" placeholder="Actual refund or credit reference" value={entry.reference} onChange={reference => updatePricing({ tcsRecoveries: settings.tcsRecoveries?.map(row => row.id === entry.id ? { ...row, reference } : row) })} />
        <CompactField label="Recovered amount (INR)" placeholder="Actual amount recovered" numeric value={entry.amount} onChange={amount => updatePricing({ tcsRecoveries: settings.tcsRecoveries?.map(row => row.id === entry.id ? { ...row, amount } : row) })} />
        <button type="button" className="self-end py-2 text-left underline" onClick={() => updatePricing({ tcsRecoveries: settings.tcsRecoveries?.filter(row => row.id !== entry.id) })}>Remove</button>
      </div>)}
      <button type="button" className="my-1 underline" onClick={() => updatePricing({ tcsRecoveries: [...(settings.tcsRecoveries ?? []), { id: crypto.randomUUID(), reference: '', amount: '' }] })}>Add TCS recovery</button>
      <p className={styles.pricingNote}>Corpus recovery {profit.valid ? fmt(profit.corpusRecovery) : 'Pending'} · Unrecovered TCS reserve {profit.valid ? fmt(profit.remainingReserve) : 'Pending'}. Recovery is excluded from individual profit shares.</p>
    </details>
  </>
}

export default function PricingCalculator({ reviewQuote }: { reviewQuote?: PricingQuote }) {
  const { id, quoteId } = useParams<{ id: string; quoteId: string }>()
  const router = useRouter()
  const { quote, loaded, message, setMessage, saveQuote, flush } = useTeamQuote<PricingQuote>(id, quoteId, reviewQuote)
  const [showTaxes, setShowTaxes] = useState(true)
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
    if (!quote) return
    const next: PricingQuote = {
      ...quote,
      updatedAt: new Date().toISOString(),
      options: (quote.options || []).map(option => option.id === optionId ? {
        ...option,
        pricing: {
          ...option.pricing,
          ...patch,
        },
      } : option),
    }
    saveQuote(next)
  }

  function updateCost(optionId: string, costId: string, patch: Partial<Cost>) {
    if (!quote) return
    saveQuote({
      ...quote,
      options: (quote.options ?? []).map(option => option.id === optionId ? {
        ...option,
        costs: option.costs.map(cost => cost.id === costId ? { ...cost, ...patch } : cost),
      } : option),
    })
  }

  async function continueToItinerary() {
    if (!quote) return
    const results = (quote.options || []).map(option => ({ option, result: calculate(option, quote.travellers, fx.rates) }))
    if (!results.length || results.some(({ result }) =>
      !result.ready || result.financialIssues.length > 0 || (!reviewQuote && result.collectionIssues.length > 0) || !result.categoryCountsValid || !result.reconciled || result.count < 1)) {
      const issues = results.flatMap(({ result }) => [
        ...(!result.discountValid ? ['Check the saved discount against the package price.'] : []),
        ...result.financialIssues,
        ...(!reviewQuote ? result.collectionIssues : []),
        ...(!result.ready || !result.categoryCountsValid || !result.reconciled || result.count < 1 ? ['Check supplier costs, traveller counts and totals.'] : []),
      ])
      setMessage([...new Set(issues)].join(' ') || 'Add a package option before continuing.')
      return
    }
    if (!(await flush())) return
    const prices = {
      fingerprint: pricingFingerprint(quote.options || [], quote.travellers),
      savedAt: new Date().toISOString(),
      options: results.map(({ option, result }) => {
        const bundleVisa = result.settings.absorbVisa === true
        return ({
        optionId: option.id,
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
        sessionStorage.setItem('crm-pricing-review-itinerary', JSON.stringify({ ...prices, reviewWarnings }))
        router.push(itineraryHref)
      } catch {
        setMessage('Your browser could not save the local itinerary preview.')
      }
      return
    }
    const supabase = createSupabaseBrowserClient()
    const existing = await supabase.from('team_vendor_quotes')
      .select('itinerary,updated_at').eq('id', quoteId).eq('query_id', id).maybeSingle()
    if (existing.error || !existing.data) {
      setMessage(existing.error?.message || 'Unable to load itinerary draft. Run the SQL migration first.')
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
  if (!quote) return <main className="p-10">Quotation not found. <Link href="/team">Back to Dashboard</Link></main>

  const options = quote.options || []
  const travellers = quote.travellers
  const travellerCount = (travellers?.adults ?? 0) + (travellers?.children ?? 0)

  return (
    <main className={`${styles.editor} ${styles.visiblePricing}`}>
      <div className="mx-auto max-w-6xl">
        {reviewQuote && <p className={styles.pricingNote}>Local review · Sample quotation · Changes stay in this browser.</p>}
        <Link href={editorHref} onClick={async event => {
          event.preventDefault()
          if (await flush()) router.push(editorHref)
        }} className="text-sm text-[#777771]">← Back to Package Options</Link>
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

        <div className={styles.sheetScroll}>
          <table className={`${styles.sheetTable} ${styles.pricingFacts}`} aria-label="Pricing context">
            <thead><tr><th scope="col">Travellers</th><th scope="col">Adults</th><th scope="col">Children</th><th scope="col">Exchange rates</th><th scope="col">Tax settings</th></tr></thead>
            <tbody><tr><td>{travellerCount || 'Not entered'}</td><td>{travellers?.adults ?? 0}</td><td>{travellers?.children ?? 0}</td>
              <td>{Array.from(new Set(options.flatMap(option =>
      option.costs.map(cost => {
        const rate = getRate(cost, fx.rates)
        return `${cost.currency} → INR ${rate === null ? 'Pending' : rate.toFixed(4)}${cost.rateOverride !== undefined && cost.currency !== 'INR' ? ' (Manual)' : ''}`
      })
    ))).join(' · ') || 'No supplier costs entered'}</td>
              <td>Per quotation option</td>
            </tr></tbody>
          </table>
        </div>
        <p className={styles.pricingNote}>Internal pricing only · Manual FX overrides take priority · Verify tax treatment before sharing.</p>
        {options.map((option, optionIndex) => {
          const result = calculate(option, travellers, fx.rates)
          const { settings } = result
          const hasAdditionalServices = option.costs.some(cost => cost.category === 'additional')
          const supplierReady = (option.costs?.length ?? 0) > 0 && result.incompleteRows === 0
          const amount = (value: number) => !result.ready || !Number.isFinite(value) ? 'Pending'
            : preciseMoney.format(value)
          const previewPrice = (beforeTax: number, withTaxes: number) => showTaxes ? withTaxes : beforeTax
          return (
            <section key={option.id} className={styles.visiblePricingOption}>
              <div className={styles.pricingTitle}>
                <h2>{options.length > 1 ? `Package option ${optionIndex + 1}` : 'Package pricing'}</h2>
                <Link href={editorHref} onClick={async event => { event.preventDefault(); if (await flush()) router.push(editorHref) }}>Edit supplier costs</Link>
              </div>
              {!result.discountValid && supplierReady &&
                <p role="alert" className={styles.pricingAlert}>The saved discount exceeds the current package price.</p>}
              <div className={styles.pricingInputs}>
                <PercentField label="MT Markup" value={settings.markupPct} onChange={markupPct => updatePricing(option.id, { markupPct })} />
                <fieldset>
                  <legend className={styles.pricingInputLabel}>Apply Markup</legend>
                  <div className={styles.taxChoices}>
                    <TaxCheckbox label="Visa" checked={settings.visaMarkupApplies === true} onChange={visaMarkupApplies => updatePricing(option.id, { visaMarkupApplies })} />
                    <TaxCheckbox label="Travel Insurance" checked={settings.insuranceMarkupApplies === true} onChange={insuranceMarkupApplies => updatePricing(option.id, { insuranceMarkupApplies })} />
                    <TaxCheckbox label="Flights" checked={settings.flightMarkupApplies === true} onChange={flightMarkupApplies => updatePricing(option.id, { flightMarkupApplies })} />
                  </div>
                </fieldset>
              </div>
              <AdvancedPricing option={option} result={result} updatePricing={patch => updatePricing(option.id, patch)}
                updateCost={(costId, patch) => updateCost(option.id, costId, patch)} travellers={travellers} rates={fx.rates} />
              {result.financialIssues.length > 0 && <p role="alert" className={styles.pricingAlert}>{result.financialIssues.join(' ')}</p>}
              {result.collectionIssues.length > 0 && <div role="alert" className={styles.pricingAlert}>
                {result.collectionIssues.map(issue => <p key={issue}>{issue}</p>)}
                {(!!result.collection?.gstShortfall || !!result.collection?.tcsShortfall) &&
                  <p>Statutory shortfall · GST {preciseMoney.format((result.collection.gstShortfall ?? 0) / 100)} · TCS {preciseMoney.format((result.collection.tcsShortfall ?? 0) / 100)}</p>}
                {reviewQuote && <p>You can still open the local itinerary preview. It shows the illustrative collection amounts.</p>}
              </div>}
              {!result.ready && <p role="alert" className={styles.pricingAlert}>Pricing pending: {option.costs?.length ? `${result.incompleteRows} incomplete supplier row(s)` : 'no supplier costs entered'}{!result.validPercentages ? ' · Check markup percentage.' : ''}. Complete costs, quantities and INR rates before saving prices.</p>}
              <div className={styles.moneyColumns}>
                <div className={styles.moneyPanel}>
                  <h3>Supplier costs <span>(INR)</span></h3>
                  <div className={styles.sheetScroll}>
                    <table className={`${styles.sheetTable} ${styles.moneyTable}`} aria-label={`Supplier costs for ${option.name}`}>
                      <thead><tr><th scope="col">Service</th><th scope="col">Cost ₹</th></tr></thead>
                      <tbody>{COMPONENTS.filter(component => component.key !== 'additional' || hasAdditionalServices).map(component => <tr key={component.key}><th scope="row">{component.label}</th><td>{supplierReady ? money(result.byCategory[component.key]) : 'Pending'}</td></tr>)}</tbody>
                      <tfoot><tr><th scope="row">Total supplier cost</th><td>{supplierReady ? money(result.supplierTotal) : 'Pending'}</td></tr></tfoot>
                    </table>
                  </div>
                  <p className={styles.pricingNote}>Supplier cost includes flights. Land package markup is always applied.</p>
                </div>
                <div className={styles.moneyPanel}>
                  <h3>Cost → selling price</h3>
                  <div className={styles.finalPrice}><span>Projected distributable profit</span><strong>{result.distributable === null
                    ? 'On hold' : preciseMoney.format(result.distributable / 100)}</strong></div>
                  {result.distributable !== null && result.supplierTotals.payable > 0 && result.collectionBase > 0 &&
                    <p className={styles.pricingNote}>{(result.distributable / result.supplierTotals.payable * 100).toFixed(2)}% distributable return on supplier outflow · {(result.distributable / result.collectionBase * 100).toFixed(2)}% distributable margin</p>}
                  <div className={styles.sheetScroll}>
                    <table className={`${styles.sheetTable} ${styles.moneyTable}`} aria-label={`Selling price calculation for ${option.name}`}>
                      <thead><tr><th scope="col">Calculation</th><th scope="col">Amount ₹</th></tr></thead>
                      <tbody>
                        <tr><th scope="row">Non-flight supplier cost</th><td>{amount(result.eligibleSupplier)}</td></tr>
                        <tr><th scope="row">+ Package markup ({settings.markupPct || '0'}%)</th><td>{amount(result.packageMarkup)}</td></tr>
                        {paise(result.packageAdjustment) !== 0 && <tr><th scope="row">{settings.agreedPackagePrice === undefined ? 'Bundled visa adjustment' : 'Agreed package price adjustment'}</th><td>{amount(result.packageAdjustment)}</td></tr>}
                        <tr className={styles.ledgerSubtotal}><th scope="row">Original package price</th><td>{amount(result.originalSellingPrice)}</td></tr>
                        {result.discount > 0 && <tr><th scope="row">Discount ({(result.discount / result.originalSellingPrice * 100).toFixed(2)}%)</th><td>−{amount(result.discount)}</td></tr>}
                        <tr><th scope="row">Tax-exclusive markup on eligible buying cost</th><td>{result.ready && result.actualMarkup !== null ? `${result.actualMarkup.toFixed(2)}%` : '—'}</td></tr>
                        <tr><th scope="row">Operating surplus{result.profit.margin !== null && ` · ${result.profit.margin.toFixed(2)}% margin`}</th><td>{amount(result.actualProfit)}</td></tr>
                        <tr><th scope="row">Projected cash surplus before any additional tax or expenses</th><td>{result.ready && result.profit.valid ? preciseMoney.format(result.profit.projectedCash / 100) : 'Pending'}</td></tr>
                        <tr><th scope="row">Projected return on supplier cash outflow</th><td>{result.ready && result.profit.valid && result.cashReturn !== null ? `${result.cashReturn.toFixed(2)}%` : 'Pending'}</td></tr>
                        <tr className={styles.ledgerSubtotal}><th scope="row">Revised package price</th><td>{amount(result.sellingSubtotal)}</td></tr>
                        <tr><th scope="row">+ Flights</th><td>{amount(result.flightsSellingPrice)}</td></tr>
                        <tr className={styles.ledgerSubtotal}><th scope="row">Before taxes · with flights</th><td>{amount(result.totalWithFlights)}</td></tr>
                        <tr><th scope="row">Planned customer GST</th><td>{result.collection ? amount(result.gst) : 'Pending collection plan'}</td></tr>
                        <tr><th scope="row">Planned customer TCS</th><td>{result.collection ? amount(result.tcs) : 'Pending collection plan'}</td></tr>
                      </tbody>
                      <tfoot><tr><th scope="row">Projected customer gross payable</th><td>{result.ready && result.paymentMatches ? preciseMoney.format(result.total) : 'Pending reconciliation'}</td></tr></tfoot>
                    </table>
                  </div>
                </div>
                <div className={styles.moneyPanel}>
                  <div className={styles.customerHeading}><h3>Customer prices</h3><TaxCheckbox label="Include GST & TCS" checked={showTaxes} onChange={setShowTaxes} /></div>
                  <p className={styles.pricingNote}>{result.count} travellers · Prices below are per person · {showTaxes ? (result.collection ? 'Including planned collection taxes' : 'Including legacy quote taxes') : 'Excluding taxes'}</p>
                  {!result.categoryCountsValid && result.childSplitValid && result.ready && <p role="alert" className={styles.pricingAlert}>A supplier cost is assigned to a category with zero travellers. Check the counts in Package Options.</p>}
                  {result.ready && result.categoryCountsValid && (!result.collection || result.paymentMatches) ? <>
                    <div className={styles.sheetScroll}>
                      <table className={`${styles.sheetTable} ${styles.customerMoneyTable}`} aria-label={`Customer prices for ${option.name}`}>
                        <thead><tr><th scope="col">Traveller / Pax</th><th scope="col">With flights</th><th scope="col">Without flights</th></tr></thead>
                        <tbody>{CUSTOMER_TYPES.map(type => {
                          const count = result.counts[type.key]
                          const prices = result.perPersonPrices[type.key]
                          return <tr key={type.key}><th scope="row">{type.label}<span>{count} pax · per person</span></th>
                            <td>{count ? money(previewPrice(prices.withFlights, prices.allIncluded)) : '—'}</td>
                            <td>{count ? money(previewPrice(prices.base, prices.withTaxes)) : '—'}</td></tr>
                        })}</tbody>
                        <tfoot><tr><th scope="row">Total · {result.count} pax</th>
                          <td>{money(previewPrice(result.expectedTotals.withFlights, result.expectedTotals.allIncluded))}</td>
                          <td>{money(previewPrice(result.expectedTotals.base, result.expectedTotals.withTaxes))}</td></tr></tfoot>
                      </table>
                    </div>
                    {!!settings.customerPayments?.length && <div className={styles.sheetScroll}>
                      <table className={`${styles.sheetTable} ${styles.moneyTable}`} aria-label="Internal customer collection plan">
                        <thead><tr><th>Planned collections</th><th>Collect (INR)</th></tr></thead>
                        <tbody>{paymentModes.map(mode => {
                          const rows = settings.customerPayments ?? []
                          const matching = rows.filter(row => row.mode === mode)
                          if (!matching.length) return null
                          const total = result.collection ? rows.reduce((sum, row, index) =>
                            sum + (row.mode === mode ? result.collection!.rows[index].total : 0), 0) : paymentTotals(matching).total
                          return <tr key={mode}><th scope="row">{mode === 'Bank Transfer' ? 'Bank Transfer (NEFT/RTGS)' : mode}</th><td>{preciseMoney.format(total / 100)}</td></tr>
                        })}
                        {result.collection && <>
                          <tr><th scope="row">Planned GST</th><td>{preciseMoney.format(result.collection.gst / 100)}</td></tr>
                          <tr><th scope="row">Planned TCS</th><td>{preciseMoney.format(result.collection.tcs / 100)}</td></tr>
                        </>}</tbody>
                        <tfoot><tr><th scope="row">Total planned collection</th><td>{preciseMoney.format((result.collection
                          ? result.collection.rows.reduce((total, row) => total + row.total, 0)
                          : paymentTotals(settings.customerPayments).total) / 100)}</td></tr></tfoot>
                      </table>
                    </div>}
                    <div className={styles.finalPrice}><span>Customer total · with flights<small>{showTaxes ? (result.collection ? 'Including planned GST & TCS' : 'Including legacy quote taxes') : 'Excluding GST & TCS'}</small></span><strong>{preciseMoney.format(previewPrice(result.totalWithFlights, result.total))}</strong></div>
                  </> : <p className={styles.pricingAlert}>Complete supplier amounts, traveller categories and collection splits to display customer prices.</p>}
                  <p className={styles.pricingNote}>Group costs split equally; per-person costs follow their pax category. Totals use unrounded amounts.</p>
                </div>
              </div>
            </section>
          )
        })}
        {!options.length && <p className={styles.empty}>No package options yet. <Link href={editorHref} onClick={async event => { event.preventDefault(); if (await flush()) router.push(editorHref) }}>Add package options first.</Link></p>}
        <div className={styles.saveBar}>
          <p>Save customer prices for all package options.</p>
          <button type="button" onClick={() => { void continueToItinerary() }} className={styles.savePrices}>{reviewQuote ? 'Continue to Itinerary Preview →' : 'Save Prices & Continue to Itinerary →'}</button>
        </div>
        <p role="status" className={styles.pricingNote}>{message}</p>

      </div>
    </main>
  )
}
