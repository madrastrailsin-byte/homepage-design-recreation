begin;

-- The old counter's high-water mark reserves numbers even when the enquiry was deleted.
lock table public.team_queries, public.team_reference_counters in share row exclusive mode;

create table public.team_financial_reference_counters (
  series text not null check (series in ('enquiry', 'CR', 'VP', 'EX', 'PD', 'RF')),
  reference_year integer not null check (reference_year between 1 and 9999),
  last_number bigint not null check (last_number > 0),
  primary key (series, reference_year)
);

alter table public.team_financial_reference_counters enable row level security;
revoke all on public.team_financial_reference_counters from public, anon, authenticated, service_role;

insert into public.team_financial_reference_counters (series, reference_year, last_number)
select 'enquiry', reference_year, max(last_number)
from (
  select year as reference_year, last_number::bigint from public.team_reference_counters
  union all
  select split_part(reference, '-', 2)::integer, split_part(reference, '-', 3)::bigint
  from public.team_queries where reference ~ '^MT-[0-9]{4}-[0-9]+$'
) prior
where last_number > 0
group by reference_year;

-- Preserve both existing issued receipts and the high-water mark of any annual CR numbers.
insert into public.team_financial_reference_counters (series, reference_year, last_number)
select 'CR', split_part(receipt_number, '-', 3)::integer, max(split_part(receipt_number, '-', 4)::bigint)
from public.team_collections
where receipt_number ~ '^MT-CR-[0-9]{4}-[0-9]*[1-9][0-9]*$'
group by split_part(receipt_number, '-', 3);

create function public.allocate_team_financial_reference(p_series text, p_issued_at timestamptz)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_year integer := extract(year from p_issued_at at time zone 'Asia/Kolkata')::integer;
  v_number text;
begin
  -- The counter row serializes concurrent allocations in this series and year.
  insert into public.team_financial_reference_counters (series, reference_year, last_number)
  values (p_series, v_year, 1)
  on conflict (series, reference_year) do update
    set last_number = public.team_financial_reference_counters.last_number + 1
  returning last_number::text into v_number;

  return (case when p_series = 'enquiry' then 'MT-' else 'MT-' || p_series || '-' end)
    || lpad(v_year::text, 4, '0') || '-' || lpad(v_number, greatest(4, length(v_number)), '0');
end;
$$;

revoke all on function public.allocate_team_financial_reference(text, timestamptz)
  from public, anon, authenticated, service_role;

-- Replace the existing trigger function in place, preserving the update guard.
create or replace function public.assign_team_query_reference()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  issued_at timestamptz;
  ref_year integer;
begin
  if tg_op = 'INSERT' then
    issued_at := clock_timestamp();
    ref_year := extract(year from issued_at at time zone 'Asia/Kolkata')::integer;
    new.reference := case when new.is_test is true
      then public.allocate_team_test_enquiry_reference(ref_year)
      else public.allocate_team_financial_reference('enquiry', issued_at)
    end;
  elsif new.reference is distinct from old.reference
     or new.created_at is distinct from old.created_at then
    raise exception 'Query reference and creation date cannot be changed';
  elsif new.is_test is distinct from old.is_test then
    raise exception 'The enquiry series cannot be changed after issuance';
  end if;
  return new;
end;
$$;

create unique index team_queries_financial_reference_unique
  on public.team_queries (reference);
create unique index team_collections_financial_receipt_number_unique
  on public.team_collections (receipt_number) where receipt_number is not null;

