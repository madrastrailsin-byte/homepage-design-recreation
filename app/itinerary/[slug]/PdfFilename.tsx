'use client'

import { useEffect } from 'react'

export default function PdfFilename({ name }: { name: string }) {
  useEffect(() => {
    if (!window.location.pathname.replace(/\/$/, '').endsWith('/print')) return
    const previous = document.title
    const applyTitle = () => { document.title = name }
    applyTitle()
    window.addEventListener('beforeprint', applyTitle)
    return () => {
      window.removeEventListener('beforeprint', applyTitle)
      document.title = previous
    }
  }, [name])

  return <span hidden data-pdf-filename={name} />
}
