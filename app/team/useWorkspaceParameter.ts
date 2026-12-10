'use client'

import { useSearchParams } from 'next/navigation'

export function useWorkspaceParameter(name: string) {
  const value = useSearchParams().get(name)
  function setValue(next: string | null) {
    const url = new URL(window.location.href)
    if (next === null) url.searchParams.delete(name)
    else url.searchParams.set(name, next)
    if (url.href !== window.location.href) window.history.pushState(null, '', url)
  }
  return [value, setValue] as const
}
