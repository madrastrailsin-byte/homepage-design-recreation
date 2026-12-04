-- Isolated Supabase baseline reconstructed from the audited catalog.
-- Apply only to a disposable database. Never run this file against production.
-- The Supabase platform must already provide auth.users, auth.uid(), storage and API roles.
begin;
create table public.team_members (
  user_id uuid primary key references auth.users(id), username text not null unique,
  role text not null check (role in ('admin','staff')), display_name text, phone_number text,
  constraint valid_team_role check ((username='admin' and role='admin') or (username in ('sree','subi') and role='staff'))
);
create table public.team_reference_counters (
  year integer primary key, last_number integer not null check(last_number>0)
);
create table public.team_queries (
  id uuid primary key default gen_random_uuid(), reference text not null unique,
  owner_id uuid not null references public.team_members(user_id),
  customer_name text not null, phone text not null, destination text not null, travel_date date not null,
  adults int not null check(adults>=0), children int not null default 0 check(children>=0),
  child_ages jsonb, email text, number_of_days int, hotel_category text,
  status text not null default 'Draft' check(status in ('Draft','Shared','Confirmed','Dropped','Cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  infants int not null default 0 check(infants>=0), seniors int not null default 0 check(seniors>=0),
  is_test boolean not null default false, legacy_reference text,
  check(adults+children+infants+seniors>0)
);
create table public.team_vendor_quotes (
  id uuid primary key default gen_random_uuid(), query_id uuid not null references public.team_queries on delete cascade,
  vendor_name text not null, title text, notes text, selected boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  options jsonb not null default '[]', travellers jsonb, itinerary jsonb, fx_overrides jsonb
);
create table public.team_shared_itineraries (
  query_id uuid primary key references public.team_queries on delete cascade,
  quote_id uuid not null references public.team_vendor_quotes,
  slug uuid not null unique default gen_random_uuid(), payload jsonb not null,
  is_published boolean not null default false, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.team_booking_finance (
  query_id uuid primary key references public.team_queries on delete restrict,
  booking_date date not null, booked_by uuid references public.team_members(user_id),
  is_personal boolean not null default false, sales_before_tax numeric, customer_payable numeric,
  vendor_payable numeric, gst_amount numeric, tcs_amount numeric, reported_profit numeric, actual_profit numeric,
  notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.team_collections (
  id uuid primary key default gen_random_uuid(), query_id uuid not null references public.team_booking_finance,
  receipt_number text unique, payment_date date not null, payer_name text not null,
  amount numeric not null check(amount>0), payment_mode text not null, received_into text,
  transaction_reference text, purpose text, gst_collected numeric, tcs_collected numeric,
  legacy_key text unique, notes text, created_at timestamptz not null default now(),
  receipt_issued_at timestamptz, receipt_snapshot jsonb
);
create table public.team_payments (
  id uuid primary key default gen_random_uuid(), query_id uuid not null references public.team_booking_finance,
  payment_date date not null, vendor_name text not null, amount numeric not null check(amount>0),
  payment_mode text not null, paid_from text, transaction_reference text, invoice_reference text,
  purpose text, vendor_gst numeric, eligible_gst_credit numeric, legacy_key text unique,
  notes text, created_at timestamptz not null default now()
);

alter table public.team_members enable row level security;
alter table public.team_reference_counters enable row level security;
alter table public.team_queries enable row level security;
alter table public.team_vendor_quotes enable row level security;
alter table public.team_shared_itineraries enable row level security;
alter table public.team_booking_finance enable row level security;
alter table public.team_collections enable row level security;
alter table public.team_payments enable row level security;
revoke all on public.team_members,public.team_reference_counters,public.team_queries,public.team_vendor_quotes,
 public.team_shared_itineraries,public.team_booking_finance,public.team_collections,public.team_payments from anon,authenticated;
grant select on public.team_members to authenticated;
grant select,insert,update on public.team_queries,public.team_booking_finance,public.team_collections,public.team_payments to authenticated;
grant select,insert,update,delete on public.team_vendor_quotes,public.team_shared_itineraries to authenticated;

create function public.is_team_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.team_members where user_id=(select auth.uid()) and role='admin')
$$;
create function public.team_directory_is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select public.is_team_admin()
$$;
create policy "Admin reads team directory" on public.team_members for select to authenticated using (public.team_directory_is_admin());
create policy "Read own team profile" on public.team_members for select to authenticated using (user_id=(select auth.uid()));
create policy "Team query creation" on public.team_queries for insert to authenticated with check
 (owner_id=(select auth.uid()) and exists(select 1 from public.team_members where user_id=(select auth.uid())));
create policy "Team query visibility" on public.team_queries for select to authenticated
 using (owner_id=(select auth.uid()) or (select public.is_team_admin()));
create policy "Team query updates" on public.team_queries for update to authenticated
 using (owner_id=(select auth.uid()) or (select public.is_team_admin()))
 with check (owner_id=(select auth.uid()) or (select public.is_team_admin()));
create policy "Team vendor quotation access" on public.team_vendor_quotes for all to authenticated
 using (exists(select 1 from public.team_queries q where q.id=query_id))
 with check (exists(select 1 from public.team_queries q where q.id=query_id));
create policy "Team manages accessible itineraries" on public.team_shared_itineraries for all to authenticated
 using (exists(select 1 from public.team_queries q where q.id=query_id))
 with check (exists(select 1 from public.team_queries q where q.id=query_id));
create policy "Admin financial access" on public.team_booking_finance for all to authenticated
 using (public.is_team_admin()) with check (public.is_team_admin() and exists(
 select 1 from public.team_queries q where q.id=query_id and q.status='Confirmed' and not q.is_test));
create policy "Admin collections access" on public.team_collections for all to authenticated
 using (public.is_team_admin()) with check (public.is_team_admin());
create policy "Admin payments access" on public.team_payments for all to authenticated
 using (public.is_team_admin()) with check (public.is_team_admin());

create function public.assign_team_query_reference() returns trigger language plpgsql security definer set search_path='' as $$
declare ref_year int; ref_number int;
begin
  if tg_op='INSERT' then
    ref_year := extract(year from clock_timestamp() at time zone 'Asia/Kolkata');
    insert into public.team_reference_counters values(ref_year,1) on conflict(year) do update
      set last_number=public.team_reference_counters.last_number+1 returning last_number into ref_number;
    new.reference := 'MT-'||ref_year||'-'||lpad(ref_number::text,4,'0');
  elsif new.reference is distinct from old.reference or new.created_at is distinct from old.created_at then
    raise exception 'Query reference and creation date cannot be changed';
  end if;
  return new;
end;
$$;
create trigger assign_team_query_reference_trigger before insert or update on public.team_queries
for each row execute function public.assign_team_query_reference();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('itinerary-covers','itinerary-covers',true,5000000,array['image/jpeg','image/png','image/webp']);
create policy "Team members upload itinerary covers" on storage.objects for insert to authenticated
with check(bucket_id='itinerary-covers' and (storage.foldername(name))[1]=auth.uid()::text
  and exists(select 1 from public.team_members where user_id=auth.uid()));
commit;
