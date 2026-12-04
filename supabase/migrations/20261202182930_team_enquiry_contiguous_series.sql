begin;
lock table public.team_queries in access exclusive mode;
lock table public.team_shared_itineraries in share row exclusive mode;
lock table public.team_reference_counters in share row exclusive mode;

create table if not exists public.team_test_enquiry_reference_counters (
  year integer primary key,
  last_number bigint not null check (last_number > 0)
);
alter table public.team_test_enquiry_reference_counters enable row level security;
revoke all on public.team_test_enquiry_reference_counters from public, anon, authenticated, service_role;

create or replace function public.allocate_team_test_enquiry_reference(p_year integer)
returns text
language plpgsql
set search_path = ''
as $$
declare n text;
begin
  insert into public.team_test_enquiry_reference_counters (year,last_number)
  values (p_year,1)
  on conflict (year) do update
    set last_number = public.team_test_enquiry_reference_counters.last_number + 1
  returning last_number::text into n;
  return 'MT-TEST-' || p_year || '-' || lpad(n,greatest(4,length(n)),'0');
end;
$$;
revoke all on function public.allocate_team_test_enquiry_reference(integer) from public, anon, authenticated, service_role;

do $$
declare
  customer_count integer;
  first_id constant uuid := '085b1e8b-4d23-4909-8791-0d95fcfc6384';
  second_id constant uuid := 'c2d91957-7c41-4dd9-b870-965af980b3bd';
  test_id constant uuid := '1969378e-bdd0-4751-935e-c6316d2653d9';
begin
  -- Permit replay after the production repair, with no further renumbering.
  if exists (select 1 from public.team_queries where id = first_id and reference = 'MT-2026-0001')
    and exists (select 1 from public.team_queries where id = second_id and reference = 'MT-2026-0002')
    and exists (select 1 from public.team_queries where id = test_id and reference = 'MT-TEST-2026-0001') then
    return;
  end if;

  if not exists (select 1 from public.team_queries where id = first_id and reference = 'MT-2026-0007' and not is_test)
    or not exists (select 1 from public.team_queries where id = second_id and reference = 'MT-2026-0009' and not is_test)
    or not exists (select 1 from public.team_queries where id = '3622f268-efc7-4c59-9260-2e785c9c2a33'
                  and reference = 'MT-2026-0003' and not is_test)
    or not exists (select 1 from public.team_queries where id = test_id and reference = 'MT-2026-0006' and is_test)
    or exists (select 1 from public.team_queries
      where reference in ('MT-2026-0001','MT-2026-0002','MT-TEST-2026-0001')
         or legacy_reference in ('MT-2026-0001','MT-2026-0002','MT-TEST-2026-0001'))
    or exists (select 1 from public.team_shared_itineraries
      where payload->>'reference' in ('MT-2026-0001','MT-2026-0002','MT-TEST-2026-0001')) then
    raise exception 'The audited enquiries or destination references have changed.';
  end if;

  if exists (select 1 from public.team_queries where reference like 'MT-2026-%'
      and reference not in ('MT-2026-0003','MT-2026-0004','MT-2026-0005','MT-2026-0006','MT-2026-0007','MT-2026-0009'))
    or exists (select 1 from public.team_queries where reference in ('MT-2026-0004','MT-2026-0005') and is_test)
    or exists (select 1 from public.team_queries where reference = 'MT-2026-0005')
       and not exists (select 1 from public.team_queries where reference = 'MT-2026-0004')
    or not exists (select 1 from public.team_reference_counters where year=2026 and last_number=10) then
    raise exception 'The 2026 enquiry history must be checked again before resetting its counter.';
  end if;

  select 3 + count(*) into customer_count from public.team_queries
  where reference in ('MT-2026-0004','MT-2026-0005');

  alter table public.team_queries disable trigger assign_team_query_reference_trigger;
  update public.team_queries set reference = case id
    when first_id then 'MT-2026-0001'
    when second_id then 'MT-2026-0002'
    when test_id then 'MT-TEST-2026-0001'
  end where id in (first_id, second_id, test_id);
  alter table public.team_queries enable trigger assign_team_query_reference_trigger;

  update public.team_shared_itineraries s
  set payload = jsonb_set(s.payload,'{reference}',to_jsonb(q.reference))
  from public.team_queries q
  where s.query_id=q.id and q.id in (first_id, second_id, test_id);

  update public.team_reference_counters set last_number=customer_count where year=2026;
  insert into public.team_test_enquiry_reference_counters values (2026,1)
  on conflict (year) do update
    set last_number=greatest(public.team_test_enquiry_reference_counters.last_number,1);
  update public.team_enquiry_reference_continuation set last_number=5 where reference_year=2026;
end;
$$;

create or replace function public.assign_team_query_reference()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  ref_year integer;
  ref_number text;
begin
  if tg_op = 'INSERT' then
    ref_year := extract(year from clock_timestamp() at time zone 'Asia/Kolkata')::integer;
    if new.is_test is true then
      new.reference := public.allocate_team_test_enquiry_reference(ref_year);
    else
      insert into public.team_reference_counters (year,last_number)
      values (ref_year,1)
      on conflict (year) do update set last_number=public.team_reference_counters.last_number+1
      returning last_number::text into ref_number;
      new.reference := 'MT-' || ref_year || '-' || lpad(ref_number,greatest(4,length(ref_number)),'0');
    end if;
  elsif new.reference is distinct from old.reference or new.created_at is distinct from old.created_at then
    raise exception 'Query reference and creation date cannot be changed';
  elsif new.is_test is distinct from old.is_test then
    raise exception 'The enquiry series cannot be changed after issuance';
  end if;
  return new;
end;
$$;
commit;

select last_number+1 as next_customer_number from public.team_reference_counters where year=2026;
