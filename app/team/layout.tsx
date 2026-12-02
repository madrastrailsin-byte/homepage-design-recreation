import type { ReactNode } from 'react'
import './team.css'
import { Outfit } from 'next/font/google'

const teamOutfit = Outfit({
  subsets: ['latin'],
  weight: ['300', '400', '500'],
  variable: '--font-team-outfit',
  display: 'swap'
})

export default function TeamLayout({
  children,
}: {
  children: ReactNode
}) {
  return <div className={`team-workspace ${teamOutfit.variable}`}>{children}</div>
}
