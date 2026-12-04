'use client'

import { useEffect, useState } from 'react'
import { createSupabaseBrowserClient } from '../../lib/supabase/browser'
import { inr } from './useDashboardFinance'
import FinanceEntry from './FinanceEntry'
import ProfitDistributions, { type Allocation, type FinancialEntry } from './ProfitDistributions'
import styles from './DashboardGlass.module.css'

type Row = Record<string, any>

export default function FinanceWorkspace({ section }: { section: string }) {
  const [data, setData] = useState<{
    bookings: Row[]
    collections: Row[]
    payments: Row[]
    queries: Row[]
    allocations: Allocation[]
    entries: FinancialEntry[]
  } | null>(null)

  const [search, setSearch] = useState('')
  const [month, setMonth] = useState('')
  const [error, setError] = useState('')
  const [entrySection, setEntrySection] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [savedMessage, setSavedMessage] = useState('')

  useEffect(() => {
    const db = createSupabaseBrowserClient()
    let active = true

    async function load() {
      const result = await db.rpc('get_team_finance_workspace')
      if (!active) return
      if (result.error || !result.data) {
        setError('Unable to load financial records.')
        return
      }
      setData(result.data)

    }

    void load().catch(() => {
      if (active) setError('Unable to load financial records.')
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
      const received = Number(b.received)

      const balance = b.customer_balance == null ? null : Number(b.customer_balance)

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
      'Date','Payment Reference','Booking ID','Vendor','Purpose',
      'Amount','Mode','Paid From','Transaction Ref.'
    ]

    rows = payments.filter(p => period(p.payment_date)).map(p => [
      date(p.payment_date),p.payment_reference ?? '—',ref(p.query_id),p.vendor_name,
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
      return [
        ref(b.query_id),client(b.query_id),money(profit),
        money(b.corpus_allocation),money(b.individual_allocation),money(b.individual_allocation),money(b.individual_allocation)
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
            setEntrySection(section)
          }}>
            + {section === 'Collections' ? 'Add Collection' : 'Add Payment'}
          </button>
        )}
        {section === 'Collections' && (
          <button type="button" onClick={() => setEntrySection('Customer Refunds')}>+ Record Refund</button>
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

      {section === 'Profit Sharing' && (
        <ProfitDistributions allocations={data.allocations} entries={data.entries} onSaved={() => {
          setSavedMessage('Transaction recorded.')
          setReload(value => value + 1)
        }} />
      )}

      {savedMessage && <p role="status" className="mt-finance-message">{savedMessage}</p>}

      {entrySection && (
        <FinanceEntry
          key={entrySection}
          section={entrySection}
          bookings={data.queries.filter(q =>
            ids.has(q.id) && !q.is_test && (q.status === 'Confirmed' || (entrySection === 'Customer Refunds' && q.status === 'Cancelled'))
          ).map(q => ({
            id: q.id,
            reference: q.reference,
            customer_name: q.customer_name
          }))}
          onClose={() => setEntrySection(null)}
          onSaved={() => {
            setEntrySection(null)
            setSearch('')
            setMonth('')
            setSavedMessage('Transaction saved to Supabase.')
            setReload(n => n + 1)
          }}
        />
      )}

      <div className={styles.financeTableWrap} role="region" aria-label={`${section} records`} tabIndex={0}>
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
      {section === 'Collections' && data.entries.some(entry => entry.kind === 'customer_refund') && (
        <details>
          <summary>Customer refund history</summary>
          <div className={styles.financeTableWrap} role="region" aria-label="Customer refunds" tabIndex={0}>
            <table className={styles.financeTable}>
              <thead><tr><th>Reference</th><th>Date</th><th>Recipient</th><th>Transaction ref.</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>{data.entries.filter(entry => entry.kind === 'customer_refund').map(entry => <tr key={entry.id}>
                <th scope="row">{entry.reference}</th><td>{date(entry.transaction_date)}</td><td>{entry.counterparty}</td>
                <td>{entry.transaction_reference}</td><td>{inr(entry.amount)}</td><td>{entry.reversed ? 'Reversed' : 'Recorded'}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  )
}
