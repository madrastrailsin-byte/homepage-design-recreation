export const paymentModes = ['Cash', 'Bank Transfer', 'UPI', 'Card'] as const

export type PaymentSplit = { id: string; mode: typeof paymentModes[number]; amount: string }
export type CustomerPayment = PaymentSplit & { collectGst?: boolean; collectTcs?: boolean }
export type Tax = { applies: boolean; rate: string }
export type SupplierTerms = {
  gst: Tax
  tcs: Tax
  tcsOnGst: boolean
  recoverableGst: string
  payments: PaymentSplit[]
}
export type CustomerTax = Tax & { exempt: string; basis: string }
export type CustomerTerms = { gst: CustomerTax; tcs: CustomerTax; tcsOnGst: boolean; gstExcludedFromTcs: string }
export type Recovery = { id: string; reference: string; amount: string }

export const supplierDefaults: SupplierTerms = {
  gst: { applies: false, rate: '' }, tcs: { applies: false, rate: '' },
  tcsOnGst: false, recoverableGst: '', payments: [],
}
export const customerDefaults: CustomerTerms = {
  gst: { applies: true, rate: '5', exempt: '', basis: '' },
  tcs: { applies: true, rate: '2', exempt: '', basis: '' }, tcsOnGst: true, gstExcludedFromTcs: '',
}

export function paise(amount: number) {
  return Math.round((amount + Number.EPSILON) * 100)
}

function entered(value: string) {
  if (value === '') return 0
  const amount = Number(value)
  return /^\d+(?:\.\d+)?$/.test(value) && Number.isFinite(amount) ? amount : NaN
}

function moneyInput(value: string) {
  if (value !== '' && !/^\d+(?:\.\d{1,2})?$/.test(value)) return NaN
  const amount = paise(entered(value))
  return Number.isSafeInteger(amount) ? amount : NaN
}

function taxAmount(base: number, tax: Tax) {
  if (!tax.applies) return 0
  const rate = entered(tax.rate)
  return rate > 0 && rate <= 100 ? Math.round(base * rate / 100) : NaN
}

export function paymentTotals(payments: PaymentSplit[]) {
  let total = 0, cash = 0
  let valid = true
  for (const payment of payments) {
    const amount = moneyInput(payment.amount)
    if (!paymentModes.includes(payment.mode) || !(amount > 0)) {
      valid = false
      continue
    }
    total += amount
    if (payment.mode === 'Cash') cash += amount
  }
  return { total, cash, valid }
}

export function supplierAmounts(net: number, terms: SupplierTerms | undefined) {
  const base = paise(net)
  const s = terms ?? supplierDefaults
  const gst = taxAmount(base, s.gst)
  const tcs = taxAmount(base + (s.tcsOnGst ? gst : 0), s.tcs)
  const recoverable = s.gst.applies ? moneyInput(s.recoverableGst) : 0
  const payable = base + gst + tcs
  const split = paymentTotals(s.payments)
  const valid = Number.isFinite(payable) && recoverable >= 0 && recoverable <= gst &&
    split.valid && (!s.payments.length || split.total === payable)
  return { gst, tcs, payable, nonRecoverableGst: gst - recoverable, valid }
}

export function customerAmounts(preTax: number, terms: CustomerTerms) {
  const sales = paise(preTax)
  const hasBasis = (tax: CustomerTax) => /\p{L}/u.test(tax.basis)
  function base(tax: CustomerTax) {
    const exempt = moneyInput(tax.exempt)
    if (!tax.applies) return { taxable: 0, exempt: 0, outside: sales, valid: sales === 0 || hasBasis(tax) }
    return {
      taxable: Math.max(0, sales - exempt), exempt, outside: 0,
      valid: exempt >= 0 && exempt <= sales && (exempt === 0 || hasBasis(tax)),
    }
  }
  const gstBase = base(terms.gst)
  const tcsBase = base(terms.tcs)
  const gst = gstBase.taxable === 0 ? 0 : taxAmount(gstBase.taxable, terms.gst)
  const excluded = terms.tcs.applies && terms.tcsOnGst ? moneyInput(terms.gstExcludedFromTcs) : 0
  const tcs = tcsBase.taxable === 0 ? 0 : taxAmount(
    tcsBase.taxable + (terms.tcsOnGst ? Math.max(0, gst - excluded) : 0), terms.tcs,
  )
  return { gst, tcs, gstBase, tcsBase, valid: gstBase.valid && tcsBase.valid && Number.isFinite(gst + tcs) &&
    excluded >= 0 && excluded <= gst && (excluded === 0 || hasBasis(terms.tcs)) }
}

export function profitAmounts(input: {
  preTaxSales: number; preTaxBuying: number; eligibleBuying: number
  supplierTcs: number; nonRecoverableGst: number; expenses: string; recoveries: Recovery[]
}) {
  const sales = paise(input.preTaxSales)
  const operating = sales - paise(input.preTaxBuying)
  const eligible = paise(input.eligibleBuying)
  const expenses = moneyInput(input.expenses)
  const seen = new Set<string>()
  let corpusRecovery = 0
  let valid = Number.isFinite(expenses + input.supplierTcs + input.nonRecoverableGst)
  for (const recovery of input.recoveries) {
    if (!recovery.reference.trim() && !recovery.amount.trim()) continue
    const ref = recovery.reference.trim().toLowerCase()
    const amount = moneyInput(recovery.amount)
    if (!ref || seen.has(ref) || !(amount > 0)) {
      valid = false
      continue
    }
    seen.add(ref)
    corpusRecovery += amount
  }
  const distributable = operating - input.nonRecoverableGst - expenses - input.supplierTcs
  return {
    operating, distributable, corpusRecovery, remainingReserve: input.supplierTcs - corpusRecovery,
    markup: eligible > 0 ? operating / eligible * 100 : null, margin: sales > 0 ? operating / sales * 100 : null,
    valid: valid && corpusRecovery <= input.supplierTcs,
  }
}

export function cashReview(plannedCash: number, relatedCash: string) {
  const related = moneyInput(relatedCash)
  return { valid: Number.isFinite(related), flagged: plannedCash > 0 && plannedCash + related >= 20_000_000 }
}

export const collectionTaxRates = { gst: 5, tcs: 2 } as const

// Payment estimates are separate from the quotation's assessed GST and TCS.
export function calculateCollectionTaxes(payments: CustomerPayment[]) {
  const rows = payments.map(payment => {
    const amount = moneyInput(payment.amount) || 0
    const gst = payment.collectGst ? Math.round(amount * collectionTaxRates.gst / 100) : 0
    const tcs = payment.collectTcs ? Math.round(amount * collectionTaxRates.tcs / 100) : 0
    return { gst, tcs, total: amount + gst + tcs }
  })
  return {
    rows,
    gst: rows.reduce((sum, row) => sum + row.gst, 0),
    tcs: rows.reduce((sum, row) => sum + row.tcs, 0),
    cash: rows.reduce((sum, row, index) => sum + (payments[index].mode === 'Cash' ? row.total : 0), 0),
  }
}
