begin;

-- Validate every published field by type and project only the declared keys.
create function public.project_itinerary_json(value jsonb, shape jsonb)
returns jsonb
language plpgsql immutable strict
set search_path = ''
as $$
declare
  result jsonb;
  item record;
  child jsonb;
begin
  case jsonb_typeof(shape)
    when 'string' then
      if jsonb_typeof(value) = (shape #>> '{}') then return value; end if;
    when 'object' then
      if jsonb_typeof(value) <> 'object' then return null; end if;
      result := '{}'::jsonb;
      for item in select * from jsonb_each(shape) loop
        child := public.project_itinerary_json(value->item.key, item.value);
        if child is not null then result := result || jsonb_build_object(item.key, child); end if;
      end loop;
      return result;
    when 'array' then
      if jsonb_typeof(value) <> 'array' then return null; end if;
      return (select coalesce(jsonb_agg(entry.value order by entry.ordinality), '[]'::jsonb)
        from (select public.project_itinerary_json(e.value, shape->0) as value, e.ordinality
          from jsonb_array_elements(value) with ordinality e) entry where entry.value is not null);
    else null;
  end case;
  return null;
end;
$$;

create function public.public_itinerary_snapshot(payload jsonb)
returns jsonb
language sql immutable strict
set search_path = ''
as $$
  select public.project_itinerary_json(payload, '{
    "title":"string","introduction":"string","heroImageUrl":"string",
    "customerName":"string","reference":"string","destination":"string","travelDate":"string",
    "importantNotes":"string","changesMade":"string","validityDate":"string",
    "consultant":{"name":"string","phone":"string"},
    "inclusions":["string"],"exclusions":["string"],
    "days":[{"date":"string","meals":["string"],"title":"string","location":"string","description":"string",
      "activities":"string","overnight":"string","imageUrl":"string"}],
    "options":[{"name":"string","hotels":[{"roomCategory":"string","city":"string","name":"string",
      "stars":"string","nights":"number","imageUrl":"string"}],"prices":{
      "landBeforeTax":"number","flightsBeforeTax":"number","totalWithFlights":"number",
      "totalWithoutFlights":"number","gst":"number","tcs":"number",
      "perPerson":[{"label":"string","count":"number","landBeforeTax":"number","withFlights":"number","withoutFlights":"number"}]
    }}]
  }'::jsonb)
$$;

create or replace function public.get_shared_itinerary(p_slug uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when s.is_published
    then jsonb_build_object('status','published','payload',public.public_itinerary_snapshot(s.payload)
      || jsonb_build_object('reference',q.reference))
    else jsonb_build_object('status','unavailable') end
  from public.team_shared_itineraries s
  join public.team_queries q on q.id=s.query_id
  where s.slug=p_slug
  limit 1
$$;

alter table public.team_vendor_quotes add constraint team_vendor_quotes_query_id_id_key unique (query_id,id);
alter table public.team_shared_itineraries add constraint team_publication_quote_matches_enquiry
  foreign key (query_id,quote_id) references public.team_vendor_quotes(query_id,id) not valid;
alter table public.team_shared_itineraries validate constraint team_publication_quote_matches_enquiry;

create function public.guard_team_publication()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  projected jsonb;
begin
  if tg_op='UPDATE' and (new.slug,new.query_id) is distinct from (old.slug,old.query_id) then
    raise exception 'The customer link cannot be changed.' using errcode='22023';
  end if;
  if new.is_published and (tg_op='INSERT' or new.payload is distinct from old.payload or not old.is_published) then
    projected := public.public_itinerary_snapshot(new.payload);
    if projected is null or octet_length(projected::text)>1000000
      or not (projected ?& array['title','customerName','reference','days','options','inclusions','exclusions','validityDate'])
      or jsonb_array_length(projected->'days')=0 or jsonb_array_length(projected->'options')=0 then
      raise exception 'The public itinerary snapshot is incomplete.' using errcode='22023';
    end if;
    new.payload := projected;
  end if;
  return new;
end;
$$;

-- Public data is projected again on read, including legacy rows.
create trigger guard_team_publication before insert or update on public.team_shared_itineraries
for each row execute function public.guard_team_publication();
revoke delete on public.team_shared_itineraries from authenticated;
revoke all on function public.project_itinerary_json(jsonb,jsonb), public.public_itinerary_snapshot(jsonb),
  public.guard_team_publication() from public, anon, authenticated, service_role;
-- Run projection in the trigger under its owner, independent of the caller's grants.
alter function public.guard_team_publication() security definer;

create function public.publish_team_itinerary(
  p_query uuid, p_quote uuid, p_revision timestamptz, p_snapshot jsonb, p_refresh_only boolean
)
returns table(slug uuid,quote_id uuid,is_published boolean)
language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.team_vendor_quotes v where v.query_id=p_query and v.id=p_quote
    and v.selected and v.updated_at=p_revision for share;
  if not found then
    raise exception 'The selected quotation changed. Reload before publishing.' using errcode='40001';
  end if;
  if p_refresh_only then
    return query update public.team_shared_itineraries s set payload=p_snapshot, updated_at=clock_timestamp()
      where s.query_id=p_query and s.quote_id=p_quote and s.is_published
      returning s.slug,s.quote_id,s.is_published;
  else
    return query insert into public.team_shared_itineraries as s(query_id,quote_id,payload,is_published)
      values(p_query,p_quote,p_snapshot,true)
      on conflict (query_id) do update set quote_id=excluded.quote_id,payload=excluded.payload,
        is_published=true,updated_at=clock_timestamp()
      returning s.slug,s.quote_id,s.is_published;
  end if;
end;
$$;
revoke all on function public.publish_team_itinerary(uuid,uuid,timestamptz,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.publish_team_itinerary(uuid,uuid,timestamptz,jsonb,boolean) to authenticated;

commit;
