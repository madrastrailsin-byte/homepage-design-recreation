import {
  calculateCollectionTaxes, customerAmounts, paise, paymentTotals,
  type CustomerPayment, type CustomerTerms,
} from '@/lib/team/pricingFinance'

export type PricingPayment = CustomerPayment & { calculateTaxes?: true }

export function calculatePricingCollection(payments: PricingPayment[], sale: number, terms?: CustomerTerms) {
  const usesCalculatedTaxes = payments.some(payment => payment.calculateTaxes)
  if (!usesCalculatedTaxes || !terms) return { ...calculateCollectionTaxes(payments, sale, terms), taxableBasesMatch: true }

  const statutory = customerAmounts(sale, terms)
  const previous = calculateCollectionTaxes(payments, sale, terms)
  const gstRate = terms.gst.applies ? Number(terms.gst.rate) : 0
  const tcsRate = terms.tcs.applies ? Number(terms.tcs.rate) : 0
  let gstBase = 0
  let computedGstBase = 0
  let tcsBase = 0
  const rows = payments.map((payment, index) => {
    const amount = paymentTotals([payment]).total
    const old = previous.rows[index]
    const gstApplies = terms.gst.applies && payment.collectGst === true
    const tcsApplies = terms.tcs.applies && payment.collectTcs === true
    if (payment.calculateTaxes ? gstApplies : old.gst > 0) gstBase += amount
    if (payment.calculateTaxes ? tcsApplies : old.tcs > 0) tcsBase += amount
    if (!payment.calculateTaxes) return { amount, gst: old.gst }
    const priorGst = Math.round(computedGstBase * gstRate / 100)
    if (gstApplies) computedGstBase += amount
    return { amount, gst: Math.round(computedGstBase * gstRate / 100) - priorGst }
  })

  // GST on an exempt TCS split counts toward any GST excluded from the TCS base.
  const gstOnTcsSplits = rows.reduce((sum, row, index) =>
    sum + (payments[index].calculateTaxes ? (terms.tcs.applies && payments[index].collectTcs ? row.gst : 0)
      : (previous.rows[index].tcs > 0 ? row.gst : 0)), 0)
  const collectedGst = rows.reduce((sum, row) => sum + row.gst, 0)
  const targetGstInTcs = Math.max(0, collectedGst - paise(Number(terms.gstExcludedFromTcs)))
  const eligibleGstShare = terms.tcsOnGst && gstOnTcsSplits > 0
    ? Math.min(1, targetGstInTcs / gstOnTcsSplits) : 0
  let allocatedGst = 0
  let computedTcsBase = 0
  const calculated = payments.map((payment, index) => {
    if (!payment.calculateTaxes) return payment
    const { amount, gst } = rows[index]
    const priorTcs = Math.round(computedTcsBase * tcsRate / 100)
    if (terms.tcs.applies && payment.collectTcs) {
      const priorGst = Math.round(allocatedGst * eligibleGstShare)
      allocatedGst += gst
      computedTcsBase += amount + Math.round(allocatedGst * eligibleGstShare) - priorGst
    }
    const tcs = Math.round(computedTcsBase * tcsRate / 100) - priorTcs
    return { ...payment, gst: String(gst / 100), tcs: String(tcs / 100) }
  })

  const collection = calculateCollectionTaxes(calculated, sale, terms)
  // Historic entered-tax plans retain their original validation. Once all rows
  // use the new calculation, also reconcile the taxable consideration for each tax.
  const taxableBasesMatch = payments.some(payment => !payment.calculateTaxes) ||
    (gstBase === statutory.gstBase.taxable && tcsBase === statutory.tcsBase.taxable)
  return { ...collection, taxableBasesMatch }
}
