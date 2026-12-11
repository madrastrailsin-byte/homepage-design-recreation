'use client'

import { useEffect, useState } from 'react'
import type { createSupabaseBrowserClient } from '@/lib/supabase/browser'
import type { AgreedBooking } from './agreedFinance'

export function useAgreedFinance(db: ReturnType<typeof createSupabaseBrowserClient>, enabled: boolean, revision = 0) {
  const [agreedBookings, setAgreedBookings] = useState<AgreedBooking[] | null>(null)
  const [agreedError, setAgreedError] = useState(false)

  useEffect(() => {
    if (!enabled) return
    let active = true
    async function load() {
      const { data, error } = await db.rpc('get_team_agreed_financial_summary')
      if (!active) return
      setAgreedBookings(error ? null : data as AgreedBooking[])
      setAgreedError(Boolean(error))
    }
    void load().catch(() => { if (active) setAgreedError(true) })
    return () => { active = false }
  }, [db, enabled, revision])

  return { agreedBookings, agreedError }
}
