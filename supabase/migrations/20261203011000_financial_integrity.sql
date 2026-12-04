begin;

-- Historical rows remain untouched. Index creation fails safely if a preflight finds duplicate bank references.
create unique index team_collection_external_reference_key
on public.team_collections (lower(btrim(transaction_reference)))
where nullif(btrim(transaction_reference),'') is not null;
create unique index team_payment_external_reference_key
on public.team_payments (lower(btrim(transaction_reference)))
where nullif(btrim(transaction_reference),'') is not null;
create unique index team_entry_external_reference_key
on public.team_financial_entries (lower(btrim(transaction_reference)))
where nullif(btrim(transaction_reference),'') is not null;

create table public.team_finance_requests (
  id uuid primary key,
  actor uuid not null,
  kind text not null,
  body jsonb not null
);
alter table public.team_finance_requests enable row level security;
revoke all on public.team_finance_requests from public, anon, authenticated, service_role;

create table public.team_finance_reversals (
  kind text not null check (kind in ('collection','vendor_payment','entry')),
  transaction_id uuid not null,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  recorded_by uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (kind,transaction_id)
);
alter table public.team_finance_reversals enable row level security;
revoke all on public.team_finance_reversals from public, anon, authenticated, service_role;
grant select on public.team_finance_reversals to authenticated;
create policy team_finance_reversals_admin_read on public.team_finance_reversals for select to authenticated
using ((select public.is_team_admin()));

create function public.require_team_finance_admin()
returns void language plpgsql stable set search_path='' as $$
begin
  if public.is_team_admin() is distinct from true then
    raise exception 'Administrator access required.' using errcode='42501';
  end if;
end;
$$;

create function public.check_team_transaction_booking()
returns trigger language plpgsql set search_path='' as $$
begin
  perform public.require_team_finance_admin();
  perform 1 from public.team_queries q join public.team_booking_finance b on b.query_id=q.id
    where q.id=new.query_id and q.status='Confirmed' and not q.is_test
    for share of q,b;
  if not found then raise exception 'Only confirmed, non-test bookings are eligible.' using errcode='22023'; end if;
  if new.amount is null or new.amount <= 0 or new.amount >= 'Infinity'::numeric
     or new.amount <> round(new.amount,2) then
    raise exception 'Enter a valid amount to two decimal places.' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger check_team_collection_booking before insert on public.team_collections
for each row execute function public.check_team_transaction_booking();
create trigger check_team_payment_booking before insert on public.team_payments
for each row execute function public.check_team_transaction_booking();

-- Keep legacy inserts working during rollout. Receipt issuance remains a security-definer RPC.
revoke update, delete on public.team_collections, public.team_payments from authenticated;
revoke insert, update, delete on public.team_financial_entries from authenticated;

create function public.team_profit_allocations()
returns table(recipient text, percentage int, allocated numeric, used numeric, available numeric)
language sql stable set search_path='' as $$
  with basis as (
    select case when count(*) filter(where b.actual_profit is null or b.actual_profit<0)>0
      then null else coalesce(sum(b.actual_profit),0) end as profit
    from public.team_booking_finance b join public.team_queries q on q.id=b.query_id
    where not q.is_test and q.status='Confirmed' and not b.is_personal
  ), spent as (
    select e.counterparty,sum(e.amount) as total
    from public.team_financial_entries e
    where e.kind in ('company_expense','profit_distribution')
      and not exists (select 1 from public.team_finance_reversals r where r.kind='entry' and r.transaction_id=e.id)
    group by e.counterparty
  )
  select rates.recipient,rates.percentage,round(basis.profit*rates.percentage/100,2),
    coalesce(spent.total,0),round(basis.profit*rates.percentage/100,2)-coalesce(spent.total,0)
  from (values ('Company Corpus',40),('Gideon',20),('Subi',20),('Sree',20)) rates(recipient,percentage)
  cross join basis left join spent on spent.counterparty=rates.recipient
$$;

