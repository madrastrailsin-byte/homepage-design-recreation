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
      "totalWithoutFlights":"number","gst":"number","tcs":"number","gstRate":"number","tcsRate":"number",
      "perPerson":[{"label":"string","count":"number","originalLandPerPerson":"number","landBeforeTax":"number","withFlights":"number","withoutFlights":"number"}]
    }}]
  }'::jsonb)
$$;

commit;