create or replace function public.issue_team_receipt(collection_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.team_collections%rowtype;
  q public.team_queries%rowtype;
  receipt_data jsonb;
begin
  if public.is_team_admin() is distinct from true then
    raise exception 'Admin access required';
  end if;

  select col.* into c
  from public.team_collections col
  join public.team_queries qry on qry.id = col.query_id
  where col.id = collection_id and not qry.is_test
  for update of col;
  if not found then
    raise exception 'Collection not found';
  end if;

  if c.receipt_snapshot is not null then
    return c.receipt_snapshot;
  end if;

  select * into q from public.team_queries where id = c.query_id;
  c.receipt_issued_at := coalesce(c.receipt_issued_at, clock_timestamp());
  if c.receipt_number is null then
    c.receipt_number := public.allocate_team_financial_reference('CR', c.receipt_issued_at);
  end if;

  receipt_data := jsonb_build_object(
    'receipt_number', c.receipt_number, 'issued_at', c.receipt_issued_at,
    'booking_reference', q.reference, 'customer_name', q.customer_name,
    'destination', q.destination, 'payer_name', c.payer_name,
    'payment_date', c.payment_date, 'amount', c.amount, 'payment_mode', c.payment_mode,
    'received_into', c.received_into, 'transaction_reference', c.transaction_reference,
    'purpose', c.purpose
  );

  update public.team_collections
  set receipt_number = c.receipt_number, receipt_issued_at = c.receipt_issued_at, receipt_snapshot = receipt_data
  where id = collection_id;

  return receipt_data;
end;
$$;

revoke all on function public.issue_team_receipt(uuid) from public, anon;
grant execute on function public.issue_team_receipt(uuid) to authenticated;

create function public.guard_team_receipt_reference()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.receipt_number is not null or new.receipt_issued_at is not null or new.receipt_snapshot is not null then
      raise exception 'Issue receipt details through the receipt function.';
    end if;
  elsif (new.receipt_number, new.receipt_issued_at, new.receipt_snapshot)
      is distinct from (old.receipt_number, old.receipt_issued_at, old.receipt_snapshot) then
    if old.receipt_snapshot is not null
      or (old.receipt_number is not null and new.receipt_number is distinct from old.receipt_number)
      or current_user <> (
        select pg_get_userbyid(proowner) from pg_proc
        where oid = 'public.issue_team_receipt(uuid)'::regprocedure
      ) then
      raise exception 'Issued receipt details are immutable.';
    end if;
  end if;
  return new;
end;
$$;

create trigger guard_team_receipt_reference
before insert or update on public.team_collections
for each row execute function public.guard_team_receipt_reference();

-- Internal ledger reference, independent of the bank transaction or invoice reference.
alter table public.team_payments add column payment_reference text unique;

create function public.assign_team_vendor_payment_reference()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.payment_reference := public.allocate_team_financial_reference('VP', clock_timestamp());
  elsif new.payment_reference is distinct from old.payment_reference then
    raise exception 'Vendor payment reference cannot be changed';
  end if;
  return new;
end;
$$;

create trigger assign_team_vendor_payment_reference
before insert or update of payment_reference on public.team_payments
for each row execute function public.assign_team_vendor_payment_reference();

-- These transaction types have no existing live ledger. Start an empty admin-only ledger.
create table public.team_financial_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('company_expense', 'profit_distribution', 'customer_refund')),
  reference text not null unique,
  query_id uuid references public.team_queries(id),
  counterparty text not null check (length(btrim(counterparty)) > 0),
  amount numeric not null check (amount > 0 and amount < 'Infinity'::numeric and amount = round(amount, 2)),
  transaction_date date not null,
  transaction_reference text,
  recorded_at timestamptz not null,
  recorded_by uuid not null,
  check (kind <> 'customer_refund' or query_id is not null)
);

alter table public.team_financial_entries enable row level security;
revoke all on public.team_financial_entries from public, anon, authenticated, service_role;
grant select, insert on public.team_financial_entries to authenticated;
create policy team_financial_entries_admin_read on public.team_financial_entries
  for select to authenticated using ((select public.is_team_admin()));
create policy team_financial_entries_admin_insert on public.team_financial_entries
  for insert to authenticated with check (
    (select public.is_team_admin()) and recorded_by = (select auth.uid())
  );

create function public.assign_team_financial_entry_reference()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if public.is_team_admin() is distinct from true then
    raise exception 'Admin access required';
  end if;

  new.recorded_at := clock_timestamp();
  new.recorded_by := auth.uid();
  new.reference := public.allocate_team_financial_reference(
    case new.kind
      when 'company_expense' then 'EX'
      when 'profit_distribution' then 'PD'
      when 'customer_refund' then 'RF'
    end,
    new.recorded_at
  );
  return new;
end;
$$;

create trigger assign_team_financial_entry_reference
before insert on public.team_financial_entries
for each row execute function public.assign_team_financial_entry_reference();

revoke all on function public.assign_team_vendor_payment_reference() from public, anon, authenticated, service_role;
revoke all on function public.assign_team_financial_entry_reference() from public, anon, authenticated, service_role;
revoke all on function public.guard_team_receipt_reference() from public, anon, authenticated, service_role;

commit;
