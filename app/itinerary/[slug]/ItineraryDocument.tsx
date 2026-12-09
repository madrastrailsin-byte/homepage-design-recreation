import {
  Landmark as BookingBank,
  CalendarDays as BookingCalendar,
  CalendarX as BookingCancellation,
} from 'lucide-react'

import PdfFilename from './PdfFilename'
import { formatInr } from '../../../lib/team/itineraryPricing'
import { itineraryDate, type PublicItineraryPayload } from '../../../lib/team/publicItinerary'
import styles from './itinerary-print.module.css'

const intermediateInr = new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR',
  minimumFractionDigits: 2, maximumFractionDigits: 2,
})
const savingsPercent = new Intl.NumberFormat('en-IN', {
  style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2,
})

function dateLabel(value: string): string {
  if (!value) return 'To be confirmed'
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  })
}

function dateRange(start: string, days: number): string {
  if (!start || days < 1) return dateLabel(start)
  const first = new Date(`${start}T00:00:00Z`)
  if (Number.isNaN(first.getTime())) return dateLabel(start)
  const last = new Date(first)
  last.setUTCDate(last.getUTCDate() + days - 1)
  if (days === 1) return dateLabel(start)
  const a = first.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const b = last.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return `${a} – ${b}`
}

function todayIndia(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function stayNights(p: PublicItineraryPayload): number | null {
  const totals = p.options.map(option => option.hotels.reduce((sum, hotel) => sum + (Number(hotel.nights) || 0), 0))
  if (!totals.length || !totals[0] || !totals.every(n => n === totals[0])) return null
  return totals[0]
}

function travellerLabel(label: string, count: number): string {
  const clean = label.trim()
  if (count === 1) return clean
  if (/^child$/i.test(clean)) return 'Children'
  if (/^adult$/i.test(clean)) return 'Adults'
  if (/^infant$/i.test(clean)) return 'Infants'
  if (/^senior$/i.test(clean)) return 'Seniors'
  return clean
}

function readableIntroduction(raw: string, destination: string): string {
  const text = raw.trim()
  if (!text || text.startsWith('Welcome to a journey thoughtfully curated by MadrasTrails.')) {
    return `A thoughtfully planned escape to ${destination}, with time to discover, unwind and make lasting memories.`
  }
  return text
}

function hotelStars(value: unknown): string {
  const clean = String(value || '').trim().replace(/★/g, '').replace(/\s*stars?$/i, '')
  return clean ? `${clean}-star` : 'Category to be confirmed'
}

function priceLabel(value: number): string {
  return Number.isFinite(value) ? formatInr(value) : '—'
}

function isDemo(p: PublicItineraryPayload): boolean {
  return p.importantNotes.includes('DEMONSTRATION ONLY')
}

function photoUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? value : ''
  } catch { return '' }
}

export function itineraryCoverUrl(value: unknown): string {
  return photoUrl(value) || '/images/itinerary-default-cover.jpg'
}

