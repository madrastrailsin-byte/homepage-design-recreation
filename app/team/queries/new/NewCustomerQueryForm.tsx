'use client'

import { isProtectedBooking, type TripType } from '@/lib/team/bookingWorkflow'
import ReturnToDashboard from '@/app/team/ReturnToDashboard'
import { useRef, useState, type FormEvent } from 'react'
import { createSupabaseBrowserClient } from '../../../../lib/supabase/browser'
import QueryWorkspaceHeader, { type WorkspaceTab } from '../[id]/quotes/QueryWorkspaceHeader'
import { useRouter } from 'next/navigation'

type Category = 'infants' | 'children' | 'adults' | 'seniors'

const categories: { key: Category; label: string; age: string }[] = [
  { key: 'infants', label: 'Infants', age: 'Under 2' },
  { key: 'children', label: 'Children', age: '2–11 years' },
  { key: 'adults', label: 'Adults', age: '12–59 years' },
  { key: 'seniors', label: 'Senior Citizens', age: '60+ years' },
]

const inputClass =
  'mt-1 w-full rounded-lg border border-[#d8d5cd] bg-white px-3 py-2 text-sm text-[#292929] outline-none focus:border-[#bdbbb4]'

type ExistingQuery = {
  id: string
  customer_name: string
  phone: string
  email: string | null
  destination: string
  travel_date: string
  number_of_days: number | null
  hotel_category: string | number | null
  infants: number
  children: number
  adults: number
  seniors: number
  child_ages: number[] | null
  trip_type: TripType | null
}

