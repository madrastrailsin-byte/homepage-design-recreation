'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'

import { useRouter } from 'next/navigation'
import { LockKeyhole, Eye, EyeOff, X } from 'lucide-react'
import { createSupabaseBrowserClient } from '../../lib/supabase/browser'
import styles from './team-access.module.css'

export default function TeamAccessPopover() {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)
  const [open, setOpen] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)

  function close() {
    setOpen(false)
    setPassword('')
    setVisible(false)
    setError('')
  }

  useEffect(() => setMounted(true), [])

  useEffect(() => {
    if (!open) return
    input.current?.focus()

    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close()
    }

    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close()
        trigger.current?.focus()
      }
    }

    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)

    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    setLoading(true)
    setError('')

    try {
      const accounts: Record<string, string> = {
        admin: 'admin@team.madrastrails.in',
        sree: 'sree@team.madrastrails.in',
        subi: 'subi@team.madrastrails.in',
      }

      const email = accounts[username.trim().toLowerCase()]
      if (!email || !Object.hasOwn(accounts, username.trim().toLowerCase())) {
        setError('Invalid username or password.')
        return
      }

      const supabase = createSupabaseBrowserClient()
      const result = await supabase.auth.signInWithPassword({ email, password })

      if (result.error) {
        setError('Invalid username or password.')
        return
      }

      router.replace('/team')
      router.refresh()
    } catch {
      setError('Unable to sign in. Try again.')
    } finally {
      setLoading(false)
    }
  }

  if (!mounted) return null

  return (
    <div ref={root} className={styles.root}>
      {open && (
        <form id="team-access-popover" className={styles.panel}
          onSubmit={signIn} aria-label="Team access">

          <div className={styles.header}>
            <span>Team Access</span>
            <button type="button" aria-label="Close" onClick={close}>
              <X size={12} />
            </button>
          </div>

          <input ref={input} aria-label="Username"
            placeholder="Username" autoComplete="username"
            value={username} required
            onChange={e => setUsername(e.target.value)} />

          <div className={styles.password}>
            <input aria-label="Password" placeholder="Password"
              autoComplete="current-password"
              type={visible ? 'text' : 'password'}
              value={password} required
              onChange={e => setPassword(e.target.value)} />

            <button type="button"
              aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => setVisible(!visible)}>
              {visible ? <Eye size={12} /> : <EyeOff size={12} />}
            </button>
          </div>

          {error && <p role="alert" className={styles.error}>{error}</p>}

          <button className={styles.submit} disabled={loading} type="submit">
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      )}

      <button ref={trigger} type="button"
        className={styles.lock}
        aria-label="Team access"
        aria-expanded={open}
        aria-controls={open ? 'team-access-popover' : undefined}
        onClick={() => open ? close() : setOpen(true)}>
        <LockKeyhole size={13} strokeWidth={1.4} />
      </button>
    </div>
  )
}
