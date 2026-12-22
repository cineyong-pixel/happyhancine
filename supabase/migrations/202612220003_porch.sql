-- Server-only neighborhood lights. No names or free-form messages are stored.
begin;
create table if not exists moajip.porch_visitors (
  token_hash text primary key,
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index if not exists porch_visitor_expiry on moajip.porch_visitors(expires_at);

create table if not exists moajip.porch_lights (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references moajip.family_states(user_id) on delete cascade,
  target_id varchar(80) not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  closed_at timestamptz
);
create unique index if not exists porch_open_target on moajip.porch_lights(owner_id,target_id) where closed_at is null;
create index if not exists porch_open_expiry on moajip.porch_lights(expires_at) where closed_at is null;
create index if not exists porch_history on moajip.porch_lights(owner_id,created_at);

-- Slots make both caps race-safe. An expired guest cookie never deletes a delivered card.
create table if not exists moajip.porch_postcards (
  id uuid primary key default gen_random_uuid(),
  light_id uuid not null references moajip.porch_lights(id) on delete cascade,
  visitor_hash text not null,
  message_id text not null check (message_id in ('held-on','good-news','take-a-breath','little-step','cheering-you','warm-moment')),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  sent_day date generated always as ((created_at at time zone 'Asia/Seoul')::date) stored,
  day_slot smallint not null check (day_slot between 1 and 10),
  light_slot smallint not null check (light_slot between 1 and 50),
  unique (visitor_hash,light_id),
  unique (visitor_hash,sent_day,day_slot),
  unique (light_id,light_slot)
);

do $$
declare t text;
begin
  foreach t in array array['porch_visitors','porch_lights','porch_postcards'] loop
    execute format('alter table moajip.%I enable row level security',t);
    execute format('revoke all on moajip.%I from public',t);
    if not exists (select from pg_policies where schemaname='moajip' and tablename=t and policyname='server_only') then
      execute format('create policy server_only on moajip.%I for all to moajip_runtime using (true) with check (true)',t);
    end if;
  end loop;
end $$;
grant select,insert,delete on moajip.porch_visitors to moajip_runtime;
grant select,insert,update(closed_at) on moajip.porch_lights to moajip_runtime;
grant select,insert,update(seen_at) on moajip.porch_postcards to moajip_runtime;
commit;
