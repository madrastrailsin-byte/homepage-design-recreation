'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import '@fontsource/playfair-display/latin-500-italic.css'
import googleQr from './madrastrails-google-qr.png'
import baseStyles from './story-carousel.module.css'
import mobileStyles from './story-mobile.module.css'

const styles = Object.fromEntries(
  Object.entries(baseStyles).map(([key, value]) => [
    key, [value, mobileStyles[key]].filter(Boolean).join(' ')
  ])
)

const emptyArtwork = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

const profiles = [
  {
    name: 'Gideon',
    role: 'Founder',
    bio: "As the founder of MadrasTrails, Gideon shapes the brand's vision, business direction and travel philosophy, creating experiences that go beyond conventional tourism.",
    note: 'Brand Vision & Experience Design',
    theme: 'purple',
    landmark: 'alps',
  },
  {
    name: 'Geetha',
    role: 'Co-founder & Managing Director',
    bio: "As co-founder and managing director, Geetha oversees financial planning, investments, strategic decisions and the sustainable growth of MadrasTrails.",
    note: 'Finance & Business Growth',
    theme: 'coral',
    landmark: 'kyoto',
  },
  {
    name: 'Sree',
    role: 'Head of Customer Partnerships',
    bio: "Sree works closely with customers, understands their travel preferences and helps turn their requirements into personalised itineraries.",
    note: 'Customer Relationships & Travel Planning',
    theme: 'gold',
    landmark: 'rome',
  },
  {
    name: 'Subi',
    role: 'Head of Operations & Strategy',
    bio: "Subi coordinates with travel partners and suppliers, manages itinerary arrangements and ensures smooth execution of customers' journeys.",
    note: 'Travel Coordination & Execution',
    theme: 'emerald',
    landmark: 'giza',
  },
] as const

const art = '/images/our-story/editorial'

function DisplayType({ children, opening = false }: { children: string; opening?: boolean }) {
  return (
    <svg className={styles.display} viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
      <text x="3" y="96" textLength={opening ? 985 : 994} lengthAdjust="spacingAndGlyphs">{children.toUpperCase()}</text>
    </svg>
  )
}

function ProfileName({ name, active }: { name: string; active: boolean }) {
  const word = name.toUpperCase()

  return (
    <div className={styles.display} aria-hidden="true">
      <svg className={styles.profileName} viewBox="0 0 1000 100" preserveAspectRatio="none">
        <text x="3" y="96" textLength="994" lengthAdjust="spacingAndGlyphs">{word}</text>
      </svg>
      {active && ['upper', 'lower'].map(band => (
        <svg
          key={band}
          className={styles.nameGlitch}
          data-band={band}
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
        >
          <text x="3" y="96" textLength="994" lengthAdjust="spacingAndGlyphs">{word}</text>
        </svg>
      ))}
    </div>
  )
}

