'use client'

import { useRef, useState, type FormEvent } from 'react'
import { createSupabaseBrowserClient } from '../../lib/supabase/browser'
import { inr } from './useDashboardFinance'
import styles from './DashboardGlass.module.css'

export type Allocation = { recipient: string; percentage: number; allocated: number | null; used: number; available: number | null }
export type FinancialEntry = {
  id: string; reference: string; kind: 'company_expense' | 'profit_distribution' | 'customer_refund';
  counterparty: string; amount: number; transaction_date: string; transaction_reference: string; reversed: boolean
}

export default function ProfitDistributions({ allocations, entries, onSaved }: {
  allocations: Allocation[]; entries: FinancialEntry[]; onSaved: () => void
}) {
  const [recipient, setRecipient] = useState('Gideon')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<string | null>(null)
  const available = allocations.find(item => item.recipient === recipient)?.available ?? null
  const money = (amount: number | null) => amount === null ? 'Pending' : inr(amount)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || available === null || available <= 0) return
    const form = event.currentTarget
    const values = new FormData(form)
    request.current ??= crypto.randomUUID()
    setPending(true)
    setError('')
    try {
      const { error } = await createSupabaseBrowserClient().rpc('record_team_financial_transaction', {
        p_id: request.current,
        p_kind: recipient === 'Company Corpus' ? 'company_expense' : 'profit_distribution',
        p_body: {
          party: recipient,
          amount: values.get('amount'),
          date: values.get('date'),
          reference: values.get('reference'),
        },
      })
      if (error) {
        if (error.code === '23505') throw new Error('This transaction reference is already recorded or the retry details changed.')
        if (error.code === '22023') throw new Error('Check the transaction details and available balance.')
        throw new Error('Unable to confirm the transaction.')
      }
      request.current = null
      form.reset()
      onSaved()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Unable to confirm the transaction.')
    } finally {
      setPending(false)
    }
  }

  return <details>
    <summary>Distributions and company expenses</summary>
    <div className={styles.financeTableWrap} role="region" aria-label="Fund balances" tabIndex={0}>
      <table className={styles.financeTable}>
        <thead><tr><th>Fund</th><th>Allocated</th><th>Distributed or spent</th><th>Available</th></tr></thead>
        <tbody>{allocations.map(item => <tr key={item.recipient}>
          <th scope="row">{item.recipient} · {item.percentage}%{item.recipient === 'Company Corpus' ? ' · Geetha, MD' : ''}</th>
          <td>{money(item.allocated)}</td><td>{money(item.used)}</td><td>{money(item.available)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {allocations.some(item => item.allocated === null) &&
      <p>Distribution balances are pending review of incomplete or negative booking profit.</p>}
    <form className="mt-finance-entry" onSubmit={submit}>
      <h3>{recipient === 'Company Corpus' ? 'Record Company Expense' : 'Record Distribution'}</h3>
      <fieldset className="mt-finance-fields" disabled={pending}>
        <label>Recipient<select value={recipient} onChange={event => setRecipient(event.target.value)}>
          {allocations.map(item => <option key={item.recipient}>{item.recipient}</option>)}
        </select></label>
        <label>Amount (₹)<input name="amount" type="number" min="0.01" step="0.01"
          max={available === null ? undefined : Math.max(0, available)} required /></label>
        <label>Transaction date<input name="date" type="date" required /></label>
        <label>Transaction reference<input name="reference" maxLength={160} required /></label>
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <div className="mt-finance-actions">
        <button type="submit" disabled={pending || available === null || available <= 0}>{pending ? 'Saving…' : 'Save Transaction'}</button>
      </div>
    </form>
    <div className={styles.financeTableWrap} role="region" aria-label="Distribution history" tabIndex={0}>
      <table className={styles.financeTable}>
        <thead><tr><th>Reference</th><th>Date</th><th>Recipient</th><th>Type</th><th>Transaction ref.</th><th>Amount</th><th>Status</th></tr></thead>
        <tbody>{entries.filter(entry => entry.kind !== 'customer_refund').map(entry => <tr key={entry.id}>
          <th scope="row">{entry.reference}</th><td>{entry.transaction_date}</td><td>{entry.counterparty}</td>
          <td>{entry.kind === 'company_expense' ? 'Company expense' : 'Profit distribution'}</td>
          <td>{entry.transaction_reference}</td><td>{inr(entry.amount)}</td><td>{entry.reversed ? 'Reversed' : 'Recorded'}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </details>
}
