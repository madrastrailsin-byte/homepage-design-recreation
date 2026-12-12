import type { TripType } from '@/lib/team/bookingWorkflow'
import { pricingFingerprint, type PackagePriceLine } from '@/lib/team/itineraryPricing'
import {
  cashReview, customerAmounts, customerDefaults, paise, paymentTotals,
  profitAmounts, settlementAmounts, supplierAmounts, supplierTermsForTrip, usesPreTaxSplits,
  type CustomerTerms, type Recovery, type SupplierTerms, type TaxSettlement,
} from '@/lib/team/pricingFinance'
import { calculatePricingCollection, type PricingPayment } from './splitTaxes'

type CostCategory = 'land' | 'visa' | 'insurance' | 'flight' | 'additional'
type PricingBasis = 'group' | 'adult' | 'childWithBed' | 'childWithoutBed' | 'child' | 'person'
type ActiveBasis = 'group' | 'adult' | 'childWithBed' | 'childWithoutBed'
type PriceVariant = 'base' | 'withFlights' | 'withTaxes' | 'allIncluded'
type CostAllocation = { base: number; flights: number; gst: number; tcs: number; flightGst: number; flightTcs: number }
type CustomerType = 'adult' | 'childWithBed' | 'childWithoutBed'

export type Cost = {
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

export type PricingSettings = {
  showCustomerTaxes?: boolean
  markupPct: string
  qualifyingTourPackage?: boolean
  assessedGstRate?: string
  overseasTcsExemption?: string
  customerTerms?: CustomerTerms
  customerPayments?: PricingPayment[]
  includedCosts?: Record<string, boolean>
  pricingValidationVersion?: 1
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
  standaloneMarkupApplies?: boolean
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

export type PackageOption = {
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

export type FxState = {
  rates: Record<string, number> | null
  updatedAt: number | null
  status: 'loading' | 'ready' | 'error'
}

export const FX_ENDPOINT = 'https://open.er-api.com/v6/latest/USD'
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

export const preciseMoney = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0,
})
export const optionalMarkup = [
  { field: 'flightMarkupApplies', label: 'Flights' },
  { field: 'visaMarkupApplies', label: 'Visas' },
  { field: 'insuranceMarkupApplies', label: 'Insurance' },
  { field: 'standaloneMarkupApplies', label: 'Standalone services' },
] as const

export const COMPONENTS: { key: CostCategory; label: string }[] = [
  { key: 'land', label: 'Land package' },
  { key: 'visa', label: 'Visa' },
  { key: 'insurance', label: 'Travel insurance' },
  { key: 'flight', label: 'Flights' },
  { key: 'additional', label: 'Additional services' },
]
export const CUSTOMER_TYPES: { key: CustomerType; label: string }[] = [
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

export function costInr(cost: Cost, travellers: Travellers | undefined, rates: Record<string, number> | null): number | null {
  const quantity = getQuantity(cost, travellers)
  if (quantity === null || cost.amount === '' || !Number.isFinite(cost.amount) || cost.amount < 0) return null
  if (cost.amount === 0) return 0
  const rate = getRate(cost, rates)
  if (rate === null) return null
  const value = cost.amount * quantity * rate
  return Number.isFinite(value) ? value : null
}

export function parsePercent(value: string): number | null {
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

export function calculate(option: PackageOption, travellers: Travellers | undefined, rates: Record<string, number> | null, quoteContext?: { tripType: TripType | null; refined?: boolean }) {
  const byCategory: Record<CostCategory, number> = { land: 0, visa: 0, insurance: 0, flight: 0, additional: 0 }
  const byBasis: Record<ActiveBasis, CostAllocation> = {
    group: { base: 0, flights: 0, gst: 0, tcs: 0, flightGst: 0, flightTcs: 0 },
    adult: { base: 0, flights: 0, gst: 0, tcs: 0, flightGst: 0, flightTcs: 0 },
    childWithBed: { base: 0, flights: 0, gst: 0, tcs: 0, flightGst: 0, flightTcs: 0 },
    childWithoutBed: { base: 0, flights: 0, gst: 0, tcs: 0, flightGst: 0, flightTcs: 0 },
  }
  const settings = { ...DEFAULT_PRICING, ...option.pricing }
  const domestic = quoteContext?.tripType === 'domestic'
  const refined = quoteContext?.refined === true
  if (refined) settings.absorbVisa = false
  const markupPct = parsePercent(settings.markupPct)
  const qualifyingTourPackage = settings.qualifyingTourPackage ?? (option.costs ?? [])
    .some(cost => cost.category === 'land' && settings.includedCosts?.[cost.id] !== false)
  const assessedGstRate = settings.assessedGstRate?.trim() ?? ''
  const gstRate = qualifyingTourPackage ? '5' : assessedGstRate
  const tcsExemption = settings.overseasTcsExemption?.trim()
  if (quoteContext) {
    settings.customerTerms = {
      ...customerDefaults,
      gst: { applies: gstRate !== '0', rate: gstRate, exempt: '', basis: qualifyingTourPackage ? 'Qualifying tour package' : 'Assessed service GST rate' },
      tcs: {
        applies: quoteContext.tripType === 'international' && qualifyingTourPackage && !tcsExemption,
        rate: '2', exempt: '', basis: domestic ? 'Domestic trip' : tcsExemption || 'Overseas tour package assessment',
      },
    }
  }
  const validPercentages = markupPct !== null
  const markupApplies: Record<CostCategory, boolean> = {
    land: true,
    visa: settings.visaMarkupApplies === true,
    insurance: settings.insuranceMarkupApplies === true,
    flight: settings.flightMarkupApplies === true,
    additional: !refined || settings.standaloneMarkupApplies === true,
  }
  const supplier = new Map<string, ReturnType<typeof supplierAmounts> & { net: number }>()
  let eligibleBuying = 0
  let incompleteRows = 0
  let flightGst = 0
  let flightTcs = 0

  const selected = (option.costs ?? []).filter(cost => settings.includedCosts?.[cost.id] !== false)
  const rows: Array<{
    category: CostCategory; basis: ActiveBasis; description: string; withMarkup: number; supplierTax: number
  }> = []
  for (const cost of option.costs || []) {
    const value = costInr(cost, travellers, rates)
    const basis = cost.pricingBasis ?? 'group'
    if (value === null || !Object.prototype.hasOwnProperty.call(byCategory, cost.category) ||
      !Object.prototype.hasOwnProperty.call(byBasis, basis)) {
      if (settings.includedCosts?.[cost.id] !== false) incompleteRows += 1
      continue
    }
    const terms = supplierTermsForTrip(cost.supplierTerms, domestic)
    const assessedTerms = refined && !terms.gstCreditVerificationReference?.trim()
      ? { ...terms, recoverableGst: '' }
      : terms
    supplier.set(cost.id, { ...supplierAmounts(value, assessedTerms), net: paise(value) })
  }
  const supplierTotals = {
    net: 0, payable: 0, tcs: 0, gst: 0, valid: true,
  }
  for (const cost of selected) {
    const charge = supplier.get(cost.id)
    if (!charge) continue
    const net = charge.net / 100
    const applies = markupApplies[cost.category]
    const markupBase = refined ? (charge.net + charge.nonRecoverableGst) / 100 : net
    if (applies) eligibleBuying += markupBase
    byCategory[cost.category] += net
    supplierTotals.net += charge.net
    supplierTotals.payable += charge.payable
    supplierTotals.gst += quoteContext ? charge.nonRecoverableGst : charge.gst
    supplierTotals.tcs += charge.tcs
    supplierTotals.valid &&= charge.valid
    const markupAmount = applies ? markupBase * (markupPct ?? 0) / 100 : 0
    const markedUp = refined ? net + markupAmount : net * (1 + (applies ? (markupPct ?? 0) / 100 : 0))
    rows.push({
      category: cost.category, basis: (cost.pricingBasis ?? 'group') as ActiveBasis, description: cost.description,
      withMarkup: quoteContext ? paise(markedUp) / 100 : markedUp,
      supplierTax: ((quoteContext ? charge.nonRecoverableGst : charge.gst) + charge.tcs) / 100,
    })
  }
  const packageRows = rows.filter(row => row.category !== 'flight')
  const calculatedPackage = packageRows.reduce((sum, row) =>
    sum + (settings.absorbVisa && row.category === 'visa' ? 0 : row.withMarkup), 0)
  const directExpenses = quoteContext ? Number(settings.directExpenses || 0) : 0
  const expenseRecovery = Number.isFinite(directExpenses) && directExpenses >= 0 ? directExpenses : 0
  const agreedPackage = quoteContext ? calculatedPackage + (calculatedPackage > 0 ? expenseRecovery : 0)
    : settings.agreedPackagePrice ?? calculatedPackage
  const packageScale = calculatedPackage > 0 ? agreedPackage / calculatedPackage : 1
  const originalSellingPrice = agreedPackage + packageRows.reduce((sum, row) => sum + row.supplierTax, 0)
  const flightMarkupBase = rows.reduce((sum, row) => row.category === 'flight' ? sum + row.withMarkup : sum, 0)
  const flightScale = quoteContext && calculatedPackage === 0 && flightMarkupBase > 0
    ? (flightMarkupBase + expenseRecovery) / flightMarkupBase : 1
  const flightsSellingPrice = rows.reduce((sum, row) => row.category === 'flight'
    ? sum + row.withMarkup * flightScale + row.supplierTax : sum, 0)
  const savedDiscount = settings.discountInr ?? 0
  const discountPaise = Math.round(savedDiscount * 100)
  const discountValid = typeof savedDiscount === 'number' && savedDiscount >= 0
    && Number.isSafeInteger(discountPaise) && discountPaise / 100 === savedDiscount
    && (savedDiscount === 0 || (incompleteRows === 0 && validPercentages
      && discountPaise <= Math.floor(originalSellingPrice * 100 + 1e-7)))
  // Reduce each eligible row by the same proportion before its existing taxes.
  const discount = discountValid ? savedDiscount : 0
  const reduction = discount > 0 ? discount / originalSellingPrice : 0
  const preTaxSales = originalSellingPrice - discount + flightsSellingPrice
  const customerTax = customerAmounts(preTaxSales, settings.customerTerms ?? customerDefaults)
  const payments = settings.customerPayments ?? []
  const payment = paymentTotals(payments)
  const collection = usesPreTaxSplits(payments) ? calculatePricingCollection(payments, preTaxSales, settings.customerTerms ?? customerDefaults) : null
  const collectionBase = paise(preTaxSales)
  const paymentMatches = !!collection?.valid && payment.valid && collection.base === collectionBase
  const cash = cashReview(collection?.cash ?? payment.cash, settings.relatedCash ?? '')
  // Allocate option-level customer taxes across the existing traveller and flight breakdown.
  let allocatedSales = 0
  let allocatedGst = 0
  let allocatedTcs = 0

  const packageByBasis: Record<ActiveBasis, number> = { group: 0, adult: 0, childWithBed: 0, childWithoutBed: 0 }
  const landByBasis: Record<ActiveBasis, number> = { group: 0, adult: 0, childWithBed: 0, childWithoutBed: 0 }
  const originalComponents = { land: 0, visa: 0, insurance: 0 }
  const additionalServices: PackagePriceLine[] = []
  for (const row of rows) {
    const { basis, description, withMarkup, supplierTax } = row
    const absorbedVisa = row.category === 'visa' && settings.absorbVisa
    const category = absorbedVisa ? 'land' : row.category
    const isFlight = category === 'flight'
    const beforeDiscount = (absorbedVisa ? 0 : withMarkup * (isFlight ? flightScale : packageScale)) + supplierTax
    if (category === 'land') landByBasis[basis] += beforeDiscount
    if (category === 'land' || category === 'additional') packageByBasis[basis] += beforeDiscount
    if (category === 'additional') {
      if (beforeDiscount > 0) additionalServices.push({ label: description?.trim() || 'Additional service', amount: beforeDiscount })
    } else if (category !== 'flight') {
      originalComponents[category] += beforeDiscount
    }
    const rowBase = isFlight ? 0 : beforeDiscount * (1 - reduction)
    const rowFlights = isFlight ? beforeDiscount : 0
    allocatedSales += rowBase + rowFlights
    const share = preTaxSales > 0 ? Math.min(1, allocatedSales / preTaxSales) : 0
    const planned = !quoteContext && settings.illustrativePricing && collection?.valid ? collection : customerTax
    const nextGst = Math.round(planned.gst * share)
    const nextTcs = Math.round(planned.tcs * share)
    const rowGst = (nextGst - allocatedGst) / 100
    const rowTcs = (nextTcs - allocatedTcs) / 100
    allocatedGst = nextGst
    allocatedTcs = nextTcs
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
  }

  const gst = allocatedGst / 100
  const tcs = allocatedTcs / 100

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
  const supplierTotal = supplierTotals.net / 100
  const sellingSubtotal = originalSellingPrice - discount
  const cashProfit = profitAmounts({
    preTaxSales, preTaxBuying: supplierTotal, eligibleBuying,
    supplierTcs: supplierTotals.tcs, supplierGst: supplierTotals.gst,
    expenses: settings.directExpenses ?? '', recoveries: refined ? [] : settings.tcsRecoveries ?? [],
  })
  // Pass-through supplier taxes are recovered in the sale and deducted once from cash profit.
  const taxExclusiveSales = paise(preTaxSales) - supplierTotals.gst - supplierTotals.tcs
  const operating = taxExclusiveSales - supplierTotals.net
  const profit = {
    ...cashProfit, operating,
    markup: eligibleBuying > 0 ? cashProfit.projectedCash / paise(eligibleBuying) * 100 : null,
    margin: taxExclusiveSales > 0 ? operating / taxExclusiveSales * 100 : null,
  }
  const actualProfit = profit.operating / 100
  const actualMarkup = profit.markup
  const totalWithFlights = quoteContext ? paise(preTaxSales) / 100 : sellingSubtotal + flightsSellingPrice
  const total = (paise(totalWithFlights) + paise(gst) + paise(tcs)) / 100
  const adults = Math.max(0, Math.floor(travellers?.adults ?? 0))
  const children = Math.max(0, Math.floor(travellers?.children ?? 0))
  const count = adults + children
  const inferred = inferredChildrenWithBed({ ...option, costs: selected }, travellers)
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

  const packagePerPerson = (type: CustomerType) => counts[type] && count
    ? packageByBasis[type] / counts[type] + packageByBasis.group / count : 0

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
  const ready = selected.length > 0 && incompleteRows === 0 && validPercentages && discountValid &&
    Number.isSafeInteger(paise(preTaxSales)) && preTaxSales >= 0
  // Cash profit starts from the pre-tax sale. Supplier TCS remains reserved
  // and customer GST and TCS never enter the shareable amount.
  const projectedShareableProfit = refined && ready && quoteContext.tripType &&
    supplierTotals.valid && profit.valid ? Math.max(0, profit.projectedCash) : null
  const financialIssues = [
    ...(quoteContext && !quoteContext.tripType ? ['Select Domestic or International in Customer Details.'] : []),
    ...(quoteContext && !qualifyingTourPackage && (!gstRate || parsePercent(gstRate) === null || Number(gstRate) > 100) ? ['Enter the applicable GST rate for this service.'] : []),
    ...(quoteContext && tcsExemption && !/\p{L}/u.test(tcsExemption) ? ['Enter the basis for overseas TCS exemption.'] : []),
    ...(!supplierTotals.valid ? ['Check supplier tax amounts and payment splits.'] : []),
    ...(!customerTax.valid ? ['Check the quote’s customer tax amounts and exemption basis.'] : []),
    ...(!profit.valid ? ['Check expenses and TCS recovery references and amounts.'] : []),
  ]
  const statutory = collection?.statutory
  const settlement = statutory && settlementAmounts(settings.taxSettlement, statutory.gst, statutory.tcs)
  const taxMismatch = statutory && collection && (collection.gst !== statutory.gst || collection.tcs !== statutory.tcs)
  const collectionIssues = [
    ...(!paymentMatches ? ['Allocate the full selling price before tax across the payment splits.'] : []),
    ...(!settings.customerTerms || !collection?.reviewed ? ['Complete the customer tax assessment and record its basis.'] : []),
    ...(collection?.taxableBasesMatch === false ? ['Match each tax’s exempt split amounts to the tax assessment.'] : []),
    ...(taxMismatch ? ['Split GST and TCS must each match the tax assessment.'] : []),
    ...(settlement && !settlement.valid ? ['Check statutory payments and their challan or credit reference.'] : []),
    ...(!cash.valid ? ['Enter a valid amount for other cash received.'] : []),
    ...(cash.flagged ? ['Cash reaches the ₹2,00,000 receipt limit. Review cash for the same payer, day, transaction and event.'] : []),
    ...(settings.illustrativePricing ? ['Illustrative arithmetic only. This sample is ineligible for issuance and distribution.'] : []),
  ]
  const reconciliationKey = pricingFingerprint({ inputs: [
    payments, settings.customerTerms, settings.relatedCash, settings.taxSettlement,
    settings.directExpenses, collectionBase, supplierTotals.payable, profit.projectedCash,
  ] }, null)
  const eligible = ready && categoryCountsValid && reconciled && financialIssues.length === 0 &&
    collectionIssues.length === 0 && collection?.reconciled && settings.reconciliationKey === reconciliationKey
  const distributable = eligible ? Math.max(0, profit.projectedCash) : null
  return {
    byCategory, selected, settings, projectedShareableProfit, qualifyingTourPackage, incompleteRows, validPercentages, ready, financialIssues, collectionIssues, profit, supplier, supplierTotals, collection, collectionBase, paymentMatches, settlement, reconciliationKey, distributable,
    supplierTotal, taxExclusiveSales, flightsSellingPrice, originalSellingPrice, discount, discountValid, actualProfit, actualMarkup, sellingSubtotal, totalWithFlights,
    gst, tcs, flightGst, flightTcs, total, count, counts, children, childSplitValid, categoryCountsValid,
    packageLines, originalComponents, packagePerPerson, landByBasis, suggestedBase, perPersonPrices, allocatedTotals, expectedTotals, difference, reconciled,
  }
}
export type PricingResult = ReturnType<typeof calculate>