export default function NewCustomerQueryPreview({
  initialQuery,
}: { initialQuery?: ExistingQuery } = {}) {
  const router = useRouter()
  const protectedBooking = !!initialQuery && isProtectedBooking(initialQuery.id)
  const formRef = useRef<HTMLFormElement>(null)
  const targetTab = useRef<WorkspaceTab>('quotation')
  const [counts, setCounts] = useState({
    infants: initialQuery?.infants ?? 0,
    children: initialQuery?.children ?? 0,
    adults: initialQuery?.adults ?? 2,
    seniors: initialQuery?.seniors ?? 0,
  })
  const [childAges, setChildAges] = useState<number[]>(initialQuery?.child_ages ?? [])
  const [message, setMessage] = useState('')
  type QueryDetails = {
    tripType: TripType | null
    customerName: string
    phone: string
    email: string
    destination: string
    travelDate: string
    days: string
    hotelCategory: string
    travellers: typeof counts
    childAges: number[]
  }

  const [saving, setSaving] = useState(false)



  function changeCount(key: Category, value: number) {
    const quantity = Math.max(0, Math.min(30, value || 0))
    setCounts(previous => ({ ...previous, [key]: quantity }))

    if (key === 'children') {
      setChildAges(previous =>
        Array.from({ length: quantity }, (_, index) => previous[index] ?? 2)
      )
    }
    setMessage('')
  }

  function validateForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const total = Object.values(counts).reduce((sum, count) => sum + count, 0)

    if (total === 0) {
      setMessage('Please include at least one traveller.')
      return
    }

    const fields = new FormData(event.currentTarget)
    const value = (key: string) => String(fields.get(key) ?? '').trim()

    const tripType = value('tripType')
    if (!protectedBooking && tripType !== 'domestic' && tripType !== 'international') {
      setMessage('Select Domestic or International.')
      return
    }

    const details: QueryDetails = {
      tripType: tripType === 'domestic' || tripType === 'international' ? tripType : null,
      customerName: `${value('salutation')} ${value('customerName').trim().replace(/^(?:(?:Mr|Mrs|Ms)\.?\s+)+/i, '')}`.trim(),
      phone: value('phone'),
      email: value('email'),
      destination: value('destination'),
      travelDate: value('travelDate'),
      days: value('days'),
      hotelCategory: value('hotelCategory'),
      travellers: { ...counts },
      childAges: [...childAges],
    }
    const target = targetTab.current
    targetTab.current = 'quotation'
    void submitQuery(details, target)
  }

  async function submitQuery(review: QueryDetails, target: WorkspaceTab) {
    if (saving) return

    setSaving(true)
    setMessage('')
    let navigating = false

    try {
      const supabase = createSupabaseBrowserClient()
      const { data: { user }, error: authError } = await supabase.auth.getUser()

      if (authError || !user) {
        setMessage('Session expired. Please sign in again.')
        return
      }

      const payload = {

          ...(!protectedBooking ? { trip_type: review.tripType } : {}),
          customer_name: review.customerName,
          phone: review.phone,
          destination: review.destination,
          travel_date: review.travelDate,
          adults: review.travellers.adults,
          children: review.travellers.children,
          infants: review.travellers.infants,
          seniors: review.travellers.seniors,
          child_ages: review.childAges,
          email: review.email || null,
          number_of_days: review.days ? Number(review.days) : null,
          hotel_category: review.hotelCategory || null,
        }

      const request = initialQuery
        ? supabase.from('team_queries')
            .update(payload).eq('id', initialQuery.id)
        : supabase.from('team_queries')
            .insert({ ...payload, owner_id: user.id })

      const { data, error } = await request
        .select('id, reference')
        .single()

      if (error || !data) {
        setMessage(error?.message || 'Unable to save customer query.')
        return
      }

      navigating = true
      setMessage('Opening Vendor Quotations…')
      let href = `/team/queries/${data.id}/quotes`
      if (initialQuery && target !== 'quotation') {
        const { data: quotes, error: quoteError } = await supabase
          .from('team_vendor_quotes')
          .select('id,selected,itinerary')
          .eq('query_id', data.id)
          .order('created_at')
        const quote = quotes?.find(q => q.selected) ?? quotes?.[0]
        if (quoteError || !quote?.itinerary?.prices?.savedAt) {
          navigating = false
          setMessage('Complete pricing before accessing this stage.')
          return
        }
        href += `/${quote.id}/${target}`
      }
      router.replace(href)
    } catch {
      setMessage('Unable to save. Please try again.')
    } finally {
      if (!navigating) setSaving(false)
    }
  }

  return (
    <main className="crm-query-form min-h-screen bg-[#f5f3ec] px-6 py-5 text-[#292929]">
      <div className="mx-auto max-w-7xl">
        <ReturnToDashboard />

        <div className="mt-3">
          <p className="text-xs uppercase tracking-[0.25em] text-[#777771]">
            MadrasTrails · Private Workspace
          </p>
          <h1 className="mt-1 font-serif text-3xl">{initialQuery ? 'Edit Customer Query' : 'New Customer Query'}</h1>
          <p className="mt-1 text-xs text-[#777771]">
            Capture the essential details before preparing a personalised journey.
          </p>
        </div>



        {initialQuery && <div className="mt-3">
          <QueryWorkspaceHeader activeTab="customer"
            title="Customer Details"
            context={initialQuery.destination}
            onNavigate={async tab => {
              targetTab.current = tab
              formRef.current?.requestSubmit()
              targetTab.current = 'quotation'
            }} />
        </div>}
        <form ref={formRef} onSubmit={validateForm} className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <section className="rounded-xl border border-[#d8d5cd] bg-white p-5">
            <h2 className="font-serif text-2xl">Customer Details</h2>
            <label className="block text-sm font-medium">
              Trip Type
              <select name="tripType" className={inputClass} required={!protectedBooking}
                disabled={protectedBooking} defaultValue={initialQuery?.trip_type ?? ''}>
                <option value="">Select trip type</option>
                <option value="domestic">Domestic</option>
                <option value="international">International</option>
              </select>
            </label>

            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3">
              <label className="text-sm">
                Customer Name *
                <span className="flex gap-2">
                <select name="salutation" required
                  className={`${inputClass} !w-24 shrink-0`}
                  defaultValue={['Mr.', 'Mrs.', 'Ms.'].find(title => title.toLowerCase() === ((initialQuery?.customer_name.trim().match(/^(Mr|Mrs|Ms)\.?\s+/i)?.[1] || '').toLowerCase() + '.')) || ''}>
                  <option value="">Title</option>
                  <option value="Mr.">Mr.</option>
                  <option value="Mrs.">Mrs.</option>
                  <option value="Ms.">Ms.</option>
                </select>
                <input name="customerName" defaultValue={(initialQuery?.customer_name ?? '').trim().replace(/^(?:(?:Mr|Mrs|Ms)\.?\s+)+/i, '')} required className={inputClass} placeholder="Full name" /></span>
              </label>

              <label className="text-sm">
                Phone Number *
                <input name="phone" defaultValue={initialQuery?.phone ?? ""} type="tel" required className={inputClass} placeholder="Contact number" />
              </label>

              <label className="text-sm">
                Email Address
                <input name="email" defaultValue={initialQuery?.email ?? ""} type="email" className={inputClass} placeholder="Optional" />
              </label>

              <label className="text-sm">
                Destination *
                <input name="destination" defaultValue={initialQuery?.destination ?? ""} required className={inputClass} placeholder="e.g. Singapore & Malaysia" />
              </label>

              <label className="text-sm">
                Travel Date *
                <input name="travelDate" defaultValue={initialQuery?.travel_date ?? ""} type="date" required className={inputClass} />
              </label>

              <label className="text-sm">
                Number of Days
                <input name="days" defaultValue={initialQuery?.number_of_days ?? ""} type="number" min="1" className={inputClass} placeholder="Optional" />
              </label>

              <label className="text-sm">
                Preferred Hotel Category
                <select name="hotelCategory" className={inputClass} defaultValue={String(initialQuery?.hotel_category ?? "")}>
                  <option value="">Not specified</option>
                  <option value="3">3 Star</option>
                  <option value="4">4 Star</option>
                  <option value="5">5 Star</option>
                </select>
              </label>
            </div>
          </section>

          <section className="rounded-xl border border-[#d8d5cd] bg-white p-5">
            <h2 className="font-serif text-2xl">Traveller Details</h2>
            <p className="mt-2 text-sm text-[#777771]">
              Traveller categories match the existing Plan Your Journey experience.
            </p>

            <div className="mt-3 grid grid-cols-2 gap-3">
              {categories.map(category => (
                <label key={category.key} className="rounded-lg border border-[#d8d5cd] p-3">
                  <span className="block text-sm font-medium">{category.label}</span>
                  <span className="mt-1 block text-xs text-[#777771]">{category.age}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={counts[category.key]}
                    onFocus={event => event.currentTarget.select()}
                    onClick={event => event.currentTarget.select()}
                    onChange={event => changeCount(category.key, Number(event.target.value))}
                    className={inputClass}
                  />
                </label>
              ))}
            </div>

            {counts.children > 0 && (
              <div className="mt-3">
                <h3 className="font-medium">Children's Ages</h3>
                <div className="mt-2 grid grid-cols-3 gap-2 max-h-28 overflow-y-auto">
                  {childAges.map((age, index) => (
                    <label key={index} className="text-sm">
                      Child {index + 1}
                      <select
                        value={age}
                        className={inputClass}
                        onChange={event => {
                          const updated = [...childAges]
                          updated[index] = Number(event.target.value)
                          setChildAges(updated)
                        }}
                      >
                        {Array.from({ length: 10 }, (_, i) => i + 2).map(value => (
                          <option key={value} value={value}>
                            {value} years
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </section>

          <div className="lg:col-span-2 flex items-center justify-between">
            <p className="text-sm text-[#777771]">{message}</p>
            <button
              type="submit" disabled={saving}
              className="rounded-full bg-[#e8e6df] px-6 py-2.5 text-sm font-medium text-[#292929] border border-[#cbc8c0]"
            >
              {saving ? 'Saving…' : 'Save & Proceed →'}
            </button>
          </div>
        </form>
      </div>
    </main>
  )
}
