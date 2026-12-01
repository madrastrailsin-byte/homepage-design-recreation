'use client'

import { useEffect, useState } from 'react'
import type { createSupabaseBrowserClient } from '../../lib/supabase/browser'

type Booking = {
  query_id: string
  booking_date: string
  booked_by: string
  is_personal: boolean
  sales_before_tax: number | null
  customer_payable: number | null
  vendor_payable: number | null
  actual_profit: number | null
}

type Collection = {
  query_id: string
  amount: number
  payment_mode: string
  gst_collected: number | null
  tcs_collected: number | null
}

type Payment = {
  query_id: string
  amount: number
}

type Finance = {
  bookings: Booking[]
  collections: Collection[]
  payments: Payment[]
}

export const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(n)

export function useDashboardFinance(
  supabase: ReturnType<typeof createSupabaseBrowserClient>,
  enabled: boolean
) {
  const [finance, setFinance] = useState<Finance | null>(null)
  const [financeError, setFinanceError] = useState('')

  useEffect(() => {
    if (!enabled) return
    let active = true

    async function load() {
      try {
        const [b, c, p] = await Promise.all([
          supabase.from('team_booking_finance').select(
            'query_id,booking_date,booked_by,is_personal,sales_before_tax,customer_payable,vendor_payable,actual_profit'
          ),
          supabase.from('team_collections').select(
            'query_id,amount,payment_mode,gst_collected,tcs_collected'
          ),
          supabase.from('team_payments').select(
            'query_id,amount'
          )
        ])

        const error = b.error || c.error || p.error
        if (error) throw new Error(error.message)

        if (active) {
          setFinance({
            bookings: b.data as Booking[],
            collections: c.data as Collection[],
            payments: p.data as Payment[]
          })
          setFinanceError('')
        }
      } catch (error) {
        if (active) {
          setFinance(null)
          setFinanceError(
            error instanceof Error ? error.message : 'Unable to load finances'
          )
        }
      }
    }

    void load()
    return () => { active = false }
  }, [supabase, enabled])

  return { finance, financeError }
}
