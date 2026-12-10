'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef } from 'react'

export default function ReturnToDashboard({ beforeLeave, className }: {
  beforeLeave?: () => Promise<boolean>
  className?: string
}) {
  const router = useRouter()
  const leaving = useRef(false)

  return <Link href="/team" className={className ?? 'text-sm text-[#777771]'}
    onNavigate={beforeLeave ? async event => {
      event.preventDefault()
      if (leaving.current) return
      leaving.current = true
      try {
        if (await beforeLeave()) router.push('/team')
      } finally {
        leaving.current = false
      }
    } : undefined}>
    ← Return to Dashboard
  </Link>
}
