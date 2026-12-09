import { z } from 'zod'

const text = z.string()
const money = z.number().finite().nonnegative()
const count = z.number().int().nonnegative()
const image = text.refine(value => !value || /^https?:\/\//i.test(value))
const person = z.object({ label: text, count, originalLandPerPerson: money.optional(), landBeforeTax: money.optional(), withFlights: money, withoutFlights: money })
const hotel = z.object({
  roomCategory: text.optional(), city: text, name: text, stars: text, nights: count,
  imageUrl: image.optional(),
})
const prices = z.object({
  showCustomerTaxes: z.boolean().optional(),
  discountInr: money.optional(),
  packageLines: z.array(z.object({ label: text, amount: money })).optional(),
  landBeforeTax: money.optional(), flightsBeforeTax: money.optional(),
  totalWithFlights: money, totalWithoutFlights: money, gst: money.optional(), tcs: money.optional(),
  gstRate: money.max(100).optional(), tcsRate: money.max(100).optional(),
  perPerson: z.array(person),
})
const day = z.object({
  date: text.optional(), meals: z.array(z.enum(['Breakfast', 'Lunch', 'Dinner'])).optional(),
  title: text, location: text, description: text, activities: text, overnight: text, imageUrl: image,
})

export const publicItinerarySchema = z.object({
  title: text, introduction: text, heroImageUrl: image,
  customerName: text, reference: text, destination: text, travelDate: text,
  days: z.array(day), inclusions: z.array(text), exclusions: z.array(text),
  importantNotes: text, changesMade: text, validityDate: text,
  options: z.array(z.object({ name: text, hotels: z.array(hotel), prices })),
  revision: z.object({ prices: z.array(z.object({ name: text, previous: money, revised: money })), sections: z.array(text) }).optional(),
  consultant: z.object({ name: text, phone: text }).optional(),
})
