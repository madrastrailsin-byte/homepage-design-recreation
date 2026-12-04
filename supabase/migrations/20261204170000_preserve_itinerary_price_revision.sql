begin;

create or replace function public.itinerary_public_revision(previous jsonb, revised jsonb)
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
      and previous_price>=0 and revised_price>=0),
      -- Keep the last verified comparison when the displayed prices and option identities match.
      case when (select count(*) from paired where previous_price = revised_price and previous_price >= 0)
        = jsonb_array_length(previous->'options')
        and jsonb_array_length(previous->'options') = jsonb_array_length(revised->'options')
        and jsonb_path_query_array(previous,'$.options[*].name') = jsonb_path_query_array(revised,'$.options[*].name')
        then previous#>'{revision,prices}' end,
      '[]'::jsonb),
    'sections', case when (previous - 'revision') = (revised - 'revision')
      then coalesce(previous#>'{revision,sections}', '[]'::jsonb)
      else to_jsonb(array_remove(array[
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
    ]::text[],null)) end
  )
$$;

commit;
