'use client'

import styles from './PackageOptionsLayout.module.css'
import { useRef, useState, useEffect } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase/browser'

export default function HotelPhotoUpload({ quoteId, imageUrl, onChange }: {
  quoteId: string
  imageUrl: string
  onChange: (url: string) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef(onChange)
  const mounted = useRef(true)
  latest.current = onChange

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  async function upload(file: File) {
    const extensions: Record<string, string> = {
      'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'
    }
    if (!extensions[file.type] || file.size > 5000000) {
      setMessage('Use JPG, PNG or WebP under 5 MB.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const supabase = createSupabaseBrowserClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Please sign in again.')
      const path = `${user.id}/${quoteId}/${crypto.randomUUID()}.${extensions[file.type]}`
      const bucket = supabase.storage.from('itinerary-covers')
      const { error } = await bucket.upload(path, file)
      if (error) throw error
      if (mounted.current) await latest.current(bucket.getPublicUrl(path).data.publicUrl)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Upload failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={styles.photo}>
      {imageUrl ? <img src={imageUrl} alt="Hotel photograph" /> : <span className={styles.photoPlaceholder}>No photo</span>}
      <input ref={input} type="file" hidden
        accept="image/jpeg,image/png,image/webp"
        onChange={event => {
          const file = event.target.files?.[0]
          if (file) void upload(file)
          event.target.value = ''
        }} />
      <div className={styles.photoActions}>
        <button type="button" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'Uploading…' : imageUrl ? 'Replace photo' : 'Add photo'}
        </button>
        {imageUrl && <button type="button" disabled={busy} onClick={async () => {
          try { await latest.current('') }
          catch { setMessage('Unable to save removal.') }
        }}>Remove photo</button>}
      </div>
      {message && <span role="alert">{message}</span>}
    </div>
  )
}
