'use client'

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Menu, X } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import JourneyTransitionLink from './JourneyTransitionLink'
import { useTheme } from '@/components/theme/ThemeProvider'
import { THEME_SWITCHING_ENABLED } from '@/lib/theme-config'

const navItems = [
  { label: 'Destinations', href: '/destinations' },
  { label: 'Experiences', href: '/experiences' },
  { label: 'Services', href: '/services' },
  { label: 'Our Story', href: '/our-story' },
  { label: 'Contact', href: '/contact' },
]

import TeamAccessPopover from '../app/team/TeamAccessPopover'

export default function Navigation({ isHome = false }: { isHome?: boolean }) {
  const [isOpen, setIsOpen] = useState(false)

  const [isPhone, setIsPhone] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 520px)')
    const update = () => setIsPhone(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (!isHome || !isPhone || !isOpen) return

    const dismiss = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest(
        '.mt-home-nav [data-mt-mobile-menu], .mt-home-nav button[aria-expanded]'
      )) return
      setIsOpen(false)
    }

    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [isHome, isPhone, isOpen])


  const { theme, toggleTheme } = useTheme()
  const [isScrolled, setIsScrolled] = useState(false)
  const [logoPulse, setLogoPulse] = useState(false)
  const [themeChangeCount, setThemeChangeCount] = useState(0)
  const [navFrostPulse, setNavFrostPulse] = useState(0)
  const pathname = usePathname()
  const prefersReducedMotion = useReducedMotion()

  useEffect(() => {
    const onSeal = () => {
      setLogoPulse(true)
      window.setTimeout(() => setLogoPulse(false), 2900)
    }
    window.addEventListener('royal-seal-finished', onSeal)
    return () => window.removeEventListener('royal-seal-finished', onSeal)
  }, [])

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 18)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])


  const active = (href: string) =>
    !isHome && (pathname === href || pathname.startsWith(`${href}/`))

  const handleThemeToggle = () => {
    setThemeChangeCount((count) => count + 1)
    toggleTheme()
  }

  return (
    <nav
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        event.currentTarget.style.setProperty('--nav-glow-x', `${event.clientX - rect.left}px`)
        event.currentTarget.style.setProperty('--nav-glow-y', `${event.clientY - rect.top}px`)
      }}
      onPointerDown={(event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        event.currentTarget.style.setProperty('--nav-frost-x', `${event.clientX - rect.left}px`)
        event.currentTarget.style.setProperty('--nav-frost-y', `${event.clientY - rect.top}px`)
        setNavFrostPulse((pulse) => pulse + 1)
      }}
      className={`${isHome ? 'mt-home-nav overflow-visible border-0 bg-transparent shadow-none backdrop-blur-none' : 'mt-premium-nav overflow-hidden border-b backdrop-blur-2xl'} group/nav ${isHome ? 'absolute' : 'fixed'} inset-x-0 top-0 z-50 transition-all duration-500 ${
        isHome ? '' : isScrolled
          ? 'mt-nav-scrolled border-white/10 bg-[#061519]/95 shadow-[0_18px_56px_rgba(0,0,0,0.34)]'
          : 'border-white/10 bg-[#061519]/88'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 hidden opacity-0 transition-opacity duration-500 md:block md:group-hover/nav:opacity-100"
        style={{
          background:
            'radial-gradient(160px circle at var(--nav-glow-x, 50%) var(--nav-glow-y, 50%), rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.055) 34%, transparent 72%)',
        }}
      />

      {navFrostPulse > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-[1] -translate-x-1/2 -translate-y-1/2"
          style={{
            left: 'var(--nav-frost-x, 50%)',
            top: 'var(--nav-frost-y, 50%)',
          }}
        >
          <motion.div
            key={navFrostPulse}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.62 }}
            animate={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: [0, 0.72, 0], scale: [0.62, 1.18, 1.55] }
            }
            transition={{ duration: prefersReducedMotion ? 0 : 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="h-44 w-44 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.15) 30%, rgba(255,255,255,0.055) 54%, transparent 75%)',
              filter: 'blur(8px)',
            }}
          />
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-px bg-gradient-to-r from-transparent via-[var(--mt-border-strong)] to-transparent" />
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-px bg-gradient-to-r from-transparent via-[var(--mt-nav-text-active)]/35 to-transparent transition-opacity duration-500 ${isScrolled ? 'opacity-100' : 'opacity-35'}`} />

      <div className="relative z-10 mx-auto flex w-full max-w-[92rem] items-center justify-between px-4 py-1.5 sm:px-5 md:px-8 md:py-[11px] lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <motion.a
          href="/"
          aria-label="MadrasTrails homepage"
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          whileHover={prefersReducedMotion ? undefined : { scale: 1.018, y: -1 }}
          className={`group relative inline-flex items-center justify-self-start transition-all duration-500 ${logoPulse ? 'mt-logo-receipt' : ''}`}
        >

          <span className="relative inline-flex h-9 w-[168px] shrink-0 items-center overflow-visible sm:h-10 sm:w-[188px] md:h-11 md:w-[210px]">
  {theme === 'signature' ? (
    <Image
      src="/images/brand/madrastrails-home-logo.png"
      alt="MadrasTrails"
      width={245}
      height={44}
      priority
      className="absolute left-0 top-[calc(50%+2px)] w-[205px] max-w-none -translate-y-1/2 object-contain brightness-[1.15] saturate-[1.08] sm:w-[225px] md:w-[245px]"
    />
  ) : null}
