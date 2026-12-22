-- Private application schema. Only the server role receives privileges.
begin;
create schema if not exists moajip;
revoke all on schema moajip from public;

create table if not exists moajip.users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username ~ '^[a-z0-9_]{4,24}$'),
  password_hash text not null,
  phone_digest text unique,
  phone_verified_at timestamptz,
  auth_version integer not null default 1,
  created_at timestamptz not null default now()
);
create table if not exists moajip.sessions (
  digest text primary key,
  user_id uuid not null references moajip.users(id) on delete cascade,
  auth_version integer not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists sessions_owner on moajip.sessions(user_id);
create index if not exists sessions_expiry on moajip.sessions(expires_at);
create table if not exists moajip.challenges (
  digest text primary key,
  purpose text not null check (purpose in ('link','recover','reset')),
  user_id uuid not null references moajip.users(id) on delete cascade,
  auth_version integer not null,
  phone_digest text not null,
  session_digest text references moajip.sessions(digest) on delete cascade,
  verification_sid text,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  check ((purpose = 'link') = (session_digest is not null))
);
create index if not exists challenges_expiry on moajip.challenges(expires_at);
create table if not exists moajip.limits (
  key text primary key,
  hits integer not null,
  expires_at timestamptz not null
);
create index if not exists limits_expiry on moajip.limits(expires_at);
create table if not exists moajip.family_states (
  user_id uuid primary key references moajip.users(id) on delete cascade,
  state_json jsonb not null,
  version integer not null check (version > 0),
  updated_at timestamptz not null default now()
);
create table if not exists moajip.family_invitations (
  id uuid primary key,
  owner uuid not null references moajip.family_states(user_id) on delete cascade,
  guest uuid unique references moajip.users(id) on delete cascade,
  digest text not null unique,
  expires timestamptz not null,
  label varchar(32) not null,
  slot smallint not null check (slot between 1 and 16),
  unique(owner,slot), check (guest <> owner)
);
revoke all on all tables in schema moajip from public;
alter table moajip.users enable row level security;
alter table moajip.sessions enable row level security;
alter table moajip.challenges enable row level security;
alter table moajip.limits enable row level security;
alter table moajip.family_states enable row level security;
alter table moajip.family_invitations enable row level security;
commit;
