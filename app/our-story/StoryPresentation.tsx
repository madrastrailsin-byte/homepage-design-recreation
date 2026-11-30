'use client'

import { useSyncExternalStore } from 'react'
import StoryCarousel from './preview/StoryCarousel'
import StoryCarouselMobile from './preview/StoryCarouselMobile'

const query = '(max-width: 520px)'

function subscribe(callback: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

export default function StoryPresentation() {
  const mobile = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false
  )

  return mobile ? <StoryCarouselMobile /> : <StoryCarousel />
}
