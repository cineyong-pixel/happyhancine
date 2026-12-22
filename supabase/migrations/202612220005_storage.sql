-- Provision the private moajip-family bucket in Supabase Storage separately.
-- File operations use its HTTP API. This migration only touches app metadata.
begin;
alter table moajip.family_media
  add column if not exists object_key text,
  add column if not exists storage_bytes integer,
  add column if not exists storage_ready boolean not null default true,
  alter column content drop not null;

do $$
begin
  if not exists (select from pg_constraint where conrelid = 'moajip.family_media'::regclass
                 and conname = 'media_location') then
    alter table moajip.family_media add constraint media_location check (
      (content is not null and object_key is null and storage_bytes is null and storage_ready)
      or (content is null and object_key is not null and storage_bytes is not null
          and object_key = owner_id::text || '/' || kind || '/' || id::text
          and (storage_ready or pending_slot is not null)
          and ((kind = 'photos' and mime in ('image/jpeg','image/png','image/webp') and storage_bytes between 1 and 5242880)
            or (kind = 'voice' and mime in ('audio/webm','audio/mp4') and storage_bytes between 12 and 1048576)))
    );
  end if;
end $$;
grant update(storage_ready) on moajip.family_media to moajip_runtime;

-- Deleting metadata must commit before any Storage delete. Never cascade this
-- outbox when a family goes away. A crash between the two operations is safe.
create table if not exists moajip.media_deletes (
  object_key text primary key check (object_key ~ '^[0-9a-f-]{36}/(photos|voice)/[0-9a-f-]{36}$'),
  retry_after timestamptz not null default now()
);
create index if not exists media_deletes_due on moajip.media_deletes(retry_after);
alter table moajip.media_deletes enable row level security;
revoke all on moajip.media_deletes from public;
do $$
begin
  if not exists (select from pg_policies where schemaname='moajip' and tablename='media_deletes' and policyname='server_only') then
    create policy server_only on moajip.media_deletes for all to moajip_runtime using (true) with check (true);
  end if;
end $$;
grant select, insert, update(retry_after), delete on moajip.media_deletes to moajip_runtime;

create or replace function moajip.queue_media_delete() returns trigger
language plpgsql security invoker set search_path = pg_catalog, moajip as $$
begin
  -- If the owner disappears mid-upload, let the outstanding write finish first.
  insert into moajip.media_deletes (object_key, retry_after)
    values (old.object_key, case when old.storage_ready then now() else now() + interval '2 minutes' end)
    on conflict do nothing;
  return old;
end $$;
revoke all on function moajip.queue_media_delete() from public;
grant execute on function moajip.queue_media_delete() to moajip_runtime;
create or replace trigger queue_media_delete after delete on moajip.family_media
  for each row when (old.object_key is not null) execute function moajip.queue_media_delete();
commit;
