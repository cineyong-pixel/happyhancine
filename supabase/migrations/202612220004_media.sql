-- File contents never enter the public schema, family JSON or the neighborhood.
begin;
create table if not exists moajip.family_media (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references moajip.family_states(user_id) on delete cascade,
  kind text not null,
  mime text not null,
  content bytea not null,
  created_at timestamptz not null default now(),
  -- A pending upload holds one of eight slots until the family save commits.
  pending_slot smallint check (pending_slot between 1 and 8),
  unique (owner_id, pending_slot),
  check (
    (kind = 'photos' and mime in ('image/jpeg','image/png','image/webp') and octet_length(content) between 1 and 5242880)
    or (kind = 'voice' and mime in ('audio/webm','audio/mp4') and octet_length(content) between 12 and 1048576)
  )
);
create index if not exists family_media_pending on moajip.family_media(created_at) where pending_slot is not null;
alter table moajip.family_media enable row level security;
revoke all on moajip.family_media from public;
do $$
begin
  if not exists (select from pg_policies where schemaname='moajip' and tablename='family_media' and policyname='server_only') then
    create policy server_only on moajip.family_media for all to moajip_runtime using (true) with check (true);
  end if;
end $$;
grant select, insert, update(pending_slot), delete on moajip.family_media to moajip_runtime;

-- Attach files and retire the last reference atomically, including when clients
-- go offline after a successful save. A failed or stale save retires nothing.
create or replace function moajip.sync_family_media() returns trigger
language plpgsql security invoker set search_path = pg_catalog, moajip as $$
declare
  photos text[];
  voices text[];
begin
  if tg_op = 'UPDATE' and old.state_json->'photos' is not distinct from new.state_json->'photos'
      and old.state_json->'story' is not distinct from new.state_json->'story' then
    return new;
  end if;
  if exists (select from jsonb_array_elements(new.state_json->'photos') p
             where p->>'url' is distinct from ('/api/photos/' || (p->>'id'))) then
    raise exception 'INVALID_MEDIA' using errcode='P1001';
  end if;
  photos := array(select distinct p->>'id' from jsonb_array_elements(new.state_json->'photos') p);
  voices := array(
    select n->>'voiceId' from jsonb_array_elements(new.state_json#>'{story,guestbook}') n where n ? 'voiceId'
    union
    select n->>'voiceId' from jsonb_array_elements(new.state_json#>'{story,photos}') s,
      lateral jsonb_array_elements(s->'comments') n where n ? 'voiceId'
  );
  update moajip.family_media set pending_slot = null
    where owner_id = new.user_id and pending_slot is not null
      and ((kind='photos' and id::text = any(photos)) or (kind='voice' and id::text = any(voices)));
  if (select count(*) from moajip.family_media where owner_id = new.user_id and pending_slot is null
       and ((kind='photos' and id::text = any(photos)) or (kind='voice' and id::text = any(voices))))
       <> cardinality(photos) + cardinality(voices) then
    raise exception 'INVALID_MEDIA' using errcode='P1001';
  end if;
  delete from moajip.family_media where owner_id = new.user_id and pending_slot is null
    and not ((kind='photos' and id::text = any(photos)) or (kind='voice' and id::text = any(voices)));
  return new;
end $$;
revoke all on function moajip.sync_family_media() from public;
grant execute on function moajip.sync_family_media() to moajip_runtime;
create or replace trigger sync_family_media after insert or update of state_json on moajip.family_states
  for each row execute function moajip.sync_family_media();
commit;
