import { currentPriceSnapshot, type PublicPriceSnapshot, type PublicOptionPrice } from './itineraryPricing'

import type { StoredBookingStatus, TripType } from './bookingWorkflow'

export const itineraryMeals = ['Breakfast', 'Lunch', 'Dinner'] as const
export type ItineraryMeal = typeof itineraryMeals[number]

export type PublicDay = {
  date?: string
  meals?: ItineraryMeal[]
  title: string; location: string; description: string; activities: string;
  overnight: string; imageUrl: string
}
export type PublicHotel = { roomCategory?: string; city: string; name: string; stars: string; nights: number; imageUrl?: string }
export type PublicOption = {
  name: string
  hotels: PublicHotel[]
  prices: {
    discountInr?: PublicOptionPrice['discountInr']
    packageLines?: PublicOptionPrice['packageLines']
    landBeforeTax?: number
    flightsBeforeTax?: number
    totalWithFlights: number
    totalWithoutFlights: number
    gst?: number
    tcs?: number
    gstRate?: number
    tcsRate?: number
    perPerson: PublicOptionPrice['perPerson']
  }
}
export type PublicItineraryPayload = {
  title: string; introduction: string; heroImageUrl: string
  customerName: string; reference: string; destination: string; travelDate: string
  days: PublicDay[]; inclusions: string[]; exclusions: string[]
  importantNotes: string; changesMade: string; validityDate: string
  revision?: { prices: Array<{ name: string; previous: number; revised: number }>; sections: string[] }
  options: PublicOption[]
  consultant?: { name: string; phone: string }
}

type DraftInput = {
  startDate?: string
  title: string; introduction: string; heroImageUrl: string
  days: PublicDay[]; inclusions: string; exclusions: string
  importantNotes: string; changesMade: string; validityDate: string
  importNeedsReview?: string[]; prices?: PublicPriceSnapshot
}
type QueryInput = { id: string; status: StoredBookingStatus; trip_type: TripType | null; customer_name: string; reference: string; destination: string; travel_date: string }
type QuoteInput = {
  options: Array<{ id: string; name: string; hotels: Array<PublicHotel & { id: string }> }>
  travellers?: unknown
}

