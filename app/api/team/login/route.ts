import { NextResponse } from 'next/server'
import { createSupabaseSessionClient } from '@/lib/supabase/session'
import { publicRequestAllowed } from '@/lib/team/serverRequestLimits'

const accounts: Record<string, string> = {
        admin: 'admin@team.madrastrails.in',
        sree: 'sree@team.madrastrails.in',
        subi: 'subi@team.madrastrails.in',
      }

export async function POST(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 415 })
  }
  const origin = request.headers.get('origin')
  if (origin) {
    const url = new URL(request.url)
    const host = request.headers.get('host') || url.host
    const forwardedProtocol = request.headers.get('x-forwarded-proto')
    const protocol = forwardedProtocol === 'https' || forwardedProtocol === 'http'
      ? forwardedProtocol : url.protocol.slice(0, -1)
    if (origin !== `${protocol}://${host}`) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 403 })
    }
  }
  if (!await publicRequestAllowed('login', request.headers)) {
    return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, { status: 429 })
  }
  const input: unknown = await request.json().catch(() => null)
  if (!input || typeof input !== 'object' || !('username' in input) || !('password' in input) ||
      typeof input.username !== 'string' || typeof input.password !== 'string' ||
      input.username.length > 80 || !input.password || input.password.length > 1024) {
    return NextResponse.json({ error: 'Invalid username or password.' }, { status: 400 })
  }
  const username = input.username.trim().toLowerCase()
  if (!Object.hasOwn(accounts, username)) {
    return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 })
  }
  const supabase = await createSupabaseSessionClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email: accounts[username], password: input.password })
  if (error || !data.user) return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 })
  const { data: member } = await supabase.from('team_members').select('user_id').eq('user_id', data.user.id).maybeSingle()
  if (!member) {
    await supabase.auth.signOut({ scope: 'local' })
    return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 })
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}