</span>
        {isHome && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[calc(100%+32px)] top-0 text-[12px] font-semibold leading-none text-[#F0CD65]"
            >
              ™
            </span>
          )}
          </motion.a>

        <motion.div
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.72, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
          className="hidden items-center justify-center gap-5 xl:gap-6 lg:flex"
        >
          {navItems.map((item, index) => (
            <div key={item.href} className="flex items-center">
              <Link
                href={item.href}
                className={`mt-nav-link mt-ui relative isolate px-2 py-0 text-[12px] font-medium tracking-[0.16em] transition-colors duration-300 ${
                  active(item.href)
                    ? 'text-[var(--mt-nav-text-active)]'
                    : 'text-[var(--mt-nav-text)] hover:text-[var(--mt-text-primary)]'
                }`}
              >
                {item.label}

                {active(item.href) && (
                  <motion.span
                    layoutId="nav-active-underline"
                    className="absolute inset-x-0 -bottom-0.5 h-px bg-[var(--mt-nav-text-active)]"
                    transition={{
                      type: 'spring',
                      stiffness: 420,
                      damping: 36,
                    }}
                  />
                )}
              </Link>

{index < navItems.length - 1 && (
  <span className={`mx-4 inline-block h-4 w-px ${
  isHome ? 'bg-black/70' : 'bg-[var(--mt-border-strong)]'
}`} />
)}

</div>
))}
        </motion.div>

        <div className="flex items-center gap-2 self-center justify-self-end sm:gap-3">
          {THEME_SWITCHING_ENABLED ? (
          <motion.button
  type="button"
  onClick={handleThemeToggle}
  aria-label="Switch between Signature and Classic modes"
  title="Change MadrasTrails viewing mode"
  whileHover={{ y: -1 }}
  whileTap={{ scale: 0.98 }}
  className={`group relative flex h-[30px] w-[86px] overflow-hidden rounded-full border backdrop-blur-xl transition-all duration-700 sm:h-[32px] sm:w-[98px] md:w-[112px] ${
    theme === 'signature'
      ? 'border-[var(--mt-border-strong)]'
      : 'border-[var(--mt-border-strong)]'
  }`}
>
  <motion.div
    key={`${theme}-${themeChangeCount}`}
    initial={themeChangeCount > 0 ? { opacity: 0, scale: 1.08 } : false}
    animate={{ opacity: 1, scale: 1 }}
    transition={{ duration: 0.6 }}
    className={`absolute inset-0`}
  >
    <Image
  src={
    theme === 'signature'
      ? '/images/theme/signature-mode.webp'
      : '/images/theme/classic-mode.webp'
  }
  alt=""
  fill
  sizes="(max-width: 639px) 86px, (max-width: 767px) 98px, 112px"
  priority
  className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.06]"
/>

    <div className="absolute inset-0 bg-black/45" />
  </motion.div>

  <span className={`relative z-10 flex h-full w-full items-center justify-center pt-[1px] text-[7px] tracking-[0.18em] leading-none text-white sm:text-[8px] sm:tracking-[0.22em] md:text-[9px] md:tracking-[0.26em]`}>
    {theme === 'signature' ? 'SIGNATURE' : 'CLASSIC'}
  </span>
</motion.button>
          ) : null}
          <JourneyTransitionLink
            href="/plan"
            className="mt-nav-plan-cta group mt-ui relative hidden items-center gap-3 overflow-hidden rounded-full border border-[var(--mt-border-strong)] bg-[var(--mt-accent)] px-5 py-2 text-[11px] tracking-[0.12em] text-[var(--mt-accent-contrast)] shadow-[var(--mt-shadow-soft)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[var(--mt-shadow-elevated)] md:inline-flex"
          >
            <span className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-18deg] bg-white/34 opacity-0 blur-sm transition-all duration-700 group-hover:left-[115%] group-hover:opacity-100" />
            <span className="relative z-10 leading-none">Plan Your Journey</span>
            <span className="relative z-10 leading-none transition-transform duration-300 group-hover:translate-x-1.5">→</span>
          </JourneyTransitionLink>
          {isHome && <TeamAccessPopover />}
        {THEME_SWITCHING_ENABLED ? (
        /* Preload both theme thumbnails */
<div className="pointer-events-none absolute h-0 w-0 overflow-hidden opacity-0" aria-hidden="true">
  <Image
    src="/images/theme/signature-mode.webp"
    alt=""
    width={112}
    height={32}
    loading="eager"
    fetchPriority="high"
  />
  <Image
    src="/images/theme/classic-mode.webp"
    alt=""
    width={112}
    height={32}
    loading="eager"
    fetchPriority="high"
  />
</div>
        ) : null}
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            className={`flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-xl transition-all duration-300 lg:hidden ${
              theme === 'classic'
                ? 'border-[#0A282D]/18 bg-[#F5E7CF]/82 text-[#0A282D] hover:border-[#9A6A28]/55 hover:text-[#9A6A28]'
                : 'border-white/12 bg-white/[0.04] text-white hover:border-[#D4AF37]/40 hover:text-[#D4AF37]'
            }`}
            aria-label={isOpen ? 'Close menu' : 'Menu'}
            aria-expanded={isOpen}
          >
            {isOpen ? <X size={22} /> : <Menu size={23} />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] }}
            data-mt-mobile-menu="true"
            className="border-t border-[var(--mt-border)] bg-[var(--mt-nav-bg)] backdrop-blur-2xl lg:hidden"
          >
            <div className="flex flex-col gap-1 px-5 py-5">
              {navItems.map((item) => (
  <Link
    key={item.href}
    href={item.href}
    onClick={() => setIsOpen(false)}
    className={`mt-nav-link mt-ui flex items-center justify-between rounded-xl border px-4 py-3 text-sm tracking-[0.08em] transition-all duration-300 ${active(item.href) ? 'border-[var(--mt-border-strong)] bg-[color:var(--mt-accent)/0.10] text-[var(--mt-nav-text-active)]' : 'border-transparent text-[var(--mt-nav-text)] hover:border-[var(--mt-border)] hover:bg-[var(--mt-surface-elevated)] hover:text-[var(--mt-text-primary)]'}`}
                >
                  {item.label}
                  <span className="text-[var(--mt-nav-text-active)] opacity-65">→</span>
                </Link>
              ))}

              <JourneyTransitionLink
                href="/plan"
                onNavigate={() => setIsOpen(false)}
                className="mt-nav-plan-cta mt-ui mt-3 flex w-full items-center justify-between rounded-xl border border-[var(--mt-border-strong)] bg-[var(--mt-accent)] px-4 py-3 text-xs tracking-[0.1em] text-[var(--mt-accent-contrast)] shadow-[var(--mt-shadow-soft)]"
              >
                Plan Your Journey <span>→</span>
              </JourneyTransitionLink>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  )
}
