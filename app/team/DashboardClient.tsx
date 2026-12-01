'use client'

import { LayoutDashboard, Wallet, ArrowDownLeft, ArrowUpRight, Calculator, PieChart } from 'lucide-react'

import Link from 'next/link'
import styles from './DashboardGlass.module.css'
import { ClipboardList, FileBarChart2, UsersRound, Settings, FileText, Share2, CircleCheck, CircleX, CalendarX, CirclePlus, LogOut, Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createSupabaseBrowserClient } from '../../lib/supabase/browser'

type QueryStatus = 'Draft' | 'Shared' | 'Confirmed' | 'Dropped' | 'Cancelled'
const STATUSES: QueryStatus[] = ['Draft', 'Shared', 'Confirmed', 'Dropped', 'Cancelled']

type TeamQuery = {
  id: string
  reference: string
  owner_id: string
  customer_name: string
  phone: string
  destination: string
  travel_date: string
  adults: number
  children: number
  infants: number
  seniors: number
  status: QueryStatus
  created_at: string
  updated_at: string
}

type TeamMember = {
  user_id: string
  username: string
  role: string
}

function dateLabel(value: string | null) {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
}

function activityLabel(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  })
}

const selectClass = 'w-full rounded-lg border   px-3 py-2 text-sm  outline-none  disabled:opacity-50'

