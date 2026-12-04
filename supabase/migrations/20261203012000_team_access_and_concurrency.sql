begin;

create unique index team_vendor_quotes_one_preferred on public.team_vendor_quotes(query_id) where selected;

create function public.select_team_preferred_quote(p_query uuid,p_quote uuid)
returns void
language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_query::text, 134491));
  if not exists (select 1 from public.team_vendor_quotes where query_id=p_query and id=p_quote) then
    raise exception 'Quotation unavailable.' using errcode='42501';
  end if;
  update public.team_vendor_quotes set selected=false where query_id=p_query and selected and id<>p_quote;
  update public.team_vendor_quotes set selected=true where query_id=p_query and id=p_quote and not selected;
end;
$$;
revoke all on function public.select_team_preferred_quote(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.select_team_preferred_quote(uuid,uuid) to authenticated;

create function public.touch_team_quote_revision()
returns trigger language plpgsql set search_path='' as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;
create trigger touch_team_quote_revision before update on public.team_vendor_quotes
for each row execute function public.touch_team_quote_revision();

alter policy "Team query visibility" on public.team_queries
using ((select public.is_team_admin()) or (owner_id=(select auth.uid())
  and exists(select 1 from public.team_members m where m.user_id=(select auth.uid()))));
alter policy "Team query updates" on public.team_queries
using ((select public.is_team_admin()) or (owner_id=(select auth.uid())
  and exists(select 1 from public.team_members m where m.user_id=(select auth.uid()))))
with check ((select public.is_team_admin()) or (owner_id=(select auth.uid())
  and exists(select 1 from public.team_members m where m.user_id=(select auth.uid()))));

revoke execute on function public.is_team_admin(), public.team_directory_is_admin() from public,anon;
grant execute on function public.is_team_admin(), public.team_directory_is_admin() to authenticated;


create table public.team_request_limits (
  scope text not null,
  subject text not null,
  bucket timestamptz not null,
  attempts integer not null check(attempts>0),
  primary key(scope,subject,bucket)
);
alter table public.team_request_limits enable row level security;
revoke all on public.team_request_limits from public,anon,authenticated,service_role;

create function public.consume_team_request_limit(p_scope text,p_subject text)
returns boolean
language plpgsql security definer set search_path='' as $$
declare
  bucket_start timestamptz := date_trunc('hour',clock_timestamp());
  max_requests integer;
  hits integer;
begin
  case p_scope
    when 'quote_import' then max_requests := 20; p_subject := auth.uid()::text;
    when 'enquiry' then max_requests := 12;
    when 'login' then max_requests := 30;
    else return false;
  end case;
  if p_scope<>'quote_import' and current_setting('request.jwt.claims',true)::jsonb->>'role' is distinct from 'service_role' then return false; end if;
  if p_subject is null or length(p_subject) not between 1 and 128 then return false; end if;
  -- Keeping only recent windows bounds storage growth.
  delete from public.team_request_limits where bucket<bucket_start-interval '1 day';
  insert into public.team_request_limits(scope,subject,bucket,attempts)
    values(p_scope,p_subject,bucket_start,1)
    on conflict(scope,subject,bucket) do update set attempts=public.team_request_limits.attempts+1
      where public.team_request_limits.attempts<max_requests
    returning attempts into hits;
  return hits is not null;
end;
$$;
revoke all on function public.consume_team_request_limit(text,text) from public,anon,authenticated,service_role;
grant execute on function public.consume_team_request_limit(text,text) to authenticated,service_role;

commit;
