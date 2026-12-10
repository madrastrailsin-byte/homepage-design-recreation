'use client'

import { useEffect, useRef } from 'react'
import { paginateItinerary } from './paginate-itinerary'

export default function ItineraryPrintLayout({ name }: { name: string }) {
  const marker = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const source = marker.current?.closest<HTMLElement>('[data-itinerary-source]')
    if (!source) return
    const privatePrint = window.location.pathname.replace(/\/$/, '').endsWith('/print')
    const previousTitle = document.title
    if (privatePrint) document.title = name

    let disposed = false
    let generation = 0
    let layout: HTMLElement | undefined
    let pending: Promise<void>
    const button = document.querySelector<HTMLButtonElement>('[data-itinerary-print-button]')

    function prepare() {
      const current = ++generation
      const images = Array.from(source!.querySelectorAll('img'))
      if (button) button.disabled = true
      pending = Promise.all([
        document.fonts.ready,
        ...images.map(image => image.decode().catch(() => undefined)),
      ]).then(() => {
        if (disposed || current !== generation) return
        const next = paginateItinerary(source!)
        layout?.remove()
        layout = next
      }).finally(() => {
        if (button && current === generation) button.disabled = false
      })
    }

    function beforePrint() {
      if (privatePrint) document.title = name
    }

    async function print() {
      await pending
      if (!disposed) window.print()
    }

    // The local pricing review can update the existing document in place.
    const observer = new MutationObserver(prepare)
    observer.observe(source, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['src'] })
    prepare()
    button?.addEventListener('click', print)
    window.addEventListener('beforeprint', beforePrint)
    return () => {
      disposed = true
      observer.disconnect()
      layout?.remove()
      button?.removeEventListener('click', print)
      window.removeEventListener('beforeprint', beforePrint)
      if (privatePrint) document.title = previousTitle
    }
  }, [name])

  return <span ref={marker} hidden />
}
