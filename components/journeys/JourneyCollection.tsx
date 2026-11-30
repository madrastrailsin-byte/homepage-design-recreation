'use client'

import { useState, useRef } from 'react'
import { sampleItineraries, journeyTips, journeySeasons } from './sample-itineraries'
import Image from 'next/image'
import Link from 'next/link'
import styles from './journey-collection.module.css'

type Journey = {
  destination: string
  title: string
  duration: string
  route: string
  price: string
  image: string
}

export default function JourneyCollection({
  journeys,
}: { journeys: Journey[] }) {
  const featured = ['Greece', 'Switzerland', 'Italy', 'Japan']
  const ordered = [
    ...featured.flatMap(name => journeys.filter(j => j.destination === name)),
    ...journeys.filter(j => !featured.includes(j.destination)),
  ]

  const [active, setActive] = useState(0)
  const [search, setSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const rail = useRef<HTMLDivElement>(null)

  function selectJourney(index: number) {
    setSearchOpen(false)
    setActive(index)
    setSearch(ordered[index].destination)

    const container = rail.current
    const tile = container?.children[index]

    if (container && tile) {
      container.scrollTo({
        left: container.scrollLeft +
          tile.getBoundingClientRect().left -
          container.getBoundingClientRect().left,
        behavior: 'auto',
      })
    }
  }

  function moveRail(direction: number) {
    const container = rail.current
    if (!container) return

    container.scrollBy({
      left: direction * container.clientWidth,
      behavior: 'auto',
    })
  }
  const selected = ordered[active]
  const nights = parseInt(selected.duration, 10) - 1
  const sample = sampleItineraries[selected.destination] ?? []

  const whatsapp = 'https://wa.me/917891876918?text=' +
    encodeURIComponent(
      `Hi MadrasTrails, I'm interested in a holiday to ${selected.destination}. Please share more details.`
    )

  return (
    <section className={styles.collection}>
      <div className={styles.ambient} aria-hidden="true" />

      <div className={styles.shade} />

      <Link href="/" className={styles.home}>← HOME</Link>

      <div className={styles.editorial}>
        <p className={styles.eyebrow}>THE JOURNEY COLLECTION</p>
        <h1 className="mt-display">
          Curated Holidays<br />Across the World.
        </h1>
        <div className={styles.goldLine} />
        <p className={styles.description}>
          Handpicked journeys. Extraordinary places.<br />
          Made unmistakably yours.
        </p>
      </div>

      <aside className={styles.preview} key={`preview-${selected.destination}`}>
        <p className={styles.previewLabel}>A SAMPLE JOURNEY</p>
        <h2 className="mt-display">{selected.destination}</h2>
        <p className={styles.previewDuration}>{nights} nights · {nights + 1} days</p>

        <div className={styles.itineraryBody}>
        <div className={styles.timeline}
          >
          {sample.map((activity, index) => (
            <div key={index} className={styles.stop}>
              <span>DAY {String(index + 1).padStart(2, '0')}</span>
              <strong title={activity}>{activity}</strong>
            </div>
          ))}
        </div>

        <div className={styles.travelTips}>
          <p>BEFORE YOU TRAVEL</p>
          {(journeyTips[selected.destination] ?? []).map(tip => (
            <div key={tip}>
              <span aria-hidden="true">·</span>
              {tip}
            </div>
          ))}

          <section className={styles.bestSeason}>
            <p>BEST TIME TO TRAVEL</p>
            <strong>{journeySeasons[selected.destination]}</strong>
          </section>
        </div>
        </div>

        <div className={styles.actions}>
          <p className={styles.disclaimer}>
            Sample itinerary. Activities and inclusions subject to quotation.
          </p>
          <Link
            href={`/plan?country=${encodeURIComponent(selected.destination)}`}
            className={styles.planAction}>
            PLAN YOUR JOURNEY →
          </Link>
          <a href={whatsapp}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Enquire about ${selected.destination} on WhatsApp`}
            title={`Enquire about ${selected.destination}`}>
            <Image
              src="/images/journeys/whatsapp.svg"
              alt="WhatsApp"
              width={34}
              height={34}
              unoptimized
            />
          </a>
        </div>
      </aside>

      <div className={styles.gallery}>
        <div className={styles.controls}>
          <span>DISCOVER YOUR NEXT JOURNEY</span>

          <div className={styles.searchBox}
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setSearchOpen(false)
              }
            }}>
            <input
              placeholder="Search destination..."
              aria-label="Search destinations"
              value={search}
              onFocus={event => {
                event.currentTarget.select()
                setSearchOpen(true)
              }}
              onChange={event => {
                setSearch(event.target.value)
                setSearchOpen(true)
              }}
              onKeyDown={event => {
                if (event.key === 'Escape') setSearchOpen(false)
                if (event.key === 'Enter') {
                  const index = ordered.findIndex(j =>
                    j.destination.toLowerCase().includes(search.toLowerCase())
                  )
                  if (index >= 0) selectJourney(index)
                }
              }}
            />
            <button type="button"
              className={styles.searchToggle}
              aria-label="Show destinations"
              aria-expanded={searchOpen}
              onClick={() => {
                setSearch('')
                setSearchOpen(!searchOpen)
              }}>⌄</button>

            {searchOpen && (
              <div className={styles.searchOptions}>
                {ordered.map((j, i) => (
                  j.destination.toLowerCase().includes(search.toLowerCase()) &&
                  <button type="button"
                    key={j.destination}
                    onClick={() => selectJourney(i)}>
                    {j.destination}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className={styles.railShell}>
          <button type="button"
            className={styles.railArrow}
            aria-label="Previous destinations"
            onClick={() => moveRail(-1)}>‹</button>

          <div className={styles.tiles} ref={rail}>
            {ordered.map((j, i) => (
              <button key={j.destination}
                className={styles.tile}
                aria-pressed={active === i}
                onClick={() => selectJourney(i)}>
                <Image src={j.image} alt="" fill sizes="20vw"
                  className={styles.tilePhoto} />
                <div className={styles.tileContent}>
                  <span className={styles.nights}>
                    {parseInt(j.duration, 10) - 1} NIGHTS
                  </span>
                  <h2 className="mt-display">{j.destination}</h2>
                  <p className={styles.route}>{j.route}</p>
                  <div className={styles.price}>
                    <span>STARTING FROM</span>
                    <strong>{j.price}</strong>
                  </div>
                </div>
              </button>
            ))}
          </div>

          <button type="button"
            className={styles.railArrow}
            aria-label="Next destinations"
            onClick={() => moveRail(1)}>›</button>
        </div>

        <p className={styles.note}>
          Indicative prices per person on twin-sharing basis. Airfare, visa and applicable taxes additional.
        </p>
      </div>
    </section>
  )
}