function clean(value: string): string { return value.trim() }
function safeImage(value: string): string {
  if (!value.trim()) return ''
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' || url.protocol === 'http:') return value.trim()
  } catch { /* Invalid URL */ }
  throw new Error('Photograph URLs must be valid HTTPS or HTTP links.')
}
function positiveMoney(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error('A customer price is missing or invalid. Return to Pricing Calculator.')
  }
  return value
}
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function itineraryDate(start: string, dayIndex: number): string {
  if (!validDate(start)) return ''
  const date = new Date(`${start}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + dayIndex)
  return date.toISOString().split('T')[0]
}

/** Explicit customer-facing allowlist: never serialize quote costs, supplier, markup or FX. */
export function buildPublicPayload(draft: DraftInput, query: QueryInput, quote: QuoteInput, consultant?: { name: string; phone: string },
  mode: 'publish' | 'preview' = 'publish'): PublicItineraryPayload {
  if (mode === 'publish') {
  if (!clean(draft.title)) throw new Error('Enter an itinerary title before publishing.')
  if (!clean(draft.introduction)) throw new Error('Enter the welcome overview before publishing.')
  if (!validDate(draft.validityDate)) throw new Error('Set a valid quotation expiry date before publishing.')
  if (draft.importNeedsReview?.length) throw new Error(`Resolve ${draft.importNeedsReview.length} imported detail(s) before publishing.`)
  if (!draft.days.length) throw new Error('Add the verified day-wise itinerary before publishing.')
  if (draft.days.some(day => !clean(day.title) || (!clean(day.description) && !clean(day.activities)))) {
    throw new Error('Each day needs a title and a verified description or activity.')
  }
  if (!clean(draft.inclusions) || !clean(draft.exclusions)) {
    throw new Error('Confirm package inclusions and exclusions before publishing.')
  }
  }

  if (!quote.options.length) throw new Error('Add package options before publishing.')
  if (!draft.prices || !currentPriceSnapshot(draft.prices, quote.options, quote.travellers, query)) {
    throw new Error('Customer prices are missing or outdated. Save them again in Pricing Calculator.')
  }
  const prices = draft.prices.options
  if (prices.length !== quote.options.length) throw new Error('Customer price options do not match the selected quotation.')
  const options = quote.options.map(option => {
    const price = prices.find(p => p.optionId === option.id)
    if (!price) throw new Error(`Missing customer prices for ${option.name || 'a package option'}.`)
    if (!Array.isArray(price.perPerson) || !price.perPerson.length) {
      throw new Error('Per-person customer prices are incomplete.')
    }
    return {
      name: clean(option.name),
      hotels: option.hotels.map(hotel => ({
        city: clean(hotel.city), name: clean(hotel.name), stars: clean(hotel.stars),
        nights: Number.isFinite(hotel.nights) ? hotel.nights : 0,
        imageUrl: safeImage(hotel.imageUrl || ''),
        roomCategory: clean(hotel.roomCategory ?? ''),
      })),
      prices: {
        totalWithFlights: positiveMoney(price.totalWithFlights),
        showCustomerTaxes: price.showCustomerTaxes !== false,
        ...(Array.isArray(price.packageLines) ? {
          packageLines: price.packageLines.map(line => ({
            label: clean(line.label), amount: positiveMoney(line.amount),
          })),
        } : {}),
        ...(typeof price.discountInr === 'number' && price.discountInr > 0
          ? { discountInr: positiveMoney(price.discountInr) } : {}),
        ...(typeof price.landBeforeTax === 'number'
          ? { landBeforeTax: positiveMoney(price.landBeforeTax) } : {}),
        ...(typeof price.flightsBeforeTax === 'number'
          ? { flightsBeforeTax: positiveMoney(price.flightsBeforeTax) } : {}),

        totalWithoutFlights: positiveMoney(price.totalWithoutFlights),
        ...(typeof price.gst === 'number' ? { gst: positiveMoney(price.gst) } : {}),
        ...(typeof price.tcs === 'number' ? { tcs: positiveMoney(price.tcs) } : {}),
        ...(typeof price.gstRate === 'number' ? { gstRate: positiveMoney(price.gstRate) } : {}),
        ...(typeof price.tcsRate === 'number' ? { tcsRate: positiveMoney(price.tcsRate) } : {}),
        perPerson: price.perPerson.map(p => ({
          label: clean(p.label), count: p.count,
          withFlights: positiveMoney(p.withFlights),
          ...(typeof p.originalLandPerPerson === 'number'
            ? { originalLandPerPerson: positiveMoney(p.originalLandPerPerson) } : {}),
          ...(typeof p.landBeforeTax === 'number'
            ? { landBeforeTax: positiveMoney(p.landBeforeTax) } : {}),

          withoutFlights: positiveMoney(p.withoutFlights),
        })),
      },
    }
  })
  const startDate = draft.startDate ?? query.travel_date
  return {
    title: clean(draft.title), introduction: clean(draft.introduction),
    heroImageUrl: safeImage(draft.heroImageUrl),
    customerName: clean(query.customer_name), reference: clean(query.reference),
    destination: clean(query.destination), travelDate: startDate,
    ...(consultant ? { consultant: { name: clean(consultant.name), phone: clean(consultant.phone) } } : {}),
    days: draft.days.map((day, index) => ({
      date: itineraryDate(startDate, index),
      meals: itineraryMeals.filter(meal => day.meals?.includes(meal)),
      title: clean(day.title), location: clean(day.location),
      description: clean(day.description), activities: clean(day.activities),
      overnight: clean(day.overnight), imageUrl: safeImage(day.imageUrl),
    })),
    inclusions: draft.inclusions.split('\n').map(clean).filter(Boolean),
    exclusions: draft.exclusions.split('\n').map(clean).filter(Boolean),
    importantNotes: clean(draft.importantNotes), changesMade: clean(draft.changesMade),
    validityDate: draft.validityDate, options,
  }
}

export function isPublicItineraryPayload(value: unknown): value is PublicItineraryPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Record<string, unknown>
  return typeof item.title === 'string' && typeof item.customerName === 'string' &&
    typeof item.reference === 'string' && Array.isArray(item.days) &&
    Array.isArray(item.options) && Array.isArray(item.inclusions) &&
    Array.isArray(item.exclusions) && typeof item.validityDate === 'string'
}
