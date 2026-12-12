'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isInFollowUp } from './bookingWorkflow'
import { createSupabaseBrowserClient } from '../supabase/browser'

type QuoteShape = {
  id: string
  queryId: string
  vendorName: string
  title: string
  options?: unknown
  travellers?: unknown
  referenceRates?: Record<string, string>
  updatedAt?: string
}

export function useTeamQuote<T extends QuoteShape>(queryId: string, quoteId: string, reviewQuote?: T, requireFollowUp = false) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const [quote, setQuote] = useState<T | null>(null)
  const [loaded, setLoaded] = useState(false)
  const reviewKey = reviewQuote ? `crm-pricing-review-v3:${queryId}:${quoteId}` : null
  const [message, setMessage] = useState('')
  const latest = useRef<T | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const version = useRef(0)
  const dirty = useRef(false)
  const serverRevision = useRef<string | null>(null)

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const snapshot = latest.current
    if (!snapshot) return false
    if (reviewKey) {
      try {
        sessionStorage.setItem(reviewKey, JSON.stringify(snapshot))
        dirty.current = false
        setMessage('Local sample saved.')
        return true
      } catch {
        setMessage('Local sample could not be saved in this browser.')
        return false
      }
    }
    const currentVersion = version.current
    const operation = queue.current.then(async () => {
      if (!serverRevision.current) throw new Error('Reload the quotation before saving.')
      if (!snapshot.vendorName.trim()) throw new Error('Enter the vendor name before saving.')
      if (requireFollowUp) {
        const { data: booking, error } = await supabase.from('team_queries')
          .select('id,status').eq('id', queryId).maybeSingle()
        if (error || !booking || !isInFollowUp(booking)) {
          throw new Error('Reload the booking before applying changes to New Quote pricing.')
        }
      }
      const { data, error } = await supabase.from('team_vendor_quotes')
        .update({
          vendor_name: snapshot.vendorName.trim(),
          options: snapshot.options ?? [],
          fx_overrides: snapshot.referenceRates ?? {},
          travellers: snapshot.travellers ?? null,
        })
        .eq('id', quoteId)
        .eq('query_id', queryId)
        .eq('updated_at', serverRevision.current)
        .select('id,updated_at')
        .maybeSingle()
      if (error || !data) throw new Error('This quotation changed elsewhere. Reload before saving again.')
      serverRevision.current = data.updated_at
    })
    queue.current = operation.catch(() => {})
    try {
      await operation
      if (currentVersion === version.current) {
        dirty.current = false
        setMessage('Changes saved to Supabase.')
      } else {
        return flush()
      }
      return true
    } catch (error) {
      setMessage(error instanceof Error ? `Save failed: ${error.message}` : 'Save failed.')
      return false
    }
  }, [queryId, quoteId, supabase, reviewKey, requireFollowUp])

  const saveQuote = useCallback((next: T) => {
    latest.current = next
    version.current += 1
    dirty.current = true
    setQuote(next)
    setMessage('Saving changes…')
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush() }, 450)
  }, [flush])

  useEffect(() => {
    let active = true
    async function load() {
      if (reviewQuote && reviewKey) {
        let initial = reviewQuote
        try {
          const saved = sessionStorage.getItem(reviewKey)
          if (saved) initial = JSON.parse(saved) as T
        } catch { /* Use the original sample. */ }
        latest.current = initial
        setQuote(initial)
        setLoaded(true)
        return
      }
      const { data, error } = await supabase.from('team_vendor_quotes')
        .select('id, query_id, vendor_name, title, options, travellers, updated_at, fx_overrides')
        .eq('id', quoteId)
        .eq('query_id', queryId)
        .maybeSingle()
      if (!active) return
      if (error || !data) {
        setMessage(error?.message || 'Quotation not found or access denied.')
        setLoaded(true)
        return
      }
      let travellers = data.travellers
      if (!travellers) {
        const { data: query } = await supabase.from('team_queries')
          .select('adults, children, infants, seniors, child_ages')
          .eq('id', queryId)
          .maybeSingle()
        if (!active) return
        const infants = query?.infants ?? 0
        const ages = Array.isArray(query?.child_ages) ? query.child_ages : []
        travellers = {
          adults: (query?.adults ?? 0) + (query?.seniors ?? 0),
          children: (query?.children ?? 0) + infants,
          childAges: [...ages, ...Array(infants).fill(0)],
        }
      }
      const mapped = {
        id: data.id,
        queryId: data.query_id,
        vendorName: data.vendor_name,
        title: data.title,
        options: Array.isArray(data.options) ? data.options : [],
        travellers,
        referenceRates: data.fx_overrides ?? {},
        updatedAt: data.updated_at,
      } as T
      serverRevision.current = data.updated_at
      latest.current = mapped
      setQuote(mapped)
      setLoaded(true)
    }
    void load()
    return () => {
      active = false
      if (timer.current) void flush()
    }
  }, [queryId, quoteId, supabase, flush, reviewQuote, reviewKey])

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!dirty.current) return
      event.preventDefault()
      event.returnValue = ''
    }

    const saveWhenHidden = () => {
      if (document.visibilityState === 'hidden' && dirty.current) {
        void flush()
      }
    }

    window.addEventListener('beforeunload', warn)
    document.addEventListener('visibilitychange', saveWhenHidden)

    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('visibilitychange', saveWhenHidden)
    }
  }, [flush])

  const appendAiOptions = useCallback(async (
    newOptions: unknown[],
    reviewItems: string[]
  ): Promise<boolean> => {
    if (!latest.current || !newOptions.length) return false
    if (!(await flush())) return false

    setMessage('Saving AI options and review flags…')

    try {
      const { data: live, error: readError } = await supabase
        .from('team_vendor_quotes')
        .select('options,itinerary,updated_at')
        .eq('id', quoteId)
        .eq('query_id', queryId)
        .maybeSingle()

      if (readError || !live) {
        throw new Error(readError?.message || 'Quotation unavailable.')
      }

      const existing = live.itinerary &&
        typeof live.itinerary === 'object' &&
        !Array.isArray(live.itinerary)
          ? live.itinerary as Record<string, unknown>
          : {}

      const previousIssues = Array.isArray(existing.importNeedsReview)
        ? existing.importNeedsReview.filter(
            (value): value is string => typeof value === 'string'
          )
        : []

      const combinedOptions = [
        ...(Array.isArray(live.options) ? live.options : []),
        ...newOptions,
      ]

      const nextItinerary = {
        ...existing,
        importNeedsReview: [
          ...new Set([
            ...previousIssues,
            ...reviewItems.map(value => value.trim()).filter(Boolean),
          ]),
        ],
      }

      const { data: saved, error: saveError } = await supabase
        .from('team_vendor_quotes')
        .update({
          options: combinedOptions,
          itinerary: nextItinerary,
        })
        .eq('id', quoteId)
        .eq('query_id', queryId)
        .eq('updated_at', live.updated_at)
        .select('id,updated_at')
        .maybeSingle()

      if (saveError || !saved) {
        throw new Error('This quotation changed elsewhere. Reload before saving the import again.')
      }

      const next = {
        ...latest.current,
        options: combinedOptions,
        updatedAt: saved.updated_at,
      } as T

      latest.current = next
      serverRevision.current = saved.updated_at
      setQuote(next)
      setMessage('AI options saved. Review flags retained for itinerary approval.')
      return true
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'AI import save failed.')
      return false
    }
  }, [flush, queryId, quoteId, supabase])

  return { quote, loaded, message, setMessage, saveQuote, flush, appendAiOptions }
}
