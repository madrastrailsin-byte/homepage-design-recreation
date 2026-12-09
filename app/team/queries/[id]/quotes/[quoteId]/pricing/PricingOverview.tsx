import { customerDefaults } from '@/lib/team/pricingFinance'
import type { ReactNode } from 'react'
import { CUSTOMER_TYPES, preciseMoney, type PackageOption, type PricingResult, type PricingSettings } from './pricingModel'
import styles from './PricingWorkspace.module.css'

const money = (n: number) => Number.isFinite(n) ? preciseMoney.format(n) : '—'

function Line({ label, children, total = false }: {
  label: ReactNode; children: ReactNode; total?: boolean
}) {
  return <div className={total ? styles.ledgerTotal : undefined}>
    <dt>{label}</dt><dd>{children}</dd>
  </div>
}

import CustomerPaymentWorkspace from './CustomerPaymentWorkspace'

export default function PricingOverview({ option, result, update, readOnly = false }: {
  readOnly?: boolean;
  option: PackageOption
  result: PricingResult
  update: (patch: Partial<PricingSettings>) => void
}) {
  const { settings } = result
  const terms = settings.customerTerms ?? customerDefaults
  const cashPayment = (settings.customerPayments ?? [])
    .filter(row => row.mode === 'Cash')
    .reduce((sum, row) => sum + (Number(row.amount) || 0), 0)

  const gross = Array.from(result.supplier.values())
    .reduce((sum, row) => sum + row.payable, 0) / 100
  const complete = option.costs.length > 0 &&
    option.costs.every(cost => result.supplier.get(cost.id)?.valid)
  const original = result.totalWithFlights + result.discount
  const showTax = settings.showCustomerTaxes !== false

  const remainingNonCash = Math.max(
    0, Math.round(result.totalWithFlights) - cashPayment
  )
  const estimatedGst = Math.round(remainingNonCash * 0.05)
  const estimatedTcs = Math.round(
    (remainingNonCash + estimatedGst) * 0.02
  )
  const estimatedPayable = Math.round(result.totalWithFlights)
    + estimatedGst + estimatedTcs

  const land = result.originalSellingPrice -
    result.originalComponents.visa - result.originalComponents.insurance

  return <div className={styles.cleanOverview}>
    <section>
      <h3>Booking Cost & Selling Price</h3>
      <dl className={styles.ledger}>
        <Line label="Total Buying Cost (Including Taxes)">
          {complete ? money(gross) : 'Pending'}
        </Line>
        <Line label="MT Markup (%)">
          <input className={styles.control} inputMode="decimal"
            aria-label="MT Markup"
            value={settings.markupPct}
            onChange={e => update({markupPct: e.target.value})} />
        </Line>
        <Line label="Markup Amount">
          {money(original - result.supplierTotals.payable / 100)}
        </Line>
        <Line label="Selling Price Before Discount">{money(original)}</Line>
        <Line label="Discount">
          <input className={styles.control}
            type="text" inputMode="numeric"
            aria-label="Discount"
            value={money(settings.discountInr ?? 0)}
            onFocus={e => e.currentTarget.select()}
            onChange={e => update({
              discountInr: Number(e.target.value.replace(/[^0-9]/g, '')) || 0
            })} />
        </Line>
        <Line label="Number of Travellers">{result.count}</Line>
        <Line label="Average Per Person Cost">
          {result.count ? money(result.totalWithFlights / result.count) : '—'}
        </Line>
        <Line label="Agreed Selling Price (Before Tax)" total>
          {money(result.totalWithFlights)}
        </Line>

        <Line label="Cash Payment">
          <span className={styles.currencyInput}>

            <input className={styles.control}
              aria-label="Cash Payment"
              type="text" inputMode="numeric"
              value={money(cashPayment)}
              onChange={e => {
                const rows = settings.customerPayments ?? []
                const existing = rows.find(row => row.mode === 'Cash')
                const amount = String(Math.max(0, Math.round(Number(e.target.value.replace(/[^0-9]/g, '')) || 0)))
                update({ customerPayments: [
                  ...rows.filter(row => row.mode !== 'Cash'),
                  existing ? { ...existing, amount } : {
                    id: crypto.randomUUID(), mode: 'Cash', amount,
                    calculateTaxes: true,
                    collectGst: terms.gst.applies,
                    collectTcs: terms.tcs.applies
                  }
                ] })
              }} />
          </span>
        </Line>
        <Line label="Remaining Non-Cash Amount">
          {money(remainingNonCash)}
        </Line>



        <Line label="Estimated GST (5%)">{money(estimatedGst)}</Line>

        <Line label="Estimated TCS (2%)">{money(estimatedTcs)}</Line>
        <Line label="Internal Payment Estimate" total>{money(estimatedPayable)}</Line>
      </dl>
    </section>

    <section>
      <div className={styles.cleanHeading}>
        <h3>Customer Price Summary {showTax && "(Internal Preview)"}</h3>
        <label>
          <input type="checkbox" checked={showTax}
            onChange={e => update({showCustomerTaxes: e.target.checked})} />
          Include taxes
        </label>
      </div>
      <dl className={styles.ledger}>
        <Line label="Per Person Cost">
          {money(result.count ? result.totalWithFlights / result.count : 0)}
        </Line>
        <Line label="No. of Travellers">{result.count}</Line>
        <Line label="Total Land Cost" total>
          {money(result.totalWithFlights)}
        </Line>
        {showTax && <>
          <Line label="Estimated GST">{money(estimatedGst)}</Line>
          <Line label="Estimated TCS">{money(estimatedTcs)}</Line>
          <Line label="Internal Estimate" total>
            {money(estimatedPayable)}
          </Line>
        </>}
      </dl>
      {!showTax && <p className={styles.note}>
        Applicable GST and TCS are additional to the above-mentioned cost.
      </p>}

      <div style={{ marginTop: '24px' }}>
        <CustomerPaymentWorkspace
          result={result}
          update={update}
          readOnly={readOnly}
          internalEstimate={estimatedPayable}
        />
      </div>
    </section>
  </div>
}
