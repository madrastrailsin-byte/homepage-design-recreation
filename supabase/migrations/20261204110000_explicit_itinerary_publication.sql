begin;

create or replace function public.public_itinerary_snapshot(payload jsonb)
returns jsonb
language sql immutable strict
set search_path = ''
as $$
  select public.project_itinerary_json(payload, '{
    "title":"string","introduction":"string","heroImageUrl":"string",
    "customerName":"string","reference":"string","destination":"string","travelDate":"string",
    "importantNotes":"string","changesMade":"string","validityDate":"string",
    "revision":{"prices":[{"name":"string","previous":"number","revised":"number"}],"sections":["string"]},
    "consultant":{"name":"string","phone":"string"},
    "inclusions":["string"],"exclusions":["string"],
    "days":[{"date":"string","meals":["string"],"title":"string","location":"string","description":"string",
      "activities":"string","overnight":"string","imageUrl":"string"}],
    "options":[{"name":"string","hotels":[{"roomCategory":"string","city":"string","name":"string",
      "stars":"string","nights":"number","imageUrl":"string"}],"prices":{
      "packageLines":[{"label":"string","amount":"number"}],
      "discountInr":"number","landBeforeTax":"number","flightsBeforeTax":"number","totalWithFlights":"number",
      "totalWithoutFlights":"number","gst":"number","tcs":"number",
      "perPerson":[{"label":"string","count":"number","originalLandPerPerson":"number","landBeforeTax":"number","withFlights":"number","withoutFlights":"number"}]
    }}]
  }'::jsonb)
$$;

-- Read the stored snapshot without overlaying mutable CRM fields.
create or replace function public.get_shared_itinerary(p_slug uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when s.is_published
    then jsonb_build_object('status','published','payload',public.public_itinerary_snapshot(s.payload))
    else jsonb_build_object('status','unavailable') end
  from public.team_shared_itineraries s where s.slug=p_slug
$$;

create function public.itinerary_public_revision(previous jsonb, revised jsonb)
returns jsonb
language sql immutable strict set search_path = '' as $$
  with old_options as (
    select item, item->>'name' as name, count(*) over (partition by item->>'name') as names
    from jsonb_array_elements(previous->'options') item
  ), new_options as (
    select item, item->>'name' as name, ordinality, count(*) over (partition by item->>'name') as names
    from jsonb_array_elements(revised->'options') with ordinality as o(item, ordinality)
  ), paired as (
    select n.name, n.ordinality,
      ceil((o.item#>>'{prices,totalWithFlights}')::numeric) as previous_price,
      ceil((n.item#>>'{prices,totalWithFlights}')::numeric) as revised_price
    from new_options n join old_options o on
      (n.name=o.name and n.names=1 and o.names=1)
      or (jsonb_array_length(previous->'options')=1 and jsonb_array_length(revised->'options')=1)
  )
  select jsonb_build_object(
    'prices', coalesce((select jsonb_agg(jsonb_build_object(
      'name',coalesce(name,''),'previous',previous_price,'revised',revised_price
    ) order by ordinality) from paired where previous_price<>revised_price
      and previous_price>=0 and revised_price>=0), '[]'::jsonb),
    'sections', to_jsonb(array_remove(array[
      case when previous->'days' is distinct from revised->'days' then 'Day-by-day itinerary updated.' end,
      case when (previous->'inclusions',previous->'exclusions') is distinct from
        (revised->'inclusions',revised->'exclusions') then 'Package inclusions or exclusions updated.' end,
      case when previous->'travelDate' is distinct from revised->'travelDate' then 'Travel dates updated.' end,
      case when previous->'validityDate' is distinct from revised->'validityDate' then 'Quotation validity updated.' end,
      case when previous->'importantNotes' is distinct from revised->'importantNotes' then 'Important information updated.' end,
      case when (previous - array['options','days','inclusions','exclusions','travelDate','validityDate','importantNotes','changesMade','revision'])
        is distinct from
        (revised - array['options','days','inclusions','exclusions','travelDate','validityDate','importantNotes','changesMade','revision'])
        then 'Itinerary details updated.' end,
      case when jsonb_path_query_array(previous,'$.options[*].prices') is distinct from
        jsonb_path_query_array(revised,'$.options[*].prices')
        and not exists (select 1 from paired where previous_price<>revised_price)
        then 'Package pricing details updated.' end,
      case when jsonb_path_query_array(previous,'$.options[*].name') is distinct from
        jsonb_path_query_array(revised,'$.options[*].name') or
        jsonb_path_query_array(previous,'$.options[*].hotels') is distinct from
        jsonb_path_query_array(revised,'$.options[*].hotels')
        then 'Stay options updated.' end
    ]::text[],null))
  )
$$;

create function public.lock_itinerary_enquiry(p_query uuid)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.team_queries q where q.id=p_query
    and (public.is_team_admin() or (q.owner_id=(select auth.uid())
      and exists(select 1 from public.team_members m where m.user_id=(select auth.uid()))))
    for no key update;
  if not found then
    raise exception 'Itinerary access denied.' using errcode='42501';
  end if;
end;
$$;

-- Keep the old RPC signature so stale autosaves fail closed during rollout.
create or replace function public.publish_team_itinerary(
  p_query uuid, p_quote uuid, p_revision timestamptz, p_snapshot jsonb, p_refresh_only boolean
)
returns table(slug uuid,quote_id uuid,is_published boolean)
language plpgsql security definer set search_path = '' as $$
declare
  prior jsonb;
  snapshot jsonb;
begin
  if p_refresh_only is distinct from false then
    raise exception 'Use Update Published Itinerary to change the customer link.' using errcode='22023';
  end if;
  perform public.lock_itinerary_enquiry(p_query);
  perform 1 from public.team_vendor_quotes v where v.query_id=p_query and v.id=p_quote
    and v.selected and v.updated_at=p_revision for share;
  if not found then
    raise exception 'The selected quotation changed. Reload before publishing.' using errcode='40001';
  end if;

  select public.public_itinerary_snapshot(s.payload) into prior
    from public.team_shared_itineraries s where s.query_id=p_query for update;
  snapshot := public.public_itinerary_snapshot(p_snapshot) - 'revision';
  snapshot := snapshot || jsonb_build_object('revision',
    coalesce(public.itinerary_public_revision(prior, snapshot), '{"prices":[],"sections":[]}'::jsonb));

  return query insert into public.team_shared_itineraries as s(query_id,quote_id,payload,is_published)
    values(p_query,p_quote,snapshot,true)
    on conflict (query_id) do update set quote_id=excluded.quote_id,payload=excluded.payload,
      is_published=true,updated_at=clock_timestamp()
    returning s.slug,s.quote_id,s.is_published;
end;
$$;

create function public.unpublish_team_itinerary(p_query uuid)
returns table(slug uuid,quote_id uuid,is_published boolean)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.lock_itinerary_enquiry(p_query);
  return query update public.team_shared_itineraries s set is_published=false, updated_at=clock_timestamp()
    where s.query_id=p_query and s.is_published
    returning s.slug,s.quote_id,s.is_published;
end;
$$;

revoke insert, update, delete on public.team_shared_itineraries from public, anon, authenticated;
revoke all on function public.lock_itinerary_enquiry(uuid), public.itinerary_public_revision(jsonb,jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.unpublish_team_itinerary(uuid) from public, anon, authenticated, service_role;
grant execute on function public.unpublish_team_itinerary(uuid) to authenticated;

commit;
