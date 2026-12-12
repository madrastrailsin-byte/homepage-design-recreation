alter table public.team_queries
  add column trip_type text,
  add column trip_completed_on date,
  add constraint team_queries_valid_trip_type check (trip_type in ('domestic', 'international')),
  add constraint team_queries_completion_requires_booking check (trip_completed_on is null or status = 'Confirmed');

create function public.guard_team_trip_workflow()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.trip_type is null then
      raise exception 'Select Domestic or International.' using errcode = '23514';
    end if;
  else
    if old.status in ('Draft', 'Shared') and new.status = 'Confirmed' and new.trip_type is null then
      raise exception 'Select the trip type in Customer Details before confirming.' using errcode = '23514';
    end if;
    if new.trip_type is null and old.trip_type is not null then
      raise exception 'Select Domestic or International.' using errcode = '23514';
    end if;
    if old.id in (
      '1d89a284-be79-4465-b4cd-0ed0a8cf1262',
      '3622f268-efc7-4c59-9260-2e785c9c2a33',
      '085b1e8b-4d23-4909-8791-0d95fcfc6384'
    ) and (new.status is distinct from old.status
      or new.trip_completed_on is distinct from old.trip_completed_on
      or new.trip_type is distinct from old.trip_type) then
      raise exception 'This historical booking is excluded from the trip workflow update.' using errcode = '23514';
    end if;
  end if;
  if new.trip_completed_on is not null and (
      new.trip_completed_on < new.travel_date or
      new.trip_completed_on > (statement_timestamp() at time zone 'Asia/Kolkata')::date
  ) then
    raise exception 'Completion must be between departure and today.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger guard_team_trip_workflow
before insert or update of status, trip_type, trip_completed_on, travel_date on public.team_queries
for each row execute function public.guard_team_trip_workflow();

create function public.guard_team_quote_publication_trip_type()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  booking_type text;
  booking_status text;
  priced_type text;
begin
  if not new.is_published then
    return new;
  end if;

  select q.trip_type, q.status into booking_type, booking_status
    from public.team_queries q where q.id = new.query_id for share;

  if booking_type is not null or (booking_status in ('Draft', 'Shared') and new.query_id not in (
    '1d89a284-be79-4465-b4cd-0ed0a8cf1262',
    '3622f268-efc7-4c59-9260-2e785c9c2a33',
    '085b1e8b-4d23-4909-8791-0d95fcfc6384'
  )) then
    select v.itinerary #>> '{prices,tripType}' into priced_type
      from public.team_vendor_quotes v where v.id = new.quote_id and v.query_id = new.query_id;

    if booking_type is null or priced_type is distinct from booking_type then
      raise exception 'Save New Quote prices for the current trip type before publishing.' using errcode = '23514';
    end if;

    if booking_type = 'domestic' and jsonb_path_exists(new.payload, '$.options[*].prices.tcs ? (@ > 0)') then
      raise exception 'Overseas TCS is unavailable for domestic trips.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_team_quote_publication_trip_type() from public;

create trigger guard_team_quote_publication_trip_type
before insert or update of quote_id, payload, is_published on public.team_shared_itineraries
for each row execute function public.guard_team_quote_publication_trip_type();
