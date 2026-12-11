begin;

create table public.team_agreed_financial_summary (
  query_id uuid primary key references public.team_queries(id) on delete restrict,
  agreed_paise bigint not null check (agreed_paise > 0),
  expense_paise bigint not null check (expense_paise >= 0),
  provision_paise bigint not null check (provision_paise >= 0),
  source text not null check (length(trim(source)) > 0),
  recorded_at timestamptz not null default now()
);

alter table public.team_agreed_financial_summary enable row level security;
revoke all on public.team_agreed_financial_summary from public, anon, authenticated, service_role;

do $$
declare
  inserted integer;
begin
  insert into public.team_agreed_financial_summary
    (query_id, agreed_paise, expense_paise, provision_paise, source)
  select q.id, s.agreed, s.expense, s.provision, 'Agreed CRM financial summary, 11 December 2026'
  from (values
    ('MT-2026-0005','Balaji',21883100,17865000,1042052),
    ('MT-2026-0001','Narasimhan',23681500,18382000,1549200),
    ('MT-2026-0003','Ramanathan',78934700,68300000,634800)
  ) s(reference, customer, agreed, expense, provision)
  join public.team_queries q on q.reference = s.reference
    and q.customer_name ~* ('\m' || s.customer || '\M')
  where not q.is_test and q.status = 'Confirmed';
  get diagnostics inserted = row_count;
  if inserted <> 3 then
    raise exception 'Agreed summary booking identities could not be verified';
  end if;
end;
$$;

create function public.get_team_agreed_financial_summary()
returns table (
  booking_reference text, customer text,
  agreed_paise bigint, expense_paise bigint, provision_paise bigint,
  collected_paise bigint, paid_paise bigint,
  gst_collected_paise bigint, tcs_collected_paise bigint,
  cash_paise bigint, upi_paise bigint, bank_paise bigint
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_team_admin(), false) then
    raise exception 'Finance administrator access required' using errcode = '42501';
  end if;
  return query
  select q.reference, q.customer_name,
    s.agreed_paise, s.expense_paise, s.provision_paise,
    coalesce(c.collected,0), coalesce(p.paid,0), c.gst, c.tcs,
    coalesce(c.cash,0), coalesce(c.upi,0), coalesce(c.bank,0)
  from public.team_agreed_financial_summary s
  join public.team_queries q on q.id = s.query_id
  cross join lateral (
    select (sum(r.amount)*100)::bigint as collected,
      case when count(*) = count(r.gst_collected) then (sum(r.gst_collected)*100)::bigint end as gst,
      case when count(*) = count(r.tcs_collected) then (sum(r.tcs_collected)*100)::bigint end as tcs,
      (sum(r.amount) filter (where lower(r.payment_mode) = 'cash')*100)::bigint as cash,
      (sum(r.amount) filter (where lower(r.payment_mode) = 'upi')*100)::bigint as upi,
      (sum(r.amount) filter (where lower(r.payment_mode) = 'bank transfer')*100)::bigint as bank
    from public.team_collections r where r.query_id = q.id
  ) c
  cross join lateral (
    select (sum(r.amount)*100)::bigint as paid
    from public.team_payments r where r.query_id = q.id
  ) p
  order by q.reference;
end;
$$;

revoke execute on function public.get_team_agreed_financial_summary() from public, anon, authenticated, service_role;
grant execute on function public.get_team_agreed_financial_summary() to authenticated;
notify pgrst, 'reload schema';

commit;
