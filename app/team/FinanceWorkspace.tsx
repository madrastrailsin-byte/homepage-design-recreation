'use client'

import { useEffect, useState } from 'react'
import { createSupabaseBrowserClient } from '../../lib/supabase/browser'
import { financeReadError } from './financeReadError'
import { inr } from './useDashboardFinance'
import FinanceEntry from './FinanceEntry'
import AgreedFinanceSummary from './AgreedFinanceSummary'
import type { AgreedBooking } from './agreedFinance'
import ProfitDistributions, { type Allocation, type FinancialEntry } from './ProfitDistributions'
import styles from './DashboardGlass.module.css'

type Row = Record<string, any>


function PeriodDropdown({ label, value, options, onChange }: {
  label: string
  value: string
  options: { label: string; value: string }[]
  onChange: (value: string) => void
}) {
  return <details className={styles.periodDropdown}
    onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget))
        e.currentTarget.open = false
    }}
    onKeyDown={e => {
      if (e.key === 'Escape') e.currentTarget.open = false
    }}>
    <summary aria-label={label}>
      {options.find(o => o.value === value)?.label ?? label}
    </summary>
    <div className={styles.periodMenu}>
      {options.map(option =>
        <button key={option.value} type="button"
          aria-pressed={value === option.value}
          onClick={e => {
            onChange(option.value)
            const menu = e.currentTarget.closest('details')
            if (menu) menu.open = false
          }}>
          {option.label}
        </button>
      )}
    </div>
  </details>
}

