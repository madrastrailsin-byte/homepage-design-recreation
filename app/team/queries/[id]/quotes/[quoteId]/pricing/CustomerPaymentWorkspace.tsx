'use client'

import { useEffect, useState, useCallback } from 'react'
import { useParams } from 'next/navigation'
import { createSupabaseBrowserClient } from '@/lib/supabase/browser'
import FinanceEntry from '@/app/team/FinanceEntry'
import { preciseMoney, type PricingResult, type PricingSettings } from './pricingModel'
import styles from './PricingWorkspace.module.css'

type Receipt = {
  id: string
  query_id: string
  payment_date: string
  payer_name: string
  amount: number | string
  payment_mode: string
  transaction_reference?: string
  receipt_snapshot?: { booking_reference?: string }
}

type Booking = {
  id: string
  reference: string
  customer_name: string
}

export default function CustomerPaymentWorkspace({ result, readOnly = false, internalEstimate }: {
  result: PricingResult
  update: (patch: Partial<PricingSettings>) => void
  readOnly?: boolean
  internalEstimate: number
}) {
  const { id } = useParams<{ id: string }>()
  const [rows, setRows] = useState<Receipt[]>([])
  const [booking, setBooking] = useState<Booking>()
  const [adding, setAdding] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (readOnly) {
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const db = createSupabaseBrowserClient()
      const response = await db.rpc('get_team_customer_collections', { p_query_id: id })
      if (response.error) throw response.error

      const data = response.data
      if (!Array.isArray(data?.collections) ||
          !Array.isArray(data?.bookings)) {
        throw new Error('Unexpected finance ledger response.')
      }

      setRows(data.collections.filter(
        (row: Receipt) => row.query_id === id
      ))
      setBooking(data.bookings.find(
        (row: Booking) => row.id === id
      ))
    } catch {
      setError('Unable to verify the collections ledger.')
    } finally {
      setLoading(false)
    }
  }, [id, readOnly])

  useEffect(() => { void load() }, [load])

  const money = (n: number) => preciseMoney.format(n)
  const received = rows.reduce(
    (sum, row) => sum + Number(row.amount), 0
  )

  return <>
    <section className={styles.payments}>
      <h3>Actual Customer Collections</h3>
      <div className={styles.scroll}>
        <table className={styles.paymentTable}>
          <thead><tr>
            <th>Date</th>
            <th>Payment Mode</th>
            <th>Amount</th>
            <th>Reference No.</th>
          </tr></thead>
          <tbody>
            {rows.map(row => <tr key={row.id}>
              <td>{row.payment_date}</td>
              <td>{row.payment_mode}</td>
              <td>{money(Number(row.amount))}</td>
              <td>{row.transaction_reference || '—'}</td>
            </tr>)}
            {!rows.length && <tr><td colSpan={4}>
              {loading ? 'Loading collections…' :
               error ? 'Collections unavailable' :
               readOnly ? 'Preview only' : 'No payments recorded'}
            </td></tr>}
          </tbody>
        </table>
      </div>

      {error && <p role="alert">{error}</p>}

      <div className={styles.paymentFooter}>
        <button type="button" className={styles.button}
          disabled={loading || !!error || !booking || readOnly}
          onClick={() => setAdding(true)}>
          + Add Payment
        </button>
      </div>

      {adding && booking && <FinanceEntry
        section="Collections"
        bookings={[booking]}
        onClose={() => setAdding(false)}
        onSaved={() => {
          setAdding(false)
          void load()
        }}
      />}

      <dl className={styles.ledger}>
        <div>
          <dt>Total Received</dt>
          <dd>{loading || error || readOnly ? '—' : money(received)}</dd>
        </div>
        <div className={styles.ledgerTotal}>
          <dt>Outstanding Balance (Internal Estimate)</dt>
          <dd>{loading || error || readOnly ? '—' :
            money(Math.max(0, internalEstimate - received))}</dd>
        </div>
      </dl>
    </section>

    {(!result.ready || !result.categoryCountsValid ||
      result.financialIssues.length > 0) &&
      <p role="status" className={styles.validation}>
        {[
          !result.discountValid && 'Check discount.',
          !result.ready && 'Check booking costs and markup.',
          !result.categoryCountsValid && 'Check traveller counts.',
          ...result.financialIssues,
        ].filter(Boolean).join(' ')}
      </p>}
  </>
}
