'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createSupabaseBrowserClient } from '../../../../../lib/supabase/browser'
import PackageOptionsEditor from './[quoteId]/PackageOptionsEditor'
import QueryWorkspaceHeader from './QueryWorkspaceHeader'
import styles from './QueryWorkspace.module.css'

export type QuotationSummary = { id: string; vendor_name: string; selected: boolean }

export default function QuotesWorkspace() {
  const { id, quoteId } = useParams<{ id: string; quoteId?: string }>()
  const router = useRouter()
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const [quotes, setQuotes] = useState<QuotationSummary[]>([])
  const [context, setContext] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [vendor, setVendor] = useState('')
  const [travellers, setTravellers] = useState({
    adults: 0,
    children: 0,
    ages: '—',
  })
  const [defaultTitle, setDefaultTitle] = useState('Travel package')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const creating = useRef(false)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const [query, quotations] = await Promise.all([
          supabase.from('team_queries').select('customer_name,reference,destination,adults,children,child_ages').eq('id', id).single(),
          supabase.from('team_vendor_quotes').select('id,vendor_name,selected').eq('query_id', id).order('created_at', { ascending: true }),
        ])
        if (!active) return
        if (query.error || quotations.error) throw new Error(query.error?.message || quotations.error?.message)
        setContext(`${query.data.customer_name} · ${query.data.reference} · ${query.data.destination}`)
        setDefaultTitle(query.data.destination || 'Travel package')
        setQuotes(quotations.data ?? [])
        setTravellers({
          adults: query.data.adults ?? 0,
          children: query.data.children ?? 0,
          ages: query.data.child_ages?.join(', ') || '—',
        })
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : 'Unable to load package options.')
      } finally { if (active) setLoaded(true) }
    }
    void load()
    return () => { active = false }
  }, [id, supabase])

  async function createQuotation(vendorName: string): Promise<boolean> {
    if (!vendorName.trim() || creating.current) return false
    creating.current = true
    setBusy(true)
    setMessage('')
    try {
      const { data, error } = await supabase.from('team_vendor_quotes').insert({
        query_id: id, vendor_name: vendorName.trim(), title: defaultTitle,
        selected: quotes.length === 0,
        options: [{ id: crypto.randomUUID(), name: 'Package Option 1', hotels: [], costs: [] }],
      }).select('id,vendor_name,selected').single()
      if (error || !data) throw new Error(error?.message || 'Unable to save vendor.')
      setQuotes(previous => [...previous, data])
      if (quotes.length > 0 || quoteId) {
        router.replace(`/team/queries/${encodeURIComponent(id)}/quotes/${encodeURIComponent(data.id)}`)
      }
      return true
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save vendor.')
      return false
    } finally { creating.current = false; setBusy(false) }
  }

  async function preferQuotation(nextId: string): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    const previous = quotes.find(q => q.selected)
    try {
      const cleared = await supabase.from('team_vendor_quotes').update({ selected: false }).eq('query_id', id).eq('selected', true)
      if (cleared.error) throw cleared.error
      const selected = await supabase.from('team_vendor_quotes').update({ selected: true }).eq('query_id', id).eq('id', nextId).select('id').single()
      if (selected.error) {
        if (previous) await supabase.from('team_vendor_quotes').update({ selected: true }).eq('query_id', id).eq('id', previous.id)
        throw selected.error
      }
      setQuotes(current => current.map(q => ({ ...q, selected: q.id === nextId })))
      return true
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to change the preferred quotation.')
      return false
    } finally { setBusy(false) }
  }

  const current = quoteId ? quotes.find(q => q.id === quoteId) : quotes.find(q => q.selected) ?? quotes[0]
  if (loaded && current) return <PackageOptionsEditor key={current.id} queryId={id} quotationId={current.id}
    queryContext={context} quotations={quotes} onCreateQuotation={createQuotation} onPreferQuotation={preferQuotation}
    workspaceMessage={message} />

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await createQuotation(vendor)
  }

  return (
    <main className={`${styles.editor} ${styles.sheetEditor}`}>
      <div className="mx-auto max-w-6xl">
        <Link href="/team" className={styles.back}>← Dashboard</Link>
        <QueryWorkspaceHeader activeTab="quotation" title="Package Options" context={context || 'Customer query'} />
        {!loaded ? <p role="status">Loading package options…</p> : !context || quoteId ?
          <p role="alert">{message || 'Quotation not found.'}</p> : <><section className={styles.panel}>
            <form onSubmit={start} className={styles.vendorBar}>
              <label>Vendor name <span className={styles.hint}>(internal)</span>
                <input required value={vendor} onChange={event => setVendor(event.target.value)} placeholder="Enter supplier / DMC name" />
              </label>
              <button type="submit" disabled={busy || !vendor.trim()}>{busy ? 'Saving…' : 'Start Quotation →'}</button>
            </form>

          </section>

          <div className={styles.sheetScroll}>
            <table className={`${styles.sheetTable} ${styles.queryDetails}`}>
              <thead>
                <tr>
                  <th>Adults</th>
                  <th>Children</th>
                  <th>Child ages</th>
                  <th>Exchange rate → INR</th>
                  <th>Quotation import</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{travellers.adults}</td>
                  <td>{travellers.children}</td>
                  <td>{travellers.ages}</td>
                  <td>—</td>
                  <td>
                    <button disabled type="button"
                      className={styles.sheetButton}>
                      Import with AI
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className={styles.packageHeading}>
            <h2>Package Options (1)</h2>
            <button disabled type="button">
              + Add Package Option
            </button>
          </div>

          <section className={styles.sheetOption}>
            <div className={styles.packageName}>
              <label>Package name</label>
              <input disabled value="Package Option 1" />
            </div>

            <div className={styles.sheetSectionHeading}>
              <h3>Hotels &amp; Destinations</h3>
              <button disabled type="button">+ Hotel</button>
            </div>

            <div className={styles.sheetScroll}>
              <table className={`${styles.sheetTable} ${styles.hotelSheet}`}>
                <thead>
                  <tr>
                    <th>City / Country</th>
                    <th>Hotel name</th>
                    <th>Category</th>
                    <th>Nights</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td colSpan={4} className={styles.emptyCell}>
                      Enter vendor name to begin.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className={styles.sheetSectionHeading}>
              <h3>Supplier Costing</h3>
              <button disabled type="button">+ Cost row</button>
            </div>

            <div className={styles.sheetScroll}>
              <table className={`${styles.sheetTable} ${styles.costSheet}`}>
                <thead>
                  <tr>
                    {['Service', 'Details', 'Pax category',
                      'Currency', 'Unit cost', 'Qty',
                      'INR rate', 'Line total ₹'].map(label =>
                        <th key={label}>{label}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td colSpan={8} className={styles.emptyCell}>
                      Enter vendor name or import a quotation after starting.
                    </td>
                  </tr>
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={7}>Total supplier cost</th>
                    <td>₹0</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
          </>}
        {context && !quoteId && message && <p role="alert">{message}</p>}
      </div>
    </main>
  )
}
