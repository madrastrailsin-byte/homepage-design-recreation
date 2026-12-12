-- Keep the stored Confirmed status for finance and record operational completion separately.
create or replace function public.guard_team_trip_workflow()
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
      or new.trip_type is distinct from old.trip_type
      or (new.trip_completed_on is distinct from old.trip_completed_on and not (
        old.status = 'Confirmed' and old.trip_completed_on is null and new.trip_completed_on is not null
      ))) then
      raise exception 'Only completion can be recorded for this historical booking.' using errcode = '23514';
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