export default function FinanceWorkspace({ section, agreedBookings }: { section: string; agreedBookings: AgreedBooking[] | null }) {
  const [data, setData] = useState<{
    bookings: Row[]
    collections: Row[]
    payments: Row[]
    queries: Row[]
    allocations: Allocation[]
    entries: FinancialEntry[]
  } | null>(null)

  const [registerOnly, setRegisterOnly] = useState(false)
  const [auditDocs, setAuditDocs] = useState<Row[]>([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [fromMonth, setFromMonth] = useState('')
  const [fromYear, setFromYear] = useState('')
  const [toMonth, setToMonth] = useState('')
  const [toYear, setToYear] = useState('')
  const from = fromYear && fromMonth ? `${fromYear}-${fromMonth}` : ''
  const to = toYear && toMonth ? `${toYear}-${toMonth}` : ''
  const monthNames = Array.from({ length: 12 }, (_, i) =>
    new Date(2000, i, 1).toLocaleString('en-IN', { month: 'long' }))
  const years = Array.from({ length: 21 }, (_, i) => String(2026 + i))
  const clearPeriod = () => {
    setFromMonth('')
    setFromYear('')
    setToMonth('')
    setToYear('')
  }
  const [error, setError] = useState('')
  const [entrySection, setEntrySection] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [savedMessage, setSavedMessage] = useState('')

  useEffect(() => {
    const db = createSupabaseBrowserClient()
    let active = true

    async function load() {
      setError('')
      if (section === 'Collections' || section === 'Payments') {
        const audit = await db.from('team_audit_documents')
          .select('id, document_reference, booking_reference, snapshot')
        if (!active) return
        if (!audit.error) setAuditDocs(audit.data ?? [])
      }
      const result = await db.rpc('get_team_finance_workspace')
      if (!active) return
      if ((section === 'Collections' || section === 'Payments') && result.error?.code === 'PGRST202') {
        const isCollection = section === 'Collections'
        const table = isCollection ? 'team_collections' : 'team_payments'
        const queryColumns = 'id,reference,customer_name,status,is_test'
        const relationship = isCollection
          ? 'query:team_queries!inner(' + queryColumns + ')'
          : 'booking:team_booking_finance!inner(query:team_queries!inner(' + queryColumns + '))'
        const testFlag = isCollection ? 'query.is_test' : 'booking.query.is_test'
        const records: Row[] = []
        // Read the existing register under the signed-in administrator's RLS policy.
        const batchSize = 500
        for (let offset = 0; active; offset += batchSize) {
          const response = await db.from(table)
            .select('*, ' + relationship)
            .eq(testFlag, false)
            .order('id')
            .range(offset, offset + batchSize - 1)
          if (!active) return
          if (response.error || !response.data) {
            setError(financeReadError(response.error))
            return
          }
          records.push(...response.data)
          if (response.data.length < batchSize) break
        }
        const queries = new Map()
        for (const record of records) {
          const query = isCollection ? record.query : record.booking?.query
          if (query) queries.set(query.id, query)
        }
        const visibleRecords = records.filter(record => queries.has(record.query_id))
        setRegisterOnly(true)
        setData({
          collections: isCollection ? visibleRecords : [],
          bookings: [],
          payments: isCollection ? [] : visibleRecords,
          queries: Array.from(queries.values()),
          allocations: [],
          entries: [],
        })
        return
      }
      if (result.error || !result.data) {
        setError(financeReadError(result.error))
        return
      }
      setRegisterOnly(false)
      setData(result.data)

    }

    void load().catch(() => {
      if (active) setError(financeReadError())
    })

    return () => { active = false }
  }, [reload, section])

  useEffect(() => {
    setPage(1)
  }, [search, fromMonth, fromYear, toMonth, toYear, section])

  const agreedSummary = agreedBookings?.length
    ? <AgreedFinanceSummary section={section} bookings={agreedBookings} /> : null

  if (error) return <>{agreedSummary}
    {(!agreedSummary || section === 'Collections' || section === 'Payments') && <p role="alert">{error}</p>}
  </>
  if (!data) return <>{agreedSummary}<p>Loading financial records…</p></>

  const queryMap = new Map(data.queries.map(q => [q.id,q]))
  const bookings = data.bookings.filter(b => queryMap.has(b.query_id))
  const ids = new Set(bookings.map(b => b.query_id))
  const collections = section === 'Collections' ? data.collections : data.collections.filter(c => ids.has(c.query_id))
  const payments = data.payments.filter(p => registerOnly ? queryMap.has(p.query_id) : ids.has(p.query_id))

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

  const period = (v: string) =>
    (!from || v.slice(0, 7) >= from) &&
    (!to || v.slice(0, 7) <= to)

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
      date(c.payment_date),queryMap.get(c.query_id)?.reference ?? c.receipt_snapshot?.booking_reference ?? '—',c.payer_name,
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

      if ((from || to) && !c.length && !p.length) return []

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

  const paymentRows = section === 'Payments'
    ? payments.filter(p => period(p.payment_date))
    : []

  const documentRows = rows.map((row, index) => ({
    row,
    date: receiptRows[index]?.payment_date ?? paymentRows[index]?.payment_date ?? '',
    href: receiptRows[index]
      ? `/team/receipts/${encodeURIComponent(receiptRows[index].id)}`
      : '',
    action: receiptRows[index]?.receipt_number ? 'View Receipt' : 'Generate Receipt'
  }))

  if (section === 'Collections') headers.push('Receipt')
  if (section === 'Payments') headers.push('Voucher')

  for (const doc of auditDocs) {
    const d = doc.snapshot
    if (!d || !period(d.payment_date)) continue

    const href = `/team/audit-documents/${encodeURIComponent(doc.id)}`

    if (section === 'Collections' && doc.document_reference.startsWith('MT-RCPT-')) {
      if (receiptRows.some(c => c.transaction_reference === d.transaction_reference)) continue
      documentRows.push({
        row: [
          date(d.payment_date), doc.booking_reference, d.payer_name,
          money(d.amount), d.payment_mode,
          d.received_into ?? 'Unverified', d.transaction_reference ?? '—'
        ],
        date: d.payment_date, href, action: 'View Receipt'
      })
    }

    if (section === 'Payments' && doc.document_reference.startsWith('MT-VP-')) {
      const existing = paymentRows.findIndex(p =>
        p.transaction_reference === d.transaction_reference &&
        Number(p.amount) === Number(d.amount)
      )
      if (existing >= 0) {
        documentRows[existing].href = href
        documentRows[existing].action = 'View Voucher'
        documentRows[existing].row[1] = doc.document_reference
        continue
      }

      documentRows.push({
        row: [
          date(d.payment_date), doc.document_reference,
          doc.booking_reference, d.customer_name,
          d.purpose ?? '—', money(d.amount),
          d.payment_mode, d.received_into ?? 'Unverified',
          d.transaction_reference ?? '—'
        ],
        date: d.payment_date, href, action: 'View Voucher'
      })
    }
  }

  const visible = documentRows
    .sort((a,b) => b.date.localeCompare(a.date))
    .filter(({ row }) =>
      row.join(' ').toLowerCase().includes(search.toLowerCase())
    )

  const pageCount = Math.max(1, Math.ceil(visible.length / 12))
  const currentPage = Math.min(page, pageCount)
  const pageRows = visible.slice((currentPage - 1) * 12, currentPage * 12)

  return (
    <div>
    {agreedSummary}
    <section className={styles.financeWorkspace}>
      {registerOnly && <p role="status">Showing saved transactions in read-only mode. Reconciliation and new entries require the finance workspace.</p>}
      <div className={styles.financeToolbar}>
        <span>{visible.length} records</span>
        {['Collections', 'Payments'].includes(section) && data.bookings.length > 0 && (
          <button type="button" onClick={() => {
            setSavedMessage('')
            setEntrySection(section)
          }}>
            + {section === 'Collections' ? 'Add Collection' : 'Add Payment'}
          </button>
        )}
        {section === 'Collections' && data.bookings.length > 0 && (
          <button type="button" onClick={() => setEntrySection('Customer Refunds')}>+ Record Refund</button>
        )}
        <input placeholder="Search records"
          aria-label="Search records"
          value={search}
          onChange={e => setSearch(e.target.value)} />

          <label>From</label>
          <PeriodDropdown
            label="Month"
            value={fromMonth}
            onChange={setFromMonth}
            options={monthNames.map((m,i) => ({label:m, value:String(i+1).padStart(2,'0')}))} />
          <PeriodDropdown
            label="Year"
            value={fromYear}
            onChange={setFromYear}
            options={years.map(y => ({label:y, value:y}))} />
          <label>To</label>
          <PeriodDropdown
            label="Month"
            value={toMonth}
            onChange={setToMonth}
            options={monthNames.map((m,i) => ({label:m, value:String(i+1).padStart(2,'0')}))} />
          <PeriodDropdown
            label="Year"
            value={toYear}
            onChange={setToYear}
            options={years.map(y => ({label:y, value:y}))} />
          {(fromMonth || fromYear || toMonth || toYear) &&
            <button type="button" onClick={clearPeriod}>Clear</button>}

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
            clearPeriod()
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
            {pageRows.map(({ row, href, action },i) => (
              <tr key={i}>
                {row.map((v,j) => (
                  <td key={j} data-numeric={/\d/.test(v)}>{v}</td>
                ))}
                {['Collections', 'Payments'].includes(section) && (
                  <td>
                    {href ? <a className="mt-receipt-link"
                      href={href}
                      target="_blank" rel="noopener noreferrer">
                      {action}
                    </a> : '—'}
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
      {pageCount >= 1 && <nav className={styles.financePagination}
        aria-label="Transaction pages">
        <button disabled={currentPage === 1}
          onClick={() => setPage(currentPage - 1)}>‹ Prev</button>
        {Array.from({length: pageCount}, (_, i) => i + 1).map(n =>
          <button key={n} aria-current={n === currentPage ? 'page' : undefined}
            onClick={() => setPage(n)}>{n}</button>
        )}
        <button disabled={currentPage === pageCount}
          onClick={() => setPage(currentPage + 1)}>Next ›</button>
      </nav>}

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
    </div>
  )
}