export default function StoryCarouselMobile() {
  const [active, setActive] = useState(0)
  const [hasOpenedProfiles, setHasOpenedProfiles] = useState(false)
  const [direction, setDirection] = useState<'forward' | 'backward' | null>(null)
  const firstProfileHeading = useRef<HTMLHeadingElement>(null)
  const previousButton = useRef<HTMLButtonElement>(null)
  const nextButton = useRef<HTMLButtonElement>(null)
  const previous = profiles[active - 2]
  const next = profiles[active]
  const meetButton = useRef<HTMLButtonElement>(null)
  const focusCover = useRef(false)
  const focusFirstProfile = useRef(false)
  const touchStart = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (active === 0 && focusCover.current) {
      meetButton.current?.focus({ preventScroll: true })
      focusCover.current = false
    }
    if (active === 1 && focusFirstProfile.current) {
      firstProfileHeading.current?.focus({ preventScroll: true })
      focusFirstProfile.current = false
    }
  }, [active])

  function turnChapter(step: -1 | 1) {
    const target = active + step
    if (target < 0 || target > profiles.length) return
    if (target === 0) {
      focusCover.current = document.activeElement === previousButton.current
      setDirection(null)
      setActive(0)
      return
    }

    if (target === profiles.length && document.activeElement === nextButton.current) {
      previousButton.current?.focus({ preventScroll: true })
    }
    setDirection(step === 1 ? 'forward' : 'backward')
    setActive(target)
  }

  return (
    <main className={styles.page}>
      <div
        className={styles.stage}
        data-opening={active === 0}
        aria-label="Our Story chapters"
        data-turn={direction ?? undefined}
        onPointerMove={event => {
          if (event.pointerType !== 'mouse') return
          const bounds = event.currentTarget.getBoundingClientRect()
          event.currentTarget.style.setProperty('--drift', String((event.clientX - bounds.left) / bounds.width - 0.5))
        }}
        onPointerLeave={event => event.currentTarget.style.setProperty('--drift', '0')}
      >
        <header className={styles.header}>
          <Link href="/" className={styles.wordmark}>MadrasTrails</Link>
          <span className={styles.headerDivider} aria-hidden="true" />
          <button type="button" onClick={() => {
            setDirection(null)
            setActive(0)
          }} className={styles.storyLink}>Our Story</button>
          <Link href="/" className={`${styles.approvedHome} mt-ui`}>
            <span aria-hidden="true">←</span>
            <span>Home</span>
          </Link>
        </header>

        <div
          className={styles.panels}
          style={{ transform: `translate3d(-${active * 100}%,0,0)` }}
          onTouchStart={event => {
            touchStart.current = {
              x: event.touches[0].clientX,
              y: event.touches[0].clientY
            }
          }}
          onTouchCancel={() => { touchStart.current = null }}
          onTouchEnd={event => {
            const start = touchStart.current
            touchStart.current = null
            if (!start || active === 0 || !event.changedTouches.length) return
            const dx = event.changedTouches[0].clientX - start.x
            const dy = event.changedTouches[0].clientY - start.y
            if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return
            turnChapter(dx < 0 ? 1 : -1)
          }}
        >
          <section className={`${styles.panel} ${styles.opening}`} data-active={active === 0} aria-hidden={active !== 0}>
            <div className={styles.artboard}>
              <DisplayType opening>Our Story</DisplayType>
              <div className={styles.stationDepth} aria-hidden="true">
                <img className={styles.station} src={`${art}/chennai.webp`} alt="" draggable={false} />
              </div>
              <div className={styles.openingShade} />
              <h1 className={styles.srOnly}>Our Story</h1>
              <div className={styles.openingIntro}>
                <div className={mobileStyles.coverLead}>
                  <p className={styles.openingLead}>
                    <span>Every journey begins with someone who</span>
                    <strong>believes.</strong>
                  </p>
                  <a
                    className={mobileStyles.coverQr}
                    href={googleQr.src}
                    target="_blank"
                    rel="noreferrer"
                    tabIndex={active === 0 ? 0 : -1}
                    aria-label="Open the full-size MadrasTrails Google QR code in a new tab"
                  >
                    <img
                      src={googleQr.src}
                      width={googleQr.width}
                      height={googleQr.height}
                      alt=""
                      draggable={false}
                    />
                    <span className={mobileStyles.coverQrCaption}>Find us on Google</span>
                  </a>
                </div>
                <p className={styles.openingMotto}>
                  A small beginning. <span>A world to explore.</span>
                </p>

                <p className={styles.openingSummary}>
                  MadrasTrails was born from a dream, a little uncertainty, and one unwavering belief that something beautiful could begin.
                </p>
              </div>
              <div className={styles.openingAside}>
                <p className={styles.openingDate}><span>ESTD.</span> 2026</p>
                <p className={styles.openingStatement}>
                  She saw what,<br />
                  <span>he couldn’t</span><br />
                  <span>yet see.</span>
                </p>
              </div>
              <button ref={meetButton} type="button" className={styles.meet} tabIndex={active === 0 ? 0 : -1} onClick={() => {
                focusFirstProfile.current = true
                setHasOpenedProfiles(true)
                setActive(1)
              }}>
                <svg className={styles.meetArrow} viewBox="0 0 64 38" aria-hidden="true" focusable="false">
                  <path fill="currentColor" fillRule="evenodd" d="M1 13.4 11 12.8 4 11.7 17 11.9 30 13.1 47 16.3 38 5.3 37 3.4 42 6.6 37.4 1.4 41 .8 48 5.6 57 13.7 63 19.5 63.4 21.2 55 27 46 33.2 38 37 36.9 36.8 44 28.2 47.7 24.2 35 24.8 19 26.1 6 30 14 26.4 3 28.1 17 23.5 4 25.1 11 22.6 3 23 8 21.5 1.7 21.1 14.5 18.8 1 18.8 7.2 16.8.8 16.2 10.1 14.6ZM9 13.7l18 1.7-10-.4Zm4 11.1 23-3.1-10 2.1Zm27-21 9.4 10.5-4.9-6.7Zm-.4 31.1 13-11.1-4.4 5Z" />
                  <path fill="currentColor" opacity=".55" d="m4 11 13 .4-8 .3Zm.3 14.9 11-2.2-7 2.3Zm2.7 4.2 13-4.1-6.3 2.6ZM38 4l7 8-3.2-2.7Zm-.7 31.7 7.6-8.3-4 5.2Z" />
                </svg>
                <span>Behind the Trails</span>
              </button>
            </div>
          </section>

          {profiles.map(({ name, role, bio, note, theme, landmark }, index) => {
            const [noteLead, ...noteWords] = note.split(' ')
            return (
              <section
                key={name}
                className={`${styles.panel} ${styles[theme]}`}
                data-active={active === index + 1}
                aria-hidden={active !== index + 1}
                aria-label={name}
              >
                <div className={styles.artboard}>
                  <div className={styles.copy}>
                    <h2
                      ref={index === 0 ? firstProfileHeading : undefined}
                      tabIndex={-1}
                      className={styles.srOnly}
                    >
                      {name}
                    </h2>
                    <p className={styles.role}>{role}</p>
                    <p className={styles.bio}>{bio}</p>
                  </div>
                  <ProfileName name={name} active={active === index + 1} />
                  <div className={mobileStyles.portraitScene}>
                    <p className={mobileStyles.portraitNote}>
                      <span>{noteLead}</span>{' '}{noteWords.join(' ')}
                    </p>
                    <img
                      className={styles.figure}
                      src={hasOpenedProfiles ? `${art}/${name.toLowerCase()}-silhouette-cutout-mobile.webp` : emptyArtwork}
                      alt=""
                      draggable={false}
                    />
                  </div>
                  <img
                    className={styles.landmark}
                    src={hasOpenedProfiles ? `${art}/${landmark}.webp` : emptyArtwork}
                    alt=""
                    draggable={false}
                  />
                  <div className={styles.ground} />
                </div>
              </section>
            )
          })}
        </div>

        {active > 0 && (
          <nav className={mobileStyles.profileNav} aria-label="Team chapters">
            <button
              ref={previousButton}
              className={mobileStyles.chapterPrevious}
              type="button"
              aria-label={`Previous chapter, ${previous?.name ?? 'Our Story'}`}
              onClick={() => turnChapter(-1)}
            >
              <span aria-hidden="true">←</span>
            </button>
            {next && (
              <button
                ref={nextButton}
                className={`${mobileStyles.chapterNext} ${styles[next.theme]}`}
                type="button"
                onClick={() => turnChapter(1)}
              >
                <span className={mobileStyles.previewArt} aria-hidden="true">
                  <img src={`${art}/${next.landmark}.webp`} alt="" draggable={false} />
                  <img src={`${art}/${next.name.toLowerCase()}-silhouette-cutout-mobile.webp`} alt="" draggable={false} />
                </span>
                <span className={mobileStyles.previewCopy}>

                  <span className={mobileStyles.chapterName}>
                    {next.name}
                  </span>
                </span>
              </button>
            )}
          </nav>
        )}

        <span className={styles.srOnly} aria-live="polite" aria-atomic="true">
          {profiles[active - 1]?.name ?? 'Our Story'}
        </span>
      </div>
    </main>
  )
}
