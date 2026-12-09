import { notFound, redirect } from 'next/navigation'
import { createSupabaseSessionClient } from '@/lib/supabase/session'
import AuditDocument from './AuditDocument'

export default async function Page() {
  const supabase = await createSupabaseSessionClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/team/login')
  const { data: authorized } = await supabase.rpc('is_team_admin')
  if (authorized !== true) notFound()
  return <AuditDocument />
}
