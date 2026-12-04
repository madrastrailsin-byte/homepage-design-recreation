import 'server-only'

import { createHmac } from 'node:crypto'
import { getSupabaseAdmin } from '@/lib/supabase/server'

export async function publicRequestAllowed(scope: 'login' | 'enquiry', headers: Headers) {
  const db = getSupabaseAdmin()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!db || !key) return false

  const address = (headers.get('x-vercel-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  const subject = createHmac('sha256', key).update(address).digest('hex')
  const { data, error } = await db.rpc('consume_team_request_limit', { p_scope: scope, p_subject: subject })
  return !error && data === true
}
