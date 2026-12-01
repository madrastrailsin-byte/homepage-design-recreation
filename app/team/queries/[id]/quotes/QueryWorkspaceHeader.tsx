'use client'

import { useParams, useRouter } from 'next/navigation'
import { createSupabaseBrowserClient } from '@/lib/supabase/browser'
import styles from './QueryWorkspace.module.css'
import { useEffect, useRef, useState, type ReactNode } from 'react'

export type WorkspaceTab = 'customer' | 'quotation' | 'pricing' | 'itinerary'

const tabs: { key: WorkspaceTab; label: string }[] = [
  { key: 'customer', label: 'Customer Details' },
  { key: 'quotation', label: 'Package Options' },
  { key: 'pricing', label: 'Pricing' },
  { key: 'itinerary', label: 'Itinerary & Preview' },
]

type Props = {
  activeTab: WorkspaceTab
  title: string
  context: string
  onNavigate?: (tab: WorkspaceTab) => Promise<void>
  actions?: ReactNode
  quotationId?: string
}

/** Route navigation stays with each editor so its existing save checks run first. */
export default function QueryWorkspaceHeader({ activeTab, title, context, onNavigate, actions, quotationId }: Props) {
  const params = useParams<{ id?: string; quoteId?: string }>()
  const router = useRouter()
  const [hasPrices, setHasPrices] = useState(false)

  useEffect(() => {
    let active = true
    setHasPrices(false)
    if (!params.id) return
    const supabase = createSupabaseBrowserClient()
    void (async () => {
      const { data } = await supabase.from('team_vendor_quotes')
        .select('id,selected,itinerary')
        .eq('query_id', params.id)
        .order('created_at')
      const quote = quotationId || params.quoteId
        ? data?.find(q => q.id === (quotationId || params.quoteId))
        : data?.find(q => q.selected) ?? data?.[0]
      if (active) setHasPrices(Boolean(quote?.itinerary?.prices?.savedAt))
    })()
    return () => { active = false }
  }, [params.id, params.quoteId, quotationId])

  function allowed(tab: WorkspaceTab) {
    if (tab === activeTab) return true
    if (tab === 'customer') return Boolean(params.id)
    if (!onNavigate) return false
    if (activeTab === 'customer' && tab !== 'quotation') return hasPrices
    if (activeTab === 'quotation' && tab === 'itinerary') return hasPrices
    return true
  }

  const navigating = useRef(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function navigate(tab: WorkspaceTab) {
    if (!allowed(tab) || tab === activeTab || navigating.current) return
    if (!onNavigate) {
      if (tab === 'customer' && params.id)
        router.push(`/team/queries/${encodeURIComponent(params.id)}`)
      return
    }
    navigating.current = true
    setPending(true)
    setError('')
    try {
      await onNavigate(tab)
    } catch {
      setError('Unable to switch tabs. Please check the save status and try again.')
    } finally {
      navigating.current = false
      setPending(false)
    }
  }

  return (
    <header className={styles.header}>
      <p className={styles.eyebrow}>MadrasTrails · Internal Workspace</p>
      <div className={styles.heading}>
        <div>
          <h1 className="font-serif text-4xl">{title}</h1>
          <p className="mt-3 text-sm text-[#718080]">{context}</p>
        </div>
        {actions}
      </div>
      <nav aria-label="Customer query workspace" aria-busy={pending} className={styles.tabs}>
        {tabs.map(tab => (
          <button key={tab.key} type="button"
            aria-current={tab.key === activeTab ? 'page' : undefined}
            disabled={pending || !allowed(tab.key)}
            onClick={() => { void navigate(tab.key) }}>
            {tab.label}
          </button>
        ))}
      </nav>
      {error && <p role="alert" className="mt-3 text-sm text-[#9b5550]">{error}</p>}
    </header>
  )
}
