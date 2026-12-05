import type { PricingQuote } from './PricingCalculator'
import { customerDefaults, supplierDefaults } from '../../../../../../../lib/team/pricingFinance'

export const pricingReviewQuote: PricingQuote = {
  id: 'review-quote',
  queryId: 'review-booking',
  vendorName: '',
  title: 'Local pricing review',
  travellers: { adults: 4, children: 0 },
  options: [{
    id: 'review-option',
    name: 'Package option',
    hotels: [],
    costs: [
      { id: 'review-land', category: 'land', description: 'Land package', currency: 'USD', amount: 1770,
        pricingBasis: 'adult', rateOverride: '95', supplierTerms: {
          ...supplierDefaults, tcs: { applies: true, rate: '2' },
        } },
      { id: 'review-visa', category: 'visa', description: 'Visa', currency: 'INR', amount: 2800, pricingBasis: 'adult' },
    ],
    pricing: {
      markupPct: '15.492',
      visaMarkupApplies: false,
      discountInr: 0,
      absorbVisa: true,
      agreedPackagePrice: 788000,
      illustrativePricing: true,
      collectionPricingVersion: 1,
      customerPayments: [
        { id: 'review-cash', mode: 'Cash', amount: '500000', gst: '0', tcs: '0' },
        { id: 'review-bank', mode: 'Bank Transfer', amount: '288000', gst: '14400', tcs: '5760' },
      ],
      customerTerms: customerDefaults,
    },
  }],
}