create function public.record_team_financial_transaction(p_id uuid, p_kind text, p_body jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  prior public.team_finance_requests%rowtype;
  actor_id uuid := auth.uid();
  query_id_value uuid := nullif(p_body->>'query_id','')::uuid;
  transaction_date date := (p_body->>'date')::date;
  amount_value numeric := (p_body->>'amount')::numeric;
  bank_ref text := nullif(btrim(p_body->>'reference'),'');
  mode_value text := p_body->>'mode';
  bank text := btrim(p_body->>'account');
  party text := btrim(p_body->>'party');
  purpose_value text := nullif(btrim(p_body->>'purpose'),'');
  available numeric;
begin
  perform public.require_team_finance_admin();
  if p_id is null or p_kind is null or p_kind not in ('collection','vendor_payment','company_expense','profit_distribution','customer_refund')
    or jsonb_typeof(p_body) is distinct from 'object' or octet_length(p_body::text)>8000 then
    raise exception 'Invalid financial transaction.' using errcode='22023';
  end if;
  insert into public.team_finance_requests(id,actor,kind,body)
    values(p_id,actor_id,p_kind,p_body) on conflict (id) do nothing;
  if not found then
    select * into prior from public.team_finance_requests where id=p_id;
    if (prior.actor,prior.kind,prior.body) is distinct from (actor_id,p_kind,p_body) then
      raise exception 'This transaction key already has different details.' using errcode='23505';
    end if;
    return p_id;
  end if;

  if amount_value is null or amount_value <= 0 or amount_value >= 'Infinity'::numeric
    or amount_value<>round(amount_value,2) or transaction_date is null or not isfinite(transaction_date)
    or party is null or length(party) not between 1 and 200
    or length(bank_ref)>160 or length(purpose_value)>500 then
    raise exception 'Enter valid transaction details.' using errcode='22023';
  end if;
  if p_kind in ('collection','vendor_payment') then
    if mode_value is null or mode_value not in ('Bank Transfer','UPI','Cash')
      or bank is null or length(bank) not between 1 and 200
      or (mode_value<>'Cash' and bank_ref is null) then
      raise exception 'Enter valid payment mode, account and reference.' using errcode='22023';
    end if;
    if p_kind='collection' then
      insert into public.team_collections(id,query_id,payment_date,amount,payment_mode,payer_name,received_into,transaction_reference,purpose)
      values(p_id,query_id_value,transaction_date,amount_value,mode_value,party,bank,bank_ref,purpose_value);
    else
      insert into public.team_payments(id,query_id,payment_date,amount,payment_mode,vendor_name,paid_from,transaction_reference,invoice_reference,purpose)
      values(p_id,query_id_value,transaction_date,amount_value,mode_value,party,
        'MadrasTrails Official Bank Account',bank_ref,left(nullif(btrim(p_body->>'invoice'),''),160),purpose_value);
    end if;
  else
    -- All balance-affecting entries and reversals share a transaction lock.
    perform pg_advisory_xact_lock(475921,2);
    if current_setting('transaction_isolation')<>'read committed' then
      raise exception 'Retry at read committed isolation.' using errcode='25001';
    end if;
    if bank_ref is null then
      raise exception 'Enter a transaction reference.' using errcode='22023';
    end if;
    if p_kind in ('company_expense','profit_distribution') then
      if (p_kind='company_expense' and party<>'Company Corpus')
        or (p_kind='profit_distribution' and party not in ('Gideon','Subi','Sree')) then
        raise exception 'Select a valid recipient.' using errcode='22023';
      end if;
      lock table public.team_queries,public.team_booking_finance in share mode;
      select a.available into available from public.team_profit_allocations() a where a.recipient=party;
    else
      perform 1 from public.team_queries q join public.team_booking_finance b on b.query_id=q.id
        where q.id=query_id_value and q.status in ('Confirmed','Cancelled') and not q.is_test for share of q,b;
      if not found then raise exception 'A real booking is required for a refund.' using errcode='22023'; end if;
      select coalesce((select sum(c.amount) from public.team_collections c
        where c.query_id=query_id_value and not exists (select 1 from public.team_finance_reversals r
          where r.kind='collection' and r.transaction_id=c.id)),0)
        - coalesce((select sum(e.amount) from public.team_financial_entries e
          where e.kind='customer_refund' and e.query_id=query_id_value and not exists
            (select 1 from public.team_finance_reversals r where r.kind='entry' and r.transaction_id=e.id)),0)
        into available;
    end if;
    if available is null or amount_value>available then
      raise exception 'The amount exceeds the available or approved balance.' using errcode='22023';
    end if;
    insert into public.team_financial_entries(id,kind,query_id,counterparty,amount,transaction_date,transaction_reference)
      values(p_id,p_kind,query_id_value,party,amount_value,transaction_date,bank_ref);
  end if;
  return p_id;
end;
$$;

create function public.reverse_team_financial_transaction(p_kind text,p_id uuid,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare
  found_transaction boolean;
  collection_booking uuid;
begin
  perform public.require_team_finance_admin();
  perform pg_advisory_xact_lock(475921,2);
  if current_setting('transaction_isolation')<>'read committed' then
    raise exception 'Retry at read committed isolation.' using errcode='25001';
  end if;
  if p_kind='collection' then
    select query_id into collection_booking from public.team_collections where id=p_id;
    found_transaction := found;
    if exists (select 1 from public.team_financial_entries e where e.kind='customer_refund' and e.query_id=collection_booking
      and not exists (select 1 from public.team_finance_reversals r where r.kind='entry' and r.transaction_id=e.id)) then
      raise exception 'Review outstanding refunds before reversing this collection.' using errcode='22023';
    end if;
  elsif p_kind='vendor_payment' then
    found_transaction := exists (select 1 from public.team_payments where id=p_id);
  elsif p_kind='entry' then
    found_transaction := exists (select 1 from public.team_financial_entries where id=p_id);
  end if;
  if found_transaction is distinct from true or p_reason is null or length(btrim(p_reason)) not between 1 and 500 then
    raise exception 'An existing transaction and explanation are required.' using errcode='22023';
  end if;
  insert into public.team_finance_reversals(kind,transaction_id,reason,recorded_by)
    values(p_kind,p_id,btrim(p_reason),auth.uid());
end;
$$;

create function public.get_team_finance_workspace()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform public.require_team_finance_admin();
  with
    relevant_queries as (select id,reference,customer_name,status,is_test from public.team_queries where not is_test),
    active_collections as (select c.* from public.team_collections c join relevant_queries q on q.id=c.query_id
      where not exists (select 1 from public.team_finance_reversals r where r.kind='collection' and r.transaction_id=c.id)),
    active_payments as (select p.* from public.team_payments p join relevant_queries q on q.id=p.query_id
      where not exists (select 1 from public.team_finance_reversals r where r.kind='vendor_payment' and r.transaction_id=p.id)),
    portfolio as (select bool_and(b.actual_profit is not null and b.actual_profit>=0) as ready
      from public.team_booking_finance b join relevant_queries q on q.id=b.query_id
      where not b.is_personal and q.status='Confirmed'),
    booking_totals as (
      select b.*, q.status, coalesce(c.paid,0) as received, coalesce(p.paid,0) as paid,
        b.customer_payable-coalesce(c.paid,0) as customer_balance,
        to_char(b.booking_date,'YYYY-MM') as booking_month,
        case when (select ready from portfolio) and b.actual_profit>=0 and not b.is_personal and q.status='Confirmed' then round(b.actual_profit*.40,2) end as corpus_allocation,
        case when (select ready from portfolio) and b.actual_profit>=0 and not b.is_personal and q.status='Confirmed' then round(b.actual_profit*.20,2) end as individual_allocation
      from public.team_booking_finance b join relevant_queries q on q.id=b.query_id
      left join (select query_id,sum(amount) paid from active_collections group by query_id) c using(query_id)
      left join (select query_id,sum(amount) paid from active_payments group by query_id) p using(query_id)
    ), performance as (
      select booking_month as month,booked_by,grouping(booked_by)=1 as team,
        count(*) as bookings,
        case when count(*)=count(actual_profit) then coalesce(sum(actual_profit),0) end as actual_profit,
        case when count(*)=count(sales_before_tax) then coalesce(sum(sales_before_tax),0) end as sales,
        case when bool_and(actual_profit is not null and sales_before_tax is not null and sales_before_tax>0)
          then round(avg(actual_profit/nullif(sales_before_tax,0)*100),2) end as margin
      from booking_totals where status='Confirmed'
      group by grouping sets ((booking_month,booked_by),(booking_month),(booked_by),())
    )
  select jsonb_build_object(
    'queries',coalesce((select jsonb_agg(q) from relevant_queries q),'[]'),
    'bookings',coalesce((select jsonb_agg(b order by booking_date,query_id) from booking_totals b),'[]'),
    'collections',coalesce((select jsonb_agg(c order by payment_date,id) from active_collections c),'[]'),
    'payments',coalesce((select jsonb_agg(p order by payment_date,id) from active_payments p),'[]'),
    'allocations',coalesce((select jsonb_agg(a) from public.team_profit_allocations() a),'[]'),
    'entries',coalesce((select jsonb_agg(to_jsonb(e)||jsonb_build_object('reversed',r.transaction_id is not null) order by e.transaction_date desc,e.id)
      from public.team_financial_entries e left join public.team_finance_reversals r on r.kind='entry' and r.transaction_id=e.id),'[]'),
    'performance',coalesce((select jsonb_agg(p) from performance p),'[]'),
    'collectionModes',coalesce((select jsonb_object_agg(payment_mode,total)
      from (select payment_mode,sum(amount) total from active_collections where payment_mode is not null group by payment_mode) c),'{}'),
    'summary',(select jsonb_build_object(
      'customerPayable',case when count(*)=count(customer_payable) then coalesce(sum(customer_payable),0) end,
      'vendorPayable',case when count(*)=count(vendor_payable) then coalesce(sum(vendor_payable),0) end,
      'customerOutstanding',case when count(*)=count(customer_payable) then coalesce(sum(greatest(customer_payable-received,0)),0) end,
      'vendorOutstanding',case when count(*)=count(vendor_payable) then coalesce(sum(greatest(vendor_payable-paid,0)),0) end,
      'received',coalesce(sum(received),0),'paid',coalesce(sum(paid),0)
    ) from booking_totals)
  ) into result;
  return result;
end;
$$;

revoke all on function public.require_team_finance_admin(),public.check_team_transaction_booking(),public.team_profit_allocations(),
  public.record_team_financial_transaction(uuid,text,jsonb),public.reverse_team_financial_transaction(text,uuid,text),
  public.get_team_finance_workspace() from public,anon,authenticated,service_role;
grant execute on function public.record_team_financial_transaction(uuid,text,jsonb),
  public.reverse_team_financial_transaction(text,uuid,text),public.get_team_finance_workspace() to authenticated;
-- Trigger checks run as the owner, while auth.uid() still identifies the initiating user.
alter function public.check_team_transaction_booking() security definer;

commit;
