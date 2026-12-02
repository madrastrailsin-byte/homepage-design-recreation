'use client'

import { useState, useRef, type FormEvent } from 'react'
import { createSupabaseBrowserClient } from '../../lib/supabase/browser'

const OFFICIAL_BANK_ACCOUNT = 'MadrasTrails Official Bank Account'

type Booking = {
  id: string
  reference: string
  customer_name: string
}

export default function FinanceEntry({
  section, bookings, onSaved, onClose
}: {
  section: string
  bookings: Booking[]
  onSaved: () => void
  onClose: () => void
}) {
  const collection = section === 'Collections'
  const [bookingId, setBookingId] = useState('')
  const [party, setParty] = useState('')
  const [mode, setMode] = useState('Bank Transfer')
  const [account, setAccount] = useState('MadrasTrails — IndusInd Bank')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const transactionId = useRef<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return

    const form = new FormData(event.currentTarget)
    const value = (key: string) => String(form.get(key) ?? '').trim()
    const amount = Number(value('amount'))

    if (!bookings.some(b => b.id === bookingId) ||
        !party.trim() || !Number.isFinite(amount) || amount <= 0) {
      setError('Enter valid booking and payment details.')
      return
    }

    const bank = !collection ? OFFICIAL_BANK_ACCOUNT : account === 'Other Account'
      ? value('otherAccount') : account

    if (!bank || (mode !== 'Cash' && !value('reference'))) {
      setError('Enter the account and transaction reference.')
      return
    }

    setBusy(true)
    setError('')

    try {
      const db = createSupabaseBrowserClient()

      const { data: query, error: queryError } = await db
        .from('team_queries')
        .select('status,is_test')
        .eq('id', bookingId)
        .single()

      if (queryError || !query ||
          query.is_test || query.status !== 'Confirmed') {
        throw new Error('Only confirmed, non-test bookings are eligible.')
      }

      transactionId.current ??= crypto.randomUUID()

      const common = {
        id: transactionId.current,
        query_id: bookingId,
        payment_date: value('date'),
        amount,
        payment_mode: mode,
        transaction_reference: value('reference') || null,
        purpose: value('purpose') || null
      }

      const { error: saveError } = collection
        ? await db.from('team_collections').insert({
          ...common,
          payer_name: party.trim(),
          received_into: bank
        })
        : await db.from('team_payments').insert({
          ...common,
          vendor_name: party.trim(),
          paid_from: OFFICIAL_BANK_ACCOUNT,
          invoice_reference: value('invoice') || null
        })

      if (saveError) throw new Error(saveError.message)

      onSaved()
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : 'Unable to save.') +
        ' Check the ledger before retrying.'
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="mt-finance-entry" onSubmit={submit}>
      <h3>{collection ? 'Record Collection' : 'Record Vendor Payment'}</h3>

      <div className="mt-finance-fields">
        <label>Booking ID
          <select required value={bookingId}
            onChange={e => {
              setBookingId(e.target.value)
              setParty(collection
                ? bookings.find(b => b.id === e.target.value)?.customer_name ?? ''
                : '')
            }}>
            <option value="">Select booking</option>
            {bookings.map(b => (
              <option key={b.id} value={b.id}>
                {b.reference} — {b.customer_name}
              </option>
            ))}
          </select>
        </label>

        <label>{collection ? 'Received From' : 'Vendor Name'}
          <input required value={party}
            onChange={e => setParty(e.target.value)} />
        </label>

        <label>Payment Date
          <input required type="date" name="date" />
        </label>

        <label>Amount (₹)
          <input required type="number" name="amount"
            min="0.01" step="0.01" />
        </label>

        <label>Payment Mode
          <select value={mode} onChange={e => {
            setMode(e.target.value)
            setAccount(e.target.value === 'Cash'
              ? 'Cash in Hand' : 'MadrasTrails — IndusInd Bank')
          }}>
            <option>Bank Transfer</option>
            <option>UPI</option>
            <option>Cash</option>
          </select>
        </label>

        {collection ? <label>Received Into
          <select value={account}
            onChange={e => setAccount(e.target.value)}>
            {mode === 'Cash' ? (
              <option>Cash in Hand</option>
            ) : (
              <>
                <option>MadrasTrails — IndusInd Bank</option>
                <option>Other Account</option>
              </>
            )}
          </select>
        </label> : <label>Paid From
          <input readOnly value={OFFICIAL_BANK_ACCOUNT} />
        </label>}

        {collection && account === 'Other Account' && (
          <label>Account Details
            <input required name="otherAccount" />
          </label>
        )}

        <label>Transaction Reference
          <input name="reference" required={mode !== 'Cash'} />
        </label>

        <label>Purpose
          <input name="purpose" />
        </label>

        {!collection && (
          <label>Vendor Invoice Reference
            <input name="invoice" />
          </label>
        )}
      </div>

      {error && <p role="alert">{error}</p>}

      <div className="mt-finance-actions">
        <button type="button" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save Transaction'}
        </button>
      </div>
    </form>
  )
}
