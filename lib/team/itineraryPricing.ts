// Shared non-secret fingerprint to detect outdated customer price snapshots.
// This is a change detector, not an authorization or security mechanism.
export function pricingFingerprint(options: unknown, travellers: unknown): string {
  // JSONB can reorder object keys; canonicalize them before hashing.
  const pricedOptions = Array.isArray(options) ? options.map(option => {
    if (!option || !Array.isArray(option.hotels)) return option
    const hotels = option.hotels.map((hotel: unknown) => {
      if (!hotel || typeof hotel !== 'object' || !('roomCategory' in hotel)) return hotel
      const pricedHotel = { ...hotel }
      delete pricedHotel.roomCategory
      return pricedHotel
    })
    const pricedOption = { ...option, hotels }
    const validatedPricing = option.pricing?.pricingValidationVersion === 1
    if (Array.isArray(option.costs) && option.costs.some((cost: Record<string, unknown> | null) => cost && 'supplierTerms' in cost)) {
      pricedOption.costs = option.costs.map((cost: Record<string, unknown> | null) => {
        if (!cost || !('supplierTerms' in cost)) return cost
        const pricedCost = { ...cost }
        if (validatedPricing && cost.supplierTerms && typeof cost.supplierTerms === 'object') {
          const terms = cost.supplierTerms as Record<string, unknown>
          const payments = Array.isArray(terms.payments) ? terms.payments.map(({ id, mode, amount }) => ({ id, mode, amount })) : terms.payments
          pricedCost.supplierTerms = { ...terms, payments }
        } else delete pricedCost.supplierTerms
        return pricedCost
      })
    }
    if (option.pricing && typeof option.pricing === 'object') {
      const pricing = { ...option.pricing }
      delete pricing.primarySupplierCosts
      delete pricing.reconciliationKey
      if (!validatedPricing) {
        for (const field of ['relatedCash', 'directExpenses', 'tcsRecoveries', 'taxSettlement']) delete pricing[field]
      }
      if (pricing.collectionPricingVersion === 1 && Array.isArray(pricing.customerPayments)) {
        pricing.customerPayments = pricing.customerPayments.map((payment: Record<string, unknown>) => {
          const planned = { ...payment }
          if (!validatedPricing || payment.mode !== 'Cash') delete planned.received
          delete planned.receiptReference
          return planned
        })
      } else delete pricing.customerPayments
      if (Object.keys(pricing).length || Object.keys(option.pricing).length === 0) pricedOption.pricing = pricing
      else delete pricedOption.pricing
    }
    return pricedOption
  }) : options
  const source = JSON.stringify({ options: pricedOptions, travellers }, (_key, value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const record = value as Record<string, unknown>
      return Object.keys(record).sort().reduce<Record<string, unknown>>((sorted, key) => {
        sorted[key] = record[key]
        return sorted
      }, {})
    }
    return value
  })
  let hash = 2166136261
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16)
}

export type PackagePriceLine = { label: string; amount: number }

export type CustomerPrice = {
  originalLandPerPerson?: number
  landBeforeTax?: number
  label: string
  count: number
  withFlights: number
  withoutFlights: number
}

export type PublicOptionPrice = {
  showCustomerTaxes?: boolean
  discountInr?: number
  packageLines?: PackagePriceLine[]
  landBeforeTax?: number
  flightsBeforeTax?: number
  optionId: string
  totalWithFlights: number
  totalWithoutFlights: number
  gst?: number
  tcs?: number
  gstRate?: number
  tcsRate?: number
  perPerson: CustomerPrice[]
}

export type PublicPriceSnapshot = {
  fingerprint: string
  savedAt: string
  options: PublicOptionPrice[]
}

export function formatInr(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR',
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(Math.ceil(value))
}
