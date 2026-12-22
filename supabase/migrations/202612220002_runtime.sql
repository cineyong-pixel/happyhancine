-- Run once as the project administrator. Set a generated login password separately.
begin;
create role moajip_runtime nologin noinherit nocreatedb nocreaterole;
grant usage on schema moajip to moajip_runtime;
grant select, insert, update, delete on moajip.users to moajip_runtime;
create policy server_only on moajip.users for all to moajip_runtime using (true) with check (true);
grant select, insert, update, delete on moajip.sessions to moajip_runtime;
create policy server_only on moajip.sessions for all to moajip_runtime using (true) with check (true);
grant select, insert, update, delete on moajip.challenges to moajip_runtime;
create policy server_only on moajip.challenges for all to moajip_runtime using (true) with check (true);
grant select, insert, update, delete on moajip.limits to moajip_runtime;
create policy server_only on moajip.limits for all to moajip_runtime using (true) with check (true);
grant select, insert, update, delete on moajip.family_states to moajip_runtime;
create policy server_only on moajip.family_states for all to moajip_runtime using (true) with check (true);
grant select, insert, update, delete on moajip.family_invitations to moajip_runtime;
create policy server_only on moajip.family_invitations for all to moajip_runtime using (true) with check (true);
commit;
