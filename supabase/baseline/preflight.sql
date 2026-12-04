-- Run read-only against the intended database before applying pending CRM migrations.
begin read only;
select 'customer enquiries' as check_name,count(*) as rows from public.team_queries where not is_test
union all select 'test enquiries',count(*) from public.team_queries where is_test
union all select 'booking finance',count(*) from public.team_booking_finance
union all select 'collections',count(*) from public.team_collections
union all select 'issued receipts',count(*) from public.team_collections where receipt_number is not null
union all select 'vendor payments',count(*) from public.team_payments
union all select 'published itineraries',count(*) from public.team_shared_itineraries where is_published;

select 'duplicate collection references' as check_name,count(*) as conflicts
from (select 1 from public.team_collections where nullif(btrim(transaction_reference),'') is not null
  group by lower(btrim(transaction_reference)) having count(*)>1) c
union all select 'duplicate vendor payment references',count(*)
from (select 1 from public.team_payments where nullif(btrim(transaction_reference),'') is not null
  group by lower(btrim(transaction_reference)) having count(*)>1) p
union all select 'multiple preferred quotes',count(*)
from (select 1 from public.team_vendor_quotes where selected group by query_id having count(*)>1) q
union all select 'invalid publication relationship',count(*)
from public.team_shared_itineraries s left join public.team_vendor_quotes v on v.id=s.quote_id and v.query_id=s.query_id
where v.id is null;

select year,last_number from public.team_reference_counters order by year;
rollback;
