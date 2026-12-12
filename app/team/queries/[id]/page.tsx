import { notFound, redirect } from 'next/navigation'
import { createSupabaseSessionClient } from '../../../../lib/supabase/session'
import NewCustomerQueryForm from '../new/NewCustomerQueryForm'

export default async function CustomerDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createSupabaseSessionClient()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error || !user) redirect('/team/login')

  const { data: member } = await supabase
    .from('team_members')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle()

  if (!member) redirect('/team/login')

  const { data: query } = await supabase
    .from('team_queries')
    .select('id, customer_name, phone, email, destination, travel_date, number_of_days, hotel_category, infants, children, adults, seniors, child_ages, trip_type')
    .eq('id', id)
    .maybeSingle()

  if (!query) notFound()

  return <NewCustomerQueryForm initialQuery={query} />
}