export default function DashboardClient({
  username,
  isAdmin,
}: {
  username: string
  isAdmin: boolean
}) {
  const router = useRouter()
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const [queries, setQueries] = useState<TeamQuery[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('All')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [activeSection, setActiveSection] = useState('Dashboard')


  const reload = useCallback(async () => {
    const [queryResult, memberResult] = await Promise.all([
      supabase.from('team_queries')
        .select('id,reference,owner_id,customer_name,phone,destination,travel_date,adults,children,infants,seniors,status,created_at,updated_at')
        .order('updated_at', { ascending: false }),
      supabase.from('team_members')
        .select('user_id,username,role')
        .order('username', { ascending: true }),
    ])

    if (queryResult.error) throw new Error(queryResult.error.message)
    if (memberResult.error) throw new Error(memberResult.error.message)

    setQueries((queryResult.data ?? []) as TeamQuery[])
    setMembers((memberResult.data ?? []) as TeamMember[])
  }, [supabase])

  useEffect(() => {
    let active = true
    void reload().catch(error => {
      if (active) setMessage(error instanceof Error ? error.message : 'Unable to load queries.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [reload])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return queries.filter(query => {
      if (filter !== 'All' && query.status !== filter) return false
      if (!term) return true
      return [query.customer_name, query.reference, query.destination, query.phone]
        .some(value => value?.toLowerCase().includes(term))
    })
  }, [queries, search, filter])

  const ownerNames = useMemo(
    () => new Map(members.map(member => [member.user_id, member.username])),
    [members]
  )

  async function updateQuery(id: string, patch: { status?: QueryStatus; owner_id?: string }) {
    if (busyId) return
    setBusyId(id)
    setMessage('')

    try {
      const { data, error } = await supabase
        .from('team_queries')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('id')
        .maybeSingle()

      if (error || !data) throw new Error(error?.message || 'Update not permitted.')
      await reload()
      setMessage('Query updated successfully.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to update query.')
    } finally {
      setBusyId(null)
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut()
    if (error) {
      setMessage(error.message)
      return
    }
    router.replace('/team/login')
    router.refresh()
  }


  const pageSize = 10
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize))
  const currentPage = Math.min(page, totalPages)
  const pageQueries = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const pageStart = Math.max(1, Math.min(currentPage - 2, totalPages - 4))
  const pageNumbers = Array.from({ length: Math.min(5, totalPages) }, (_, i) => pageStart + i)

  return (
    <main className={styles.dashboard}>
      <div className={`relative flex min-h-[100dvh] ${styles.layout}`}>
          <div className={styles.sidebarTitle}>

            <h1>{activeSection === 'Dashboard' ? 'Team Dashboard' : activeSection}</h1>
            <p>Welcome back, {username}</p>
          </div>
        <aside className={styles.sidebar}>
          <div aria-hidden="true" className={styles.sidebarArtwork} />
          <div className={styles.titleSpace}>
  <img
    src="/images/madrastrails-itinerary-logo.png"
    alt="MadrasTrails"
    className={styles.primaryLogo}
  />
</div>
          <nav aria-label="Team workspace navigation" className={styles.navigation}>
  {[
    { label: 'Dashboard', Icon: LayoutDashboard },
    { label: 'Customer Queries', Icon: ClipboardList },
    ...(isAdmin ? [
      { label: 'Client Accounts', Icon: Wallet },
      { label: 'Collections', Icon: ArrowDownLeft },
      { label: 'Payments', Icon: ArrowUpRight },
      { label: 'Tax Ledger', Icon: Calculator },
      { label: 'Profit Sharing', Icon: PieChart }
    ] : [])
  ].map(({ label, Icon }) => (
    <button
      key={label}
      type="button"
      aria-current={activeSection === label ? 'page' : undefined}
      onClick={() => setActiveSection(label)}
    >
      <Icon size={17} strokeWidth={1.5} />
      <span>{label}</span>
    </button>
  ))}
</nav>
          <div className={styles.account}>
            <span className={styles.avatar} aria-hidden="true">{username.slice(0, 1).toUpperCase()}</span>
            <div>
            <p className="text-[14px] font-semibold">{username}</p>
            <p className="mt-1 text-[12px] ">{isAdmin ? 'Administrator' : 'Team Member'}</p>
            </div>
          </div>
        </aside>

        <div className={styles.workspace}>
          <header className={styles.hero}>
            <div aria-hidden="true" className={styles.heroArtwork} />
            <div className="relative mx-auto flex h-full max-w-[1600px] items-start justify-between gap-4 px-5 pt-6 lg:px-8">
              <div className={styles.mobileTitle}>

                <h1 className="mt-1 font-serif text-[35px] leading-[1.1] tracking-[-0.025em] lg:text-[40px]">{activeSection === 'Dashboard' ? 'Team Dashboard' : activeSection}</h1>
                <p className="mt-1.5 text-[13px] ">Welcome back, {username}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2 pt-1">
                <Link href="/team/queries/new" className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-full  px-5 text-[13px] font-semibold   transition-colors  focus-visible:outline-2 focus-visible:outline-offset-2 "><CirclePlus size={21} aria-hidden="true" />New Customer Query</Link>
                <button type="button" onClick={signOut} className="h-10 whitespace-nowrap rounded-full border   px-5 text-[13px] font-medium  transition-colors  focus-visible:outline-2 focus-visible:outline-offset-2 "><LogOut size={23} aria-hidden="true" />Sign Out</button>
              </div>
            </div>

          </header>

          <div className={`${styles.content} ${activeSection === "Dashboard" ? styles.dashboardHome : ""}`}>
  {isAdmin && !['Dashboard', 'Customer Queries'].includes(activeSection) && (
    <section className={styles.moduleWorkspace}>
      <h2>{activeSection}</h2>
      <p>Financial records are not connected yet.</p>
    </section>
  )}

            {activeSection === 'Dashboard' && (
<div className={styles.dashboardTop} data-admin={isAdmin}>
{isAdmin && activeSection === 'Dashboard' && (<section className={styles.business}>
  <div className={styles.performance}>
    <h2>Business Performance</h2>
    <div className={styles.financialMetrics}>
      {[
        ['Total Bookings', '—'],
        ['Total Sales Value', '₹ —'],
        ['Average Profit Margin', '— %'],
        ['Actual Profit', '₹ —']
      ].map(([label, value]) => (
        <div key={label} className={styles.financialCard}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  </div>

  <div className={styles.scoreboard}>
    <h2>Team Scoreboard</h2>
    <table>
      <thead>
        <tr>
          <th>Name</th>
          <th>Total Bookings</th>
          <th>Total Sales Value</th>
        </tr>
      </thead>
      <tbody>
        {['Sree', 'Subi'].map(name => (
          <tr key={name}>
            <td>{name}</td>
            <td>—</td>
            <td>₹ —</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
</section>
            )}

            {activeSection === 'Dashboard' && (<section aria-label="Query overview" className={styles.overview}>
              {([
                ['Total Queries', queries.length],
                ['In Follow-up', queries.filter(q => q.status === 'Draft' || q.status === 'Shared').length],
                ['Confirmed', queries.filter(q => q.status === 'Confirmed').length],

                ['Cancelled', queries.filter(q => q.status === 'Cancelled').length],
              ] as const).map(([label, count], index) => (
                <div key={label} className={styles.kpi} data-kpi={index}>
                  {(() => {
                    const Icon = [ClipboardList, Share2, CircleCheck, CalendarX][index]
                    return <Icon size={31} strokeWidth={1.8} aria-hidden="true" />
                  })()}
                  <span className={`font-sans text-[29px] leading-none tabular-nums ${index === 1 ? '' : ''}`}>{count}</span>
                  <span className="mt-1 text-[12px] font-medium">{label}</span>
                </div>
              ))}
            </section>)}


</div>
)}
{isAdmin && activeSection === 'Dashboard' && (
  <section className={styles.snapshots}>
    {[
      ['Client Accounts', ['Total Payable', 'Collected', 'Outstanding']],
      ['Collections', ['Cash', 'UPI', 'Bank Transfer']],
      ['Payments', ['Total Paid', 'Vendor Balance']],
      ['Tax Ledger', ['GST Collected', 'TCS Collected', 'Tax Liability']],
      ['Profit Sharing', ['Company · 40%', 'Gideon · 20%', 'Sree · 20%', 'Subi · 20%']]
    ].map(([title, labels]) => (
      <button
        key={title as string}
        type="button"
        className={styles.snapshotCard}
        onClick={() => setActiveSection(title as string)}
      >
        <div className={styles.snapshotHeading}>
          <h2>{title}</h2>
          <ArrowUpRight size={15} strokeWidth={1.5} />
        </div>
        {(labels as string[]).map(label => (
          <div key={label} className={styles.snapshotRow}>
            <span>{label}</span>
            <strong>₹ —</strong>
          </div>
        ))}
      </button>
    ))}
  </section>
)}

{activeSection === 'Customer Queries' && (<section className={styles.queries}>
              <div className="flex min-h-[69px] flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <h2 className="font-serif text-[27px] leading-none tracking-[-0.02em]">Customer Queries</h2>
                  <p className="text-[12px] ">{isAdmin ? 'All team enquiries' : 'Your enquiries'}</p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <label className={styles.search}>
                  <Search size={23} aria-hidden="true" />
                  <input
                    aria-label="Search customer queries"
                    placeholder="Search name, reference or destination"
                    value={search}
                    onChange={event => { setSearch(event.target.value); setPage(1) }}
                    className="h-9 min-w-[210px] flex-1 rounded-full border   px-4 text-[13px] outline-none transition-colors   sm:w-[320px]"
                  />
                  </label>
                  <select
                    aria-label="Filter by status"
                    value={filter}
                    onChange={event => { setFilter(event.target.value); setPage(1) }}
                    className="h-9 rounded-xl border   px-3 text-[13px] outline-none "
                  >
                    <option value="All">All statuses</option>
                    {STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
                  </select>
                </div>
              </div>
              {message && <p role="status" className="mx-5 mb-2 rounded-lg border   px-3 py-2 text-[12px]">{message}</p>}
              {loading ? (
                <p className="px-5 py-8 text-[13px] ">Loading customer queries…</p>
              ) : visible.length === 0 ? (
                <p className="mx-5 mb-5 rounded-xl border border-dashed  px-4 py-8 text-center text-[13px] ">No matching queries. Create a query or adjust your search.</p>
              ) : (
                <div className={styles.queryList}>
                  <table className="w-full min-w-[1070px] border-collapse text-left text-[13px]">
                    <thead className=" ">
                      <tr>
                        <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.045em]">Reference</th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.045em]">Customer</th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.045em]">Destination</th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.045em]">Travel Date</th>
                        {isAdmin && <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.045em]">Assigned To</th>}
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.045em]">Status</th>
                        <th className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.045em]">Last Activity</th>
                        <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.045em]">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y ">
                      {pageQueries.map(query => (
                        <tr key={query.id} className="h-[39px] transition-colors ">
                          <td className="whitespace-nowrap px-4 py-1 text-[12px] font-semibold">{query.reference}</td>
                          <td className="max-w-[170px] truncate px-3 py-1 font-medium">{query.customer_name}</td>
                          <td className="max-w-[160px] truncate px-3 py-1">{query.destination}</td>
                          <td className="whitespace-nowrap px-3 py-1 text-[12px]">{dateLabel(query.travel_date)}</td>
                          {isAdmin && (
                            <td className="px-3 py-1">
                              <select
                                aria-label={`Assigned owner for ${query.reference}`}
                                value={query.owner_id}
                                disabled={busyId !== null}
                                onChange={event => void updateQuery(query.id, { owner_id: event.target.value })}
                                className="h-[29px] w-full max-w-[128px] rounded-lg border   px-2 text-[12px] outline-none  disabled:opacity-50"
                              >
                                {!ownerNames.has(query.owner_id) && <option value={query.owner_id}>Unknown owner</option>}
                                {members.map(member => <option key={member.user_id} value={member.user_id}>{member.username}</option>)}
                              </select>
                            </td>
                          )}
                          <td className="px-3 py-1">
                            <select
                              aria-label={`Status for ${query.reference}`}
                              data-status={query.status}
                              value={query.status}
                              disabled={busyId !== null}
                              onChange={event => void updateQuery(query.id, { status: event.target.value as QueryStatus })}
                              className={`h-[29px] w-full max-w-[126px] rounded-full border px-2 text-[12px] font-semibold outline-none  disabled:opacity-50 ${query.status === 'Shared' ? '  ' : query.status === 'Confirmed' ? '  ' : query.status === 'Dropped' ? '  ' : query.status === 'Cancelled' ? '  ' : '  '}`}
                            >
                              {STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
                            </select>
                          </td>
                          <td className="whitespace-nowrap px-3 py-1 text-[12px] ">{activityLabel(query.updated_at)}</td>
                          <td className="px-4 py-1">
                            <Link href={`/team/queries/${query.id}`} className="inline-flex h-[28px] min-w-[62px] items-center justify-center rounded-full border   px-3 text-[12px] font-semibold transition-colors  focus-visible:outline-2 focus-visible:outline-offset-2 ">Open</Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex min-h-[49px] flex-wrap items-center justify-between gap-3 border-t  px-5 py-2.5">
                <p className="text-[12px] ">
                  {visible.length === 0 ? 'No matching queries' : `Showing ${(currentPage - 1) * pageSize + 1}–${Math.min(currentPage * pageSize, visible.length)} of ${visible.length} queries`}
                </p>
                {totalPages > 1 ? (
                  <nav aria-label="Query pages" className="flex items-center gap-1.5 text-[12px]">
                    <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="h-8 rounded-full border  px-3 disabled:opacity-40">Prev</button>
                    {pageStart > 1 && <>
                      <button type="button" onClick={() => setPage(1)} className="h-8 min-w-8 rounded-lg px-2 ">1</button>
                      {pageStart > 2 && <span className="px-1">…</span>}
                    </>}
                    {pageNumbers.map(number => (
                      <button type="button" key={number} onClick={() => setPage(number)} aria-current={number === currentPage ? 'page' : undefined} className={`h-8 min-w-8 rounded-lg px-2 font-semibold ${number === currentPage ? ' text-white' : ''}`}>{number}</button>
                    ))}
                    {pageStart + pageNumbers.length - 1 < totalPages && <>
                      {pageStart + pageNumbers.length < totalPages && <span className="px-1">…</span>}
                      <button type="button" onClick={() => setPage(totalPages)} className="h-8 min-w-8 rounded-lg px-2 ">{totalPages}</button>
                    </>}
                    <button type="button" disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} className="h-8 rounded-full border  px-3 disabled:opacity-40">Next</button>
                  </nav>
                ) : (
                  <p className="text-[11px] ">Changes saved to Supabase</p>
                )}
              </div>
            </section>)}
          </div>
        </div>
      </div>
    </main>
  )
}
