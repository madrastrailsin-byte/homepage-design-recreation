import { notFound, redirect } from 'next/navigation'
import { createSupabaseSessionClient } from '@/lib/supabase/session'
import ReceiptClient from './ReceiptClient'

export default async function ReceiptPage() {
  const supabase = await createSupabaseSessionClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/team/login')

  const { data: authorized } = await supabase.rpc('is_team_admin')
  if (authorized !== true) notFound()
  return <ReceiptClient />
}