export default function ItineraryDocument({ p, basePricePreview = false }: { p: PublicItineraryPayload; basePricePreview?: boolean }) {
  const expired = Boolean(p.validityDate && p.validityDate < todayIndia())
  const days = p.days.length
  const quotedNights = stayNights(p)
  // Never publish a contradictory duration, e.g. a four-day programme claiming five nights.
  const nights = quotedNights !== null && quotedNights === days - 1 ? quotedNights : null
  const travellers = p.options[0]?.prices.perPerson.filter(person => person.count > 0) ?? []
  const heroImage = itineraryCoverUrl(p.heroImageUrl)
  const demo = isDemo(p)

  return (
    <main className={styles.canvas}>
      <PdfFilename name={[
        'MadrasTrails',
        p.destination,
        nights !== null ? `${nights}N${days}D` : 'Duration-TBC',
        normalizeCustomerName(p.customerName)
      ].join('_').replace(/[<>:"/\\\\|?*]/g, '-')} />

      <article className={styles.document}>
        <img src="/images/madrastrails-itinerary-watermark.png" alt="" aria-hidden="true" className={styles.watermark} />
        <div className={styles.content}>


          <section className={`${styles.hero} ${heroImage ? styles.heroWithImage : styles.heroWithoutImage}`}>
            {heroImage && <img src={heroImage} alt="Itinerary cover photograph" className={styles.heroPhoto} />}
            <header className={styles.masthead}>
            <img src="/images/madrastrails-itinerary-logo.png" alt="MadrasTrails · Beyond Boundaries" className={styles.brand} />
            <div className={styles.reference}>
              <span>YOUR PRIVATE ITINERARY</span>
              <strong>{p.reference}</strong>
            </div>
          </header>
<div className={styles.heroCopy}>
              <p className={styles.prepared}>Exclusively prepared for <strong>{normalizeCustomerName(p.customerName)}</strong></p>
              <h1 className="font-serif">{p.title || p.destination}</h1>
              <span className={styles.goldAccent} aria-hidden="true" />
              <p className={styles.introduction}>{readableIntroduction(p.introduction, p.destination)}</p>
            </div>
            <div className={styles.tripCard}>
  <div className={styles.tripRow}><small>Travel Dates</small>
    <strong>{dateRange(p.travelDate, days)}</strong>
  </div>
  <div className={styles.tripRow}><small>Journey Duration</small>
    <strong>{nights !== null
      ? `${nights} Nights · ${days} Days`
      : 'Duration to be confirmed'}</strong>
  </div>
  <div className={styles.tripRow}><small>Travelling Party</small>
    <strong>{travellers.map(person =>
      `${person.count} ${travellerLabel(person.label, person.count)}`
    ).join(' · ') || 'Travellers to be confirmed'}</strong>
  </div>
  <div className={styles.tripRow}><small>Exploring</small>
    <strong>{[...new Set(p.days.map(day =>
      day.location.trim()).filter(Boolean))].join(' · ') || p.destination}</strong>
  </div>
</div>
</section>

          {demo && <div className={styles.demoNotice}>INTERNAL DEMONSTRATION · Fictional sample itinerary — not for customer distribution</div>}
          {expired && <aside className={styles.expired}>
            <strong>Quotation expired.</strong> The original prices remain visible for reference. Please contact MadrasTrails for an updated quotation.
          </aside>}

          <section className={`${styles.section} ${styles.journeySection}`}>
            <div className={styles.sectionTitle}>
              <div><p className={styles.sectionKicker}>THE EXPERIENCE</p><h2 className="font-serif">The Journey Unfolds</h2></div>
              <span className={styles.sectionRule} />
            </div>
            <div className={styles.days}>
              {p.days.length === 0 && <p className={styles.empty}>Your daily programme will be confirmed shortly.</p>}
              {p.days.map((day, index) => {
                const date = day.date ?? itineraryDate(p.travelDate, index)
                const dayImage = photoUrl(day.imageUrl)
                const activities = day.activities.trim().split(/\n+/).map(item => item.trim()).filter(Boolean)
                return <article key={index} className={styles.dayCard}>
                  {dayImage && <div className={styles.dayPhotoWrap}>
                    <img src={dayImage} alt={day.location || day.title} className={styles.dayPhoto} />
                  </div>}
                  <div className={styles.dayDetails}>
                    <div className={styles.dayHeading}>
  <h3 className="font-serif">Day <span className={styles.numeric}>{String(index + 1).padStart(2, '0')}</span></h3>
  {day.location && <span className={styles.dayLocation}>{day.location}</span>}
</div>
                    {date && <p className={styles.dayLocation}>{dateLabel(date)}</p>}
{day.title.trim() && !/^day\s*0*\d+$/i.test(day.title.trim()) &&
  <h3 className="font-serif">{day.title}</h3>}
                    {day.description && <p className={styles.dayDescription}>{day.description}</p>}
                    {!!day.meals?.length && <p className={styles.dayDescription}>Meals included: {day.meals.join(', ')}</p>}
                    {activities.length > 0 && <div className={styles.dayActivities}>
                      <p className={styles.detailLabel}>Experiences &amp; arrangements</p>
                      {activities.length === 1 ? <p className={styles.activityParagraph}>{activities[0]}</p> :
                        <ul className={styles.activityList}>{activities.map((item, j) => <li key={j}>{item.replace(/^[-•]\s*/, '')}</li>)}</ul>}
                    </div>}
                    {day.overnight && <p className={styles.overnight}><svg width="18" height="18" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
  <path d="M3 18V5M21 18v-7a2 2 0 0 0-2-2H3M3 15h18M7 9V6h5v3M3 18v2M21 18v2"/>
</svg>
{/^overnight\b/i.test(day.overnight.trim())
  ? day.overnight.trim()
  : `Overnight in ${day.overnight.trim()}`}</p>}
                  </div>
                </article>
              })}
            </div>
          </section>

          <section className={`${styles.section} ${styles.staySection}`}>
            <div className={styles.sectionTitle}>
              <div><p className={styles.sectionKicker}>YOUR ACCOMMODATION</p><h2 className="font-serif">Your Stay</h2></div>
              <span className={styles.sectionRule} />
            </div>
            <div className={styles.stayList}>
              {p.options.map((option, index) => {
                const meaningfulName = option.name && !/^(?:package\s*)?option\s*\d+$/i.test(option.name.trim())
                return <article key={index} className={styles.stayCard}>
                  {p.options.length > 1 && meaningfulName && <h3 className={`${styles.collectionName} font-serif`}>{option.name}</h3>}
                  <div className={styles.hotelList}>
                    {option.hotels.map((hotel, j) => {
                      const image = photoUrl('imageUrl' in hotel ? hotel.imageUrl : '')
                      return <div key={j} className={`${styles.hotel} ${image ? styles.hotelWithPhoto : ''}`}>
                        {image && <img src={image} alt={hotel.name} className={styles.hotelPhoto} />}
                        <div className={styles.hotelText}>
                          <span className={styles.hotelKicker}>YOUR ACCOMMODATION</span>
                          <h4 className="font-serif">{hotel.name || 'Hotel to be confirmed'}</h4>
                          {hotel.city && <p className={styles.hotelLocation}>{hotel.city}</p>}
                          {hotel.roomCategory && <p className={styles.hotelLocation}>Room category: {hotel.roomCategory}</p>}
                        </div>
                        <div className={styles.hotelFacts}>
                          <span>{hotelStars(hotel.stars)}</span>
                          <span>{hotel.nights} {hotel.nights === 1 ? 'night' : 'nights'}</span>
                        </div>
                      </div>
                    })}
                  </div>
                </article>
              })}
            </div>
          </section>

          <section className={`${styles.section} ${styles.pricingSection}`}>
            <div className={styles.sectionTitle}>
              <div><p className={`${styles.sectionKicker} ${styles.quotationKicker}`}>YOUR QUOTATION</p><h2 className="font-serif">Cost Summary</h2></div>
              <span className={styles.sectionRule} />
            </div>
            <div className={styles.costList}>
              {p.options.map((option, index) => {
                const prices = option.prices
                const people = prices.perPerson.filter(person => person.count > 0)
                const meaningfulName = option.name && !/^(?:package\s*)?option\s*\d+$/i.test(option.name.trim())
                const optionHeading = meaningfulName ? option.name : option.hotels.map(h => h.name).filter(Boolean).join(' + ') || `Stay selection ${index + 1}`

                const land = prices.landBeforeTax
                const airfare = prices.flightsBeforeTax
                const gst = prices.gst
                const tcs = prices.tcs
                const valid = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0

                const detailed = [land, airfare, gst, tcs].every(valid)
                  && people.every(person => valid(person.landBeforeTax))
                  && Math.abs((land ?? 0) + (airfare ?? 0) + (gst ?? 0) + (tcs ?? 0) - prices.totalWithFlights) < 0.05
                  && Math.abs(people.reduce((sum, person) => sum + (person.landBeforeTax ?? 0) * person.count, 0) - (land ?? 0)) < 0.05

                const cents = (value: number) => Math.round(value * 100) / 100
                const discount = prices.discountInr ?? 0
                const originalPackage = (land ?? 0) + discount
                const priceLines = prices.packageLines ?? []
                const hasBreakdown = priceLines.length > 0 && priceLines.every(line => valid(line.amount))
                  && Math.abs(priceLines.reduce((total, line) => total + line.amount, 0) - originalPackage) < 0.015
                const discountLabel = <>Discount ({(discount / originalPackage * 100).toFixed(2)}%)</>
                const flightCost = airfare ?? 0
                const beforeTax = cents(land ?? 0) + cents(flightCost)
                const excludeTaxes = basePricePreview ||
                    ('showCustomerTaxes' in prices && prices.showCustomerTaxes === false)
                  const finalInr = excludeTaxes
                    ? Math.round(beforeTax)
                    : Math.ceil(prices.totalWithFlights)
                const rounding = cents(finalInr - beforeTax - cents(gst ?? 0) - cents(tcs ?? 0))
                const packageLineOrder = (label: string) =>
                  label === 'Visa' ? 2 : label === 'Travel insurance' ? 3 : 1
                // Older published quotes stored the land allocation before itemised components were introduced.
                const legacyLand = prices.packageLines === undefined && discount === 0
                const landUnit = (person: typeof people[number]) =>
                  legacyLand ? person.landBeforeTax : person.originalLandPerPerson
                const bundledPackage = priceLines.length === 1 && priceLines[0].label === 'Package cost'
                const landLine = priceLines.find(line => line.label === 'Land package' || bundledPackage)
                const allocations = people.reduce((sum, person) =>
                  sum + (landUnit(person) ?? 0) * person.count, 0)
                const landTotal = legacyLand ? land : hasBreakdown ? landLine?.amount : undefined
                type PriceRow = { label: React.ReactNode; value: string; kind?: 'subtotal' | 'tax' }
                const landRows: PriceRow[] = []
                if (landTotal !== undefined) {
                  const hasAllocations = people.length > 0 && people.every(person => valid(landUnit(person)))
                    && Math.abs(allocations - landTotal) < 0.015
                  if (hasAllocations) {
                    for (const person of people) {
                      const adult = /^adult$/i.test(person.label.trim())
                      landRows.push(
                        {
                          label: `${bundledPackage ? 'Package cost per person' : 'Land package cost per person'}${adult ? '' : ' · ' + travellerLabel(person.label, 1)}`,
                          value: intermediateInr.format(landUnit(person)!),
                        },
                        {
                          label: adult ? 'Number of adults' : 'Traveller count · ' + travellerLabel(person.label, 1),
                          value: String(person.count),
                        },
                      )
                    }
                  }
                  landRows.push({ label: bundledPackage ? 'Total package cost before taxes' : 'Total Land Package Cost', value: intermediateInr.format(landTotal), kind: 'subtotal' })
                }

                const services = hasBreakdown ? priceLines.filter(line => line !== landLine && line.amount > 0)
                  .sort((a, b) => packageLineOrder(a.label) - packageLineOrder(b.label)) : []
                const travellerCount = people.reduce((sum, person) => sum + person.count, 0)
                  const wholeInr = new Intl.NumberFormat('en-IN', {
                    style: 'currency', currency: 'INR',
                    maximumFractionDigits: 0
                  })
                  const summaryRows: PriceRow[] = excludeTaxes ? [
                    {
                      label: 'Per Person Cost',
                      value: wholeInr.format(travellerCount ? beforeTax / travellerCount : 0)
                    },
                    {
                      label: 'No. of Travellers',
                      value: String(travellerCount)
                    }
                  ] : [
                  ...landRows,
                  ...(landTotal === undefined && !hasBreakdown
                    ? [{ label: discount > 0 ? 'Package cost before discount' : 'Package cost before taxes', value: intermediateInr.format(originalPackage), kind: 'subtotal' as const }] : []),
                  ...services.map(({ label, amount }) => ({ label, value: intermediateInr.format(amount) })),
                  ...(flightCost > 0 ? [{ label: 'Flights', value: intermediateInr.format(flightCost) }] : []),
                  ...(discount > 0 ? [{ label: discountLabel, value: intermediateInr.format(-discount) }] : []),
                  ...((gst ?? 0) > 0 ? [{ label: `GST (${prices.gstRate ?? 5}%)`, value: intermediateInr.format(gst!), kind: 'tax' as const }] : []),
                  ...((tcs ?? 0) > 0 ? [{ label: `TCS (${prices.tcsRate ?? 2}%)`, value: intermediateInr.format(tcs!), kind: 'tax' as const }] : []),
                  ...(Math.abs(rounding) >= 0.01 ? [{ label: 'Rounding adjustment', value: intermediateInr.format(rounding) }] : []),
                ]

                return <article key={index} className={styles.costCard}>
                  {p.options.length > 1 && <div className={styles.costOptionTitle}><span>STAY SELECTION {String(index + 1).padStart(2, '0')}</span><h3>{optionHeading}</h3></div>}
                  <div className={`${styles.costTableWrap} ${styles.desktopPricing}`}>
                    <table className={styles.costTable}>
                      <colgroup><col className={styles.costColName} /><col className={styles.costColGuests} /><col className={styles.costColPerson} /><col className={styles.costColAmount} /></colgroup>
                      <thead><tr><th scope="col" colSpan={3}>Package details</th><th scope="col">Amount</th></tr></thead>
                      <tbody>
                        {detailed ? summaryRows.map(({ label, value, kind }, row) => (
                          <tr key={row} className={kind === 'subtotal' ? styles.subtotalRow : kind === 'tax' ? styles.taxRow : undefined}>
                            <th scope="row" colSpan={3}>{label}</th>
                            <td>{value}</td>
                          </tr>
                        )) : <tr>
                          <td colSpan={4}>Detailed price breakdown requires refreshed pricing.</td>
                        </tr>}
                      </tbody>
                      <tfoot><tr className={styles.totalRow}>
                        <th scope="row" colSpan={3}>{excludeTaxes ? 'Total Package Cost (Before Tax)' : 'Final package cost'}</th>
                        <td>{priceLabel(finalInr)}</td>
                      </tr></tfoot>
                    </table>
                  </div>
                  <div className={styles.mobilePricing}>
                    {detailed ? (
                      <dl className={styles.mobilePriceRows}>
                        {summaryRows.map(({ label, value, kind }, row) => (
                          <div key={row} className={`${styles.mobilePriceRow} ${kind === 'subtotal' ? styles.mobilePriceSubtotal : ''}`}>
                            <dt>{label}</dt><dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : <p className={styles.priceNote}>Detailed price breakdown requires refreshed pricing.</p>}
                    <dl className={styles.mobilePriceTotal}>
                      <div className={styles.mobilePriceRow}>
                        <dt>{excludeTaxes ? 'Total Package Cost (Before Tax)' : 'Final package cost'}</dt><dd>{priceLabel(finalInr)}</dd>
                      </div>
                    </dl>
                  </div>
                  <p className={styles.priceNote}>{excludeTaxes
                    ? 'Applicable GST and TCS are additional to the above-mentioned cost.'
                    : 'Airfare, exchange rates and statutory taxes are subject to change until confirmation.'}</p>
                </article>
              })}
            </div>
          </section>

          {p.revision && (p.revision.prices.length || p.changesMade) ? (
            <section className={`${styles.section} ${styles.termsSection} ${styles.revisionSection}`}>
              <div className={styles.sectionTitle}><div><h2>Changes Made</h2></div><span className={styles.sectionRule} /></div>
              {(p.revision.prices.length > 0) && <ul className={styles.bulletList}>
                {p.revision.prices.map(({ name, previous, revised }, index) => {
                  const savings = previous - revised
                  return (
                    <li key={index}>
                      {(p.revision?.prices.length ?? 0) > 1 && name && <span>{name}</span>}
                      <dl className={styles.revisionPrices}>
                        <div><dt>Previously quoted package cost</dt><dd><del>{formatInr(previous)}</del></dd></div>
                        <div><dt>Revised package cost</dt><dd>{formatInr(revised)}</dd></div>
                        {savings > 0 ? (
                          <div className={styles.revisionSavings}>
                            <dt>Total savings</dt>
                            <dd>{formatInr(savings)}</dd>
                          </div>
                        ) : savings < 0 && (
                          <div><dt>Price increase</dt><dd>{formatInr(-savings)}</dd></div>
                        )}
                      </dl>
                    </li>
                  )
                })}

              </ul>}
              {p.changesMade && <p className={styles.notes}>{p.changesMade}</p>}
            </section>
          ) : null}

          <section className={`${styles.section} ${styles.termsSection}`}>
            <div className={styles.sectionTitle}><div><p className={styles.sectionKicker}>WHAT'S INCLUDED</p><h2 className="font-serif">Inclusions</h2></div><span className={styles.sectionRule} /></div>
            <ul className={styles.bulletList}>{p.inclusions.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </section>

          <section className={`${styles.section} ${styles.termsSection}`}>
            <div className={styles.sectionTitle}><div><p className={styles.sectionKicker}>BEFORE YOU TRAVEL</p><h2 className="font-serif">Exclusions</h2></div><span className={styles.sectionRule} /></div>
            <ul className={styles.bulletList}>{p.exclusions.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </section>

          {p.importantNotes && <section className={`${styles.section} ${styles.termsSection}`}>
            <div className={styles.sectionTitle}><div><p className={styles.sectionKicker}>GOOD TO KNOW</p><h2 className="font-serif">Important Information</h2></div><span className={styles.sectionRule} /></div>
            <ul className={`${styles.bulletList} ${styles.screenNotes}`}>
              {p.importantNotes.split(/\r?\n/).map(line => line.trim().replace(/^(?:[•●▪‣]\s*|[-*]\s+|\d+[.)]\s+)/, '')).filter(Boolean).map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
            <p className={`${styles.notes} ${styles.printNotes}`}>{p.importantNotes}</p>
          </section>}

          <footer className={styles.footer}>
            <div><p className={styles.footerLabel}>QUOTATION VALIDITY</p><p>{p.validityDate ? `${expired ? 'Originally valid until' : 'Prices valid until'} ${dateLabel(p.validityDate)}` : 'Validity date to be confirmed'}</p></div>
            <div className={styles.footerBrand}>
            <p>Thoughtfully prepared by <strong>MadrasTrails</strong></p>
            {p.consultant && (
              <div className={styles.consultantContact}>
                <p className={styles.footerLabel}>YOUR TRAVEL CONSULTANT</p>
                <p>
                  <strong>{p.consultant.name}</strong> ·{' '}
                  <a href={`tel:${p.consultant.phone.replace(/[^\d+]/g, '')}`}>
                    {p.consultant.phone}
                  </a>
                </p>
                <a
                  className={styles.whatsappLink}
                  href={`https://wa.me/${p.consultant.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hello ${p.consultant.name}, I am ${normalizeCustomerName(p.customerName)} regarding itinerary ${p.reference}.`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Chat on WhatsApp
                </a>
              </div>
            )}
          </div>
          </footer>

<section className={`${styles.section} ${styles.bookingClosing}`}>
  <div className={styles.sectionTitle}>
    <div>
      <p className={styles.sectionKicker}>BEFORE YOU BOOK</p>
      <h2 className="font-serif">Booking &amp; Payment Information</h2>
    </div>
    <span className={styles.sectionRule} />
  </div>

  <div className={styles.bookingGrid}>

    <div className={`${styles.costCard} ${styles.bookingCard}`}>
      <h3 className="font-serif"><BookingBank /> Bank Details</h3>
      <dl className={styles.bankDetails}>
        <dt>Bank Name</dt>
        <dd>IndusInd Bank</dd>
        <dt>Account Name</dt>
        <dd>MADRASTRAILS</dd>
        <dt>Account Number</dt>
        <dd>257891876918</dd>
        <dt>IFSC Code</dt>
        <dd>INDB0001877</dd>
      </dl>
    </div>

    <div className={`${styles.costCard} ${styles.bookingCard}`}>
      <h3 className="font-serif"><BookingCalendar /> Payment Timeline</h3>
      <table className={styles.bookingTable}>
        <tbody>
          <tr><td>At booking</td><td>30%</td></tr>
          <tr><td>45 days before departure</td><td>40%</td></tr>
          <tr><td>30 days before departure</td><td>30%</td></tr>
        </tbody>
      </table>
      <p className={styles.bookingSmall}>
        Bookings within 30 days require 100% payment.
        Earlier overdue instalments are payable at booking.
      </p>
    </div>

    <div className={`${styles.costCard} ${styles.bookingCard}`}>
      <h3 className="font-serif"><BookingCancellation /> Cancellation Policy</h3>
      <table className={styles.bookingTable}>
        <tbody>
          <tr><td>60 days or more</td><td>10%</td></tr>
          <tr><td>45–59 days</td><td>25%</td></tr>
          <tr><td>30–44 days</td><td>50%</td></tr>
          <tr><td>15–29 days</td><td>75%</td></tr>
          <tr><td>Under 15 days / No-show</td><td>100%</td></tr>
        </tbody>
      </table>
    </div>

  </div>

  <div className={styles.bookingNotes}>
    <p>Flights, visas and supplier-specific non-refundable services may require full advance payment. Cancellation charges apply to the applicable package value, subject to disclosed supplier terms, without double charging.</p>
    <p>Eligible refunds will be initiated within 10 working days after refund eligibility and recoverable amounts are confirmed.</p>
  </div>

  <div className={styles.thankYou}>
    <h2 className="font-serif">Thank you!</h2>
    <p>For choosing MadrasTrails.</p>
    <span>BEYOND BOUNDARIES</span>
  </div>

  <div className={styles.closingFooter}>
    <div className={styles.closingContacts}>
      <a href="https://www.madrastrails.in">www.madrastrails.in</a>
      <span>·</span>
      <a href="mailto:info@madrastrails.in">info@madrastrails.in</a>
    </div>
    <div className={styles.closingSocials}>
      <a href="https://www.instagram.com/madrastrails/" aria-label="Instagram" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg></a>
      <a href="https://www.facebook.com/MadrasTrails/" aria-label="Facebook" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 21v-8h3l.5-4H15V7c0-1.2.4-2 2-2h2V2h-3c-3 0-5 2-5 5v2H8v4h3v8"/></svg></a>
      <a href="https://www.linkedin.com/company/133444316" aria-label="LinkedIn" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 10v7M11 17v-7m0 3c0-4 6-4 6 0v4"/><circle cx="7" cy="7" r="1" fill="currentColor"/></svg></a>
      <a href="https://www.youtube.com/@madrastrails" aria-label="YouTube" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor"/></svg></a>
    </div>
  </div>
</section>

        </div>
      </article>
    </main>
  )
}


function normalizeCustomerName(name: string): string {
  return name.trim().replace(
    /^((?:Mr|Mrs|Ms)\.?)\s+(?:(?:Mr|Mrs|Ms)\.?\s+)+/i,
    '$1 '
  )
}
