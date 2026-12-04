begin;
lock table public.team_queries in share row exclusive mode;

create table if not exists public.team_enquiry_reference_continuation (
  reference_year integer primary key,
  last_number integer not null check (last_number between 3 and 5)
);
alter table public.team_enquiry_reference_continuation enable row level security;
revoke all on public.team_enquiry_reference_continuation from public, anon, authenticated, service_role;

do $$
begin
  if not exists (select 1 from public.team_enquiry_reference_continuation where reference_year = 2026) then
    if exists (
      select 1 from public.team_queries
      where reference in ('MT-2026-0004', 'MT-2026-0005')
         or legacy_reference in ('MT-2026-0004', 'MT-2026-0005')
    ) or exists (
      select 1 from public.team_shared_itineraries
      where payload->>'reference' in ('MT-2026-0004', 'MT-2026-0005')
    ) then
      raise exception 'A requested enquiry reference is already in use.';
    end if;

    insert into public.team_enquiry_reference_continuation values (2026, 3);
  end if;
end;
$$;

create or replace function public.take_team_enquiry_continuation(p_year integer)
returns integer
language sql
set search_path = ''
as $$
  update public.team_enquiry_reference_continuation
  set last_number = last_number + 1
  where reference_year = p_year and last_number < 5
  returning last_number;
$$;
revoke all on function public.take_team_enquiry_continuation(integer) from public, anon, authenticated, service_role;

create or replace function public.assign_team_query_reference()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  ref_year integer;
  ref_number integer;
begin
  if tg_op = 'INSERT' then
    ref_year := extract(year from clock_timestamp() at time zone 'Asia/Kolkata')::integer;
    ref_number := public.take_team_enquiry_continuation(ref_year);
    if ref_number is null then
      insert into public.team_reference_counters (year, last_number)
      values (ref_year, 1)
      on conflict (year) do update set last_number = public.team_reference_counters.last_number + 1
      returning last_number into ref_number;
    end if;
    new.reference := 'MT-' || ref_year || '-' || lpad(ref_number::text, greatest(4, length(ref_number::text)), '0');
  elsif new.reference is distinct from old.reference or new.created_at is distinct from old.created_at then
    raise exception 'Query reference and creation date cannot be changed';
  end if;
  return new;
end;
$$;
commit;

select reference_year, last_number + 1 as next_enquiry_suffix
from public.team_enquiry_reference_continuation
where reference_year = 2026 and last_number < 5;
