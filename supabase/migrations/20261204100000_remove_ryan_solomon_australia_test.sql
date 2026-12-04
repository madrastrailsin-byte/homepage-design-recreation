begin;

do $cleanup$
declare
  test_id constant uuid := '1969378e-bdd0-4751-935e-c6316d2653d9';
  enquiry public.team_queries%rowtype;
  has_ledger_entries boolean;
begin
  select * into enquiry
    from public.team_queries
    where id = test_id
    for update;
  if not found then
    return;
  end if;

  if enquiry.is_test is distinct from true
    or enquiry.reference is distinct from 'MT-TEST-2026-0001'
    or enquiry.customer_name is distinct from 'Mr. Ryan Solomon'
    or enquiry.destination is distinct from 'Australia'
  then
    raise exception 'Australia TEST enquiry identity does not match';
  end if;

  -- The unified ledger was introduced after the original CRM finance tables.
  if to_regclass('public.team_financial_entries') is not null then
    execute 'select exists (select 1 from public.team_financial_entries where query_id = $1)'
      into has_ledger_entries using test_id;
  end if;

  if coalesce(has_ledger_entries, false)
    or exists (select 1 from public.team_booking_finance where query_id = test_id)
    or exists (select 1 from public.team_collections where query_id = test_id)
    or exists (select 1 from public.team_payments where query_id = test_id)
  then
    raise exception 'Australia TEST enquiry has linked financial records';
  end if;

  -- A shared itinerary with a quote belonging to a different enquiry needs review.
  if exists (
    select 1
    from public.team_shared_itineraries i
    join public.team_vendor_quotes q on q.id = i.quote_id
    where (i.query_id = test_id) <> (q.query_id = test_id)
  ) then
    raise exception 'Australia TEST enquiry has an itinerary shared across enquiries';
  end if;

  delete from public.team_shared_itineraries where query_id = test_id;
  delete from public.team_vendor_quotes where query_id = test_id;
  delete from public.team_queries where id = test_id;
end;
$cleanup$;

commit;
