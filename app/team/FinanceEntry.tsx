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
  const refund = section === 'Customer Refunds'
  const customerTransaction = collection || refund
  const compact = collection && bookings.length === 1
  const [bookingId, setBookingId] = useState(compact ? bookings[0].id : '')
  const [party, setParty] = useState(compact ? bookings[0].customer_name : '')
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

    const bank = !customerTransaction ? OFFICIAL_BANK_ACCOUNT : account === 'Other Account'
      ? value('otherAccount') : account

    if (!bank || ((refund || mode !== 'Cash') && !value('reference'))) {
      setError('Enter the account and transaction reference.')
      return
    }

    setBusy(true)
    setError('')

    try {
      const db = createSupabaseBrowserClient()

      transactionId.current ??= crypto.randomUUID()
      const { error: saveError } = await db.rpc(collection
        ? 'record_team_customer_collection'
        : 'record_team_financial_transaction', {

        p_id: transactionId.current,
        ...(!collection ? { p_kind: refund ? 'customer_refund' : 'vendor_payment' } : {}),
        p_body: {
          query_id: bookingId,
          date: value('date'),
          amount: value('amount'),
          mode,
          account: bank,
          party: party.trim(),
          reference: value('reference'),
          purpose: value('purpose'),
          invoice: value('invoice'),
        },
      })

      if (saveError) {
        if (saveError.code === '23505') throw new Error('This transaction is already recorded or the retry details have changed.')
        if (saveError.code === '22023') throw new Error('Check the booking and transaction details.')
        throw new Error('Unable to confirm the save.')
      }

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
      <h3>{refund ? 'Record Customer Refund' : collection ? 'Add Payment' : 'Record Vendor Payment'}</h3>

      <div className="mt-finance-fields">
        <label hidden={compact}>Booking ID
          <select required value={bookingId}
            onChange={e => {
              setBookingId(e.target.value)
              setParty(customerTransaction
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

        <label hidden={compact}>{refund ? 'Refund Recipient' : collection ? 'Received From' : 'Vendor Name'}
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

        {!refund && <label>Payment Mode
          <select value={mode} onChange={e => {
            setMode(e.target.value)
            setAccount(e.target.value === 'Cash'
              ? 'Cash in Hand' : 'MadrasTrails — IndusInd Bank')
          }}>
            <option>Bank Transfer</option>
            <option>UPI</option>
            <option>Cash</option>
          </select>
        </label>}

        {refund ? null : collection ? <label hidden={compact}>Received Into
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
          <input name="reference" required={refund || mode !== 'Cash'} />
        </label>

        <label hidden={compact}>Purpose
          <input name="purpose" />
        </label>

        {!customerTransaction && (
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
          {busy ? 'Saving…' : compact ? 'Save Payment' : 'Save Transaction'}
        </button>
      </div>
    </form>
  )
}
