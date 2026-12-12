import { useState } from 'react'
import {
  paise, paymentModes, paymentTotals, supplierAmounts, type PaymentSplit, type SupplierPayment, type SupplierTerms,
} from '@/lib/team/pricingFinance'
import styles from './SupplierPaymentSplits.module.css'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 })
const format = (amount: number) => inr.format(amount / 100)

export function SupplierPaymentService({ name, net, terms, onChange, domestic = false, verifyGstCredit = false }: {
  domestic?: boolean
  verifyGstCredit?: boolean
  name: string
  net: number | null
  terms: SupplierTerms
  onChange: (patch: Partial<SupplierTerms>) => void
}) {
  const [error, setError] = useState('')
  const [decimalDraft, setDecimalDraft] = useState<{ id: string; value: string } | null>(null)
  const payable = net === null ? NaN : supplierAmounts(net, terms).payable
  const knownPayable = Number.isSafeInteger(payable)
  const { payments } = terms
  const { total: allocated } = paymentTotals(payments)
  const remaining = payable - allocated

  function savePayments(next: SupplierPayment[]) {
    setError('')
    onChange({ payments: next })
  }

  function updateAmount(payment: SupplierPayment, value: string) {
    if (!/^\d*(?:\.\d{0,2})?$/.test(value)) return
    const amount = /^\./.test(value) ? `0${value}`.replace(/\.$/, '') : value.replace(/\.$/, '')
    if (!Number.isSafeInteger(paise(Number(amount)))) return

    const next = payments.map(row => row.id === payment.id ? { ...row, amount } : row)
    const { total } = paymentTotals(next)
    if (knownPayable && total > payable && total > allocated) {
      const otherPayments = paymentTotals(payments.filter(row => row.id !== payment.id)).total
      setError(`This split can be at most ${format(Math.max(0, payable - otherPayments))}.`)
      return
    }

    setDecimalDraft(value.endsWith('.') ? { id: payment.id, value } : null)
    savePayments(next)
  }

  return (
    <fieldset className={styles.service}>
      <legend>{name}</legend>
      {verifyGstCredit && terms.gst.applies && <div className={styles.creditFields}>
        <label>Recoverable GST (₹)
          <input inputMode="decimal" value={terms.recoverableGst}
            onChange={event => onChange({ recoverableGst: event.target.value })} />
        </label>
        <label>GST credit verification reference
          <input value={terms.gstCreditVerificationReference ?? ''}
            onChange={event => onChange({ gstCreditVerificationReference: event.target.value })} />
        </label>
        {!terms.gstCreditVerificationReference?.trim() && <p>Supplier GST is included in the estimated cost until the credit is verified.</p>}
      </div>}
      <div className={styles.scroll}>
        <table className={styles.table} aria-label={`${name} payment splits`}>
          <thead>
            <tr>
              <th scope="col">Payment Mode</th>
              <th scope="col">Amount (INR)</th>
              <th scope="col">GST (5%)</th>
              <th scope="col">TCS (2%)</th>
              <th scope="col">Total Payable</th>
              <th scope="col">Remove</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((payment, index) => {
              const rowNumber = index + 1
              const { total, valid } = paymentTotals([payment])
              return (
                <tr key={payment.id}>
                  <td>
                    <select aria-label={`Payment mode ${rowNumber}`} value={payment.mode}
                      onChange={event => {
                        const mode = event.target.value as PaymentSplit['mode']
                        savePayments(payments.map(row => row.id === payment.id ? { ...row, mode } : row))
                      }}>
                      {paymentModes.map(mode => <option key={mode}>{mode}</option>)}
                    </select>
                  </td>
                  <td>
                    <input aria-label={`Amount (INR) for split ${rowNumber}`} inputMode="decimal" placeholder="0.00"
                      value={decimalDraft?.id === payment.id ? decimalDraft.value : payment.amount}
                      onChange={event => updateAmount(payment, event.target.value)}
                      onBlur={() => setDecimalDraft(null)} />
                  </td>
                  {(['applyGst', 'applyTcs'] as const).map(tax => (
                    <td key={tax}>
                      <input className={styles.check} type="checkbox"
                        aria-label={`${tax === 'applyGst' ? 'GST' : 'TCS'} for split ${rowNumber}`}
                        disabled={domestic && tax === 'applyTcs'}
                        checked={payment[tax] ?? false}
                        onChange={event => {
                          const checked = event.target.checked
                          savePayments(payments.map(row => row.id === payment.id ? { ...row, [tax]: checked } : row))
                        }} />
                    </td>
                  ))}
                  <td>{valid ? format(total) : '—'}</td>
                  <td><button type="button" aria-label={`Remove payment split ${rowNumber}`}
                    onClick={() => savePayments(payments.filter(row => row.id !== payment.id))}>×</button></td>
                </tr>
              )
            })}
            {!payments.length && <tr><td colSpan={6}>No payment splits added.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className={styles.footer}>
        <button type="button" disabled={knownPayable ? remaining <= 0 : payments.length > 0}
          onClick={() => savePayments([...payments, {
            id: crypto.randomUUID(),
            mode: 'Bank Transfer',
            amount: payments.length ? String(remaining / 100) : '',
          }])}>+ Add payment split</button>
        <span role="status">
          {knownPayable ? <>
            Supplier payable <strong>{format(payable)}</strong>
            {' · '}
            {remaining < 0 ? 'Over-allocated' : 'Unallocated'} <strong>{format(Math.abs(remaining))}</strong>
          </> : 'Supplier payable pending'}
        </span>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
    </fieldset>
  )
}
