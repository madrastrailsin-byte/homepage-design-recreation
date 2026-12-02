'use client'

import { useEffect, useState } from 'react'
import { createSupabaseBrowserClient } from '../../lib/supabase/browser'
import { inr } from './useDashboardFinance'
import FinanceEntry from './FinanceEntry'
import styles from './DashboardGlass.module.css'

type Row = Record<string, any>

export default function FinanceWorkspace({ section }: { section: string }) {
  const [data, setData] = useState<{
    bookings: Row[]
    collections: Row[]
    payments: Row[]
    queries: Row[]
  } | null>(null)

  const [search, setSearch] = useState('')
  const [month, setMonth] = useState('')
  const [error, setError] = useState('')
  const [showEntry, setShowEntry] = useState(false)
  const [reload, setReload] = useState(0)
  const [savedMessage, setSavedMessage] = useState('')

  useEffect(() => {
    const db = createSupabaseBrowserClient()
    let active = true

    async function load() {
      const [b,c,p,q] = await Promise.all([
        db.from('team_booking_finance').select('*'),
        db.from('team_collections').select('*').order('payment_date'),
        db.from('team_payments').select('*').order('payment_date'),
        db.from('team_queries').select(
          'id,reference,customer_name,status,is_test'
        ).eq('is_test',false)
      ])

      if (!active) return

      const problem = b.error || c.error || p.error || q.error
      if (problem) {
        setError(problem.message)
        return
      }

      setData({
        bookings: b.data ?? [],
        collections: c.data ?? [],
        payments: p.data ?? [],
        queries: q.data ?? []
      })
    }

    void load().catch(e => {
      if (active) setError(String(e))
    })

    return () => { active = false }
  }, [reload])

  if (error) return <p role="alert">{error}</p>
  if (!data) return <p>Loading financial records…</p>

  const queryMap = new Map(data.queries.map(q => [q.id,q]))
  const bookings = data.bookings.filter(b => queryMap.has(b.query_id))
  const ids = new Set(bookings.map(b => b.query_id))
  const collections = data.collections.filter(c => ids.has(c.query_id))
  const payments = data.payments.filter(p => ids.has(p.query_id))

  const ref = (id: string) => queryMap.get(id)?.reference ?? '—'
  const client = (id: string) => queryMap.get(id)?.customer_name ?? '—'

  const money = (n: unknown) =>
    n == null ? 'Pending' : inr(Number(n))

  const sum = (rows: Row[], field: string) =>
    rows.reduce((n,r) => n + Number(r[field] ?? 0), 0)

  const date = (v: string) =>
    new Date(v + 'T00:00:00').toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric'
    })

  const period = (v: string) => !month || v.startsWith(month)

  const tax = (rows: Row[], field: string) =>
    rows.some(r => r[field] == null)
      ? 'Pending' : money(sum(rows,field))

  let headers: string[] = []
  let rows: string[][] = []

  if (section === 'Client Accounts') {
    headers = [
      'Booking ID','Client','Total Payable',
      'Collected','Balance','Status'
    ]

    rows = bookings.filter(b => period(b.booking_date)).map(b => {
      const received = sum(
        collections.filter(c => c.query_id === b.query_id),'amount'
      )

      const balance = b.customer_payable == null
        ? null : Math.round(
          (Number(b.customer_payable) - received) * 100
        ) / 100

      return [
        ref(b.query_id),client(b.query_id),
        money(b.customer_payable),money(received),money(balance),
        balance == null ? 'Pending' :
        balance === 0 ? 'Completed' :
        balance < 0 ? 'Overpaid' : 'Outstanding'
      ]
    })
  }

  if (section === 'Collections') {
    headers = [
      'Date','Booking ID','Payer','Amount',
      'Mode','Received Into','Transaction Ref.'
    ]

    rows = collections.filter(c => period(c.payment_date)).map(c => [
      date(c.payment_date),ref(c.query_id),c.payer_name,
      money(c.amount),c.payment_mode,
      c.received_into ?? 'Unverified',
      c.transaction_reference ?? '—'
    ])
  }

  if (section === 'Payments') {
    headers = [
      'Date','Booking ID','Vendor','Purpose',
      'Amount','Mode','Paid From','Transaction Ref.'
    ]

    rows = payments.filter(p => period(p.payment_date)).map(p => [
      date(p.payment_date),ref(p.query_id),p.vendor_name,
      p.purpose ?? '—',money(p.amount),p.payment_mode,
      p.paid_from ?? 'Unverified',
      p.transaction_reference ?? '—'
    ])
  }

  if (section === 'Tax Ledger') {
    headers = [
      'Booking ID','Client','GST Collected','TCS Collected',
      'Vendor GST','Eligible Credit','Tax Liability'
    ]

    rows = bookings.flatMap(b => {
      const c = collections.filter(r =>
        r.query_id === b.query_id && period(r.payment_date)
      )
      const p = payments.filter(r =>
        r.query_id === b.query_id && period(r.payment_date)
      )

      if (month && !c.length && !p.length) return []

      return [[
        ref(b.query_id),client(b.query_id),
        tax(c,'gst_collected'),tax(c,'tcs_collected'),
        tax(p,'vendor_gst'),tax(p,'eligible_gst_credit'),
        'Pending reconciliation'
      ]]
    })
  }

  if (section === 'Profit Sharing') {
    headers = [
      'Booking ID','Client','Actual Profit',
      'Company 40%','Gideon 20%','Subi 20%','Sree 20%'
    ]

    rows = bookings.filter(b =>
      !b.is_personal &&
      period(b.booking_date) &&
      queryMap.get(b.query_id)?.status === 'Confirmed'
    ).map(b => {
      const profit = b.actual_profit
      const share = (rate: number) =>
        profit == null || Number(profit) < 0
          ? 'Pending' : money(Number(profit) * rate)

      return [
        ref(b.query_id),client(b.query_id),money(profit),
        share(.4),share(.2),share(.2),share(.2)
      ]
    })
  }

  const receiptRows = section === 'Collections'
    ? collections.filter(c => period(c.payment_date))
    : []

  if (section === 'Collections') headers.push('Receipt')

  const visible = rows.map((row,index) => ({
    row,
    receipt: receiptRows[index]
  })).filter(({ row }) =>
    row.join(' ').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <section className={styles.financeWorkspace}>
      <div className={styles.financeToolbar}>
        <span>{visible.length} records</span>
        {['Collections', 'Payments'].includes(section) && (
          <button type="button" onClick={() => {
            setSavedMessage('')
            setShowEntry(true)
          }}>
            + {section === 'Collections' ? 'Add Collection' : 'Add Payment'}
          </button>
        )}
        <input placeholder="Search records"
          aria-label="Search records"
          value={search}
          onChange={e => setSearch(e.target.value)} />
        <input type="month"
          aria-label="Select month"
          value={month}
          onChange={e => setMonth(e.target.value)} />
        <button type="button" onClick={() => setMonth('')}>
          All time
        </button>
      </div>

      {savedMessage && <p role="status" className="mt-finance-message">{savedMessage}</p>}

      {showEntry && (
        <FinanceEntry
          section={section}
          bookings={data.queries.filter(q =>
            ids.has(q.id) && q.status === 'Confirmed' && !q.is_test
          ).map(q => ({
            id: q.id,
            reference: q.reference,
            customer_name: q.customer_name
          }))}
          onClose={() => setShowEntry(false)}
          onSaved={() => {
            setShowEntry(false)
            setSearch('')
            setMonth('')
            setSavedMessage('Transaction saved to Supabase.')
            setReload(n => n + 1)
          }}
        />
      )}

      <div className={styles.financeTableWrap}>
        <table className={styles.financeTable}>
          <thead>
            <tr>{headers.map(h => <th key={h}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {visible.map(({ row, receipt },i) => (
              <tr key={i}>
                {row.map((v,j) => (
                  <td key={j} data-numeric={/\d/.test(v)}>{v}</td>
                ))}
                {receipt && (
                  <td>
                    <a className="mt-receipt-link"
                      href={`/team/receipts/${encodeURIComponent(receipt.id)}`}
                      target="_blank" rel="noopener noreferrer">
                      {receipt.receipt_number ? 'View Receipt' : 'Generate Receipt'}
                    </a>
                  </td>
                )}
              </tr>
            ))}
            {!visible.length && (
              <tr><td colSpan={headers.length}>
                No matching records
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
