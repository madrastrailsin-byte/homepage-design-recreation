'use client'

import { useEffect, useState } from 'react'
import { financeReadError } from './financeReadError'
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
  performance: {
    month: string | null; booked_by: string | null; team: boolean; bookings: number;
    actual_profit: number | null; sales: number | null; margin: number | null
  }[]
  collectionModes: Record<string, number>
  allocations: { recipient: string; percentage: number; allocated: number | null; used: number; available: number | null }[]
  summary: {
    customerPayable: number | null; vendorPayable: number | null
    customerOutstanding: number | null; vendorOutstanding: number | null
    received: number; paid: number
  }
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
        const { data, error } = await supabase.rpc('get_team_finance_workspace')
        if (error || !data) throw new Error(financeReadError(error))
        if (active) {
          setFinance(data as Finance)
          setFinanceError('')
        }
      } catch (error) {
        if (active) {
          setFinance(null)
          setFinanceError(
            error instanceof Error ? error.message : financeReadError()
          )
        }
      }
    }

    void load()
    return () => { active = false }
  }, [supabase, enabled])

  return { finance, financeError }
}
