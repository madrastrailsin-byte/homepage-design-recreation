import type { Metadata } from 'next'
import StoryPresentation from './StoryPresentation'

export const metadata: Metadata = {
  title: 'Our Story | MadrasTrails',
  description: 'Discover the people behind MadrasTrails.',
}

export default function OurStory() {
  return <StoryPresentation />
}
