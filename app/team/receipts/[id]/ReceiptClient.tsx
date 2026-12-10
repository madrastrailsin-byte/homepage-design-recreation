'use client'

import ReturnToDashboard from '@/app/team/ReturnToDashboard'
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { createSupabaseBrowserClient } from '../../../../lib/supabase/browser'
import styles from './receipt.module.css'

type Receipt = {
  receipt_number: string
  issued_at: string
  booking_reference: string
  customer_name: string
  destination: string
  payer_name: string
  payment_date: string
  amount: number
  payment_mode: string
  received_into: string | null
  transaction_reference: string | null
  purpose: string | null
}

const small = [
  'Zero','One','Two','Three','Four','Five','Six',
  'Seven','Eight','Nine','Ten','Eleven','Twelve',
  'Thirteen','Fourteen','Fifteen','Sixteen',
  'Seventeen','Eighteen','Nineteen'
]

const tens = [
  '','','Twenty','Thirty','Forty','Fifty',
  'Sixty','Seventy','Eighty','Ninety'
]

function words(n: number): string {
  if (n < 20) return small[n]
  if (n < 100) return tens[Math.floor(n / 10)] +
    (n % 10 ? ' ' + words(n % 10) : '')

  const scales: [number,string][] = [
    [10000000,'Crore'], [100000,'Lakh'],
    [1000,'Thousand'], [100,'Hundred']
  ]

  for (const [value,label] of scales) {
    if (n >= value) return words(Math.floor(n / value)) +
      ' ' + label + (n % value ? ' ' + words(n % value) : '')
  }

  return ''
}

function amountWords(amount: number) {
  const paise = Math.round(Number(amount) * 100)
  return 'Rupees ' + words(Math.floor(paise / 100)) +
    (paise % 100 ? ' and ' + words(paise % 100) + ' Paise' : '') +
    ' Only'
}

function dateLabel(value: string) {
  return new Date(
    value.length === 10 ? value + 'T00:00:00+05:30' : value
  ).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'long', year: 'numeric',
    timeZone: 'Asia/Kolkata'
  })
}

export default function ReceiptClient() {
  const { id } = useParams<{ id: string }>()
  const [receipt,setReceipt] = useState<Receipt | null>(null)
  const [error,setError] = useState('')

  useEffect(() => {
    let active = true

    async function load() {
      const db = createSupabaseBrowserClient()
      const { data,error } = await db.rpc(
        'issue_team_receipt', { collection_id: id }
      )

      if (!active) return

      if (error || !data) {
        setError('Receipt unavailable.')
        return
      }

      setReceipt(data as Receipt)
    }

    void load().catch(e => {
      if (active) setError(String(e))
    })

    return () => { active = false }
  }, [id])

  useEffect(() => {
    if (receipt) document.title =
      `MadrasTrails_${receipt.receipt_number}_Payment_Receipt`
  }, [receipt])

  if (error) return <main className={styles.page}>{error}</main>
  if (!receipt) return <main className={styles.page}>Preparing receipt…</main>

  const amount = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR',
    minimumFractionDigits: 2, maximumFractionDigits: 2
  }).format(Number(receipt.amount))

  const details = [
    ['Client Name',receipt.customer_name],
    ['Booking Reference',receipt.booking_reference],
    ['Received From',receipt.payer_name],
    ['Payment Date',dateLabel(receipt.payment_date)],
    ['Destination',receipt.destination],
    ['Payment Purpose',receipt.purpose || 'Not recorded']
  ]

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <ReturnToDashboard />
        <button onClick={() => {
          document.title = `MadrasTrails_${receipt.receipt_number}_Payment_Receipt`
          window.print()
        }}>Save as PDF</button>
      </div>

      <article className={styles.sheet}>
        <header className={styles.header}>
          <img src="/images/madrastrails-itinerary-logo.png"
            alt="MadrasTrails" />
          <div>
            <small>RECEIPT NO.</small>
            <strong>{receipt.receipt_number}</strong>
          </div>
        </header>

        <div className={styles.heading}>
          <small>PAYMENT ACKNOWLEDGEMENT</small>
          <h1>Payment Receipt</h1>
          <p>Issued on {dateLabel(receipt.issued_at)}</p>
        </div>

        <div className={styles.amount}>
          <small>AMOUNT RECEIVED</small>
          <strong>{amount}</strong>
          <p>{amountWords(Number(receipt.amount))}</p>
          <span>✓ Payment received</span>
        </div>

        <div className={styles.details}>
          {details.map(([label,value]) => (
            <div key={label}>
              <small>{label}</small>
              <p>{value}</p>
            </div>
          ))}
        </div>

        <section className={styles.transaction}>
          <h2>Transaction Details</h2>
          {[
            ['Payment mode',receipt.payment_mode],
            ['Received into',receipt.received_into || 'Unverified'],
            ['Transaction reference',receipt.transaction_reference || '—']
          ].map(([label,value]) => (
            <div key={label}>
              <span>{label}</span><strong>{value}</strong>
            </div>
          ))}
        </section>

        <div className={styles.thanks}>
          <h2>Thank you!</h2>
          <p>For choosing MadrasTrails.</p>
        </div>

        <div className={styles.disclaimer}>
          This is a computer-generated payment receipt and does
          not require a physical signature.
          <br />
          This acknowledgement is not a tax invoice.
        </div>

        <footer className={styles.footer}>
          <a href="https://www.madrastrails.in">www.madrastrails.in</a>
          <span> · </span>
          <a href="mailto:info@madrastrails.in">info@madrastrails.in</a>

          <div className={styles.socials}>
            <a href="https://www.instagram.com/madrastrails/">Instagram</a>
            <a href="https://www.facebook.com/MadrasTrails/">Facebook</a>
            <a href="https://www.linkedin.com/company/133444316">LinkedIn</a>
            <a href="https://www.youtube.com/@madrastrails">YouTube</a>
          </div>

          <small>BEYOND BOUNDARIES</small>
        </footer>
      </article>
    </main>
  )
}
