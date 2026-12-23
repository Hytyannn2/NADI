-- NADI database v2, file 1 of 7: ground rules and shared helpers.
--
-- How access works in every file:
--   * RLS decides which ROWS a person may touch. It is on for every table.
--   * Column grants decide which COLUMNS. A private column is simply never granted,
--     so asking for it is an error, not an empty value.
--   * Private rows and columns are handed out only by the small functions that check who is asking.
--   * "Who sent this" columns default to auth.uid() and cannot be set by the client.

create schema private;
comment on schema private is 'Helpers for policies and triggers. Not exposed through the API.';

-- Supabase may grant every new table to the public API roles. Start from nothing instead;
-- each table below grants exactly what it needs.
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges revoke execute on functions from public;

-- Officer roles live in auth.users.raw_app_meta_data.role, which users cannot edit:
--   super_admin | bencana_officer | infra_officer
-- Read from the table, not the login token, so removing an officer works at once.
create function private.is_officer(p_role text default 'super_admin')
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users
    where id = (select auth.uid())
      and raw_app_meta_data ->> 'role' in ('super_admin', p_role)
  );
$$;
grant execute on function private.is_officer(text) to authenticated;

create function private.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Usage: before insert ... execute function private.limit_per_day('<user column>', '<max rows>')
-- The API has its own rate limit, but a signed-in user can also call the database directly.
create function private.limit_per_day()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := (to_jsonb(new) ->> tg_argv[0])::uuid;
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || v_user::text, 0));
  execute format(
    'select count(*) from public.%I where %I = $1 and created_at > now() - interval ''1 day''',
    tg_table_name, tg_argv[0]
  ) into v_count using v_user;
  if v_count >= tg_argv[1]::integer then
    raise exception 'daily_limit_reached';
  end if;
  return new;
end;
$$;

-- Written only by the database itself (triggers and functions below), so nobody can skip or edit it.
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_table text not null,
  target_id text not null,
  details jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_actor_id_idx on public.audit_log (actor_id);
create index audit_log_created_at_idx on public.audit_log (created_at desc);
alter table public.audit_log enable row level security;
grant select on public.audit_log to authenticated, service_role;
create policy "officers read their own entries, super admin reads all"
  on public.audit_log for select to authenticated
  using (
    (select private.is_officer())
    or (
      actor_id = (select auth.uid())
      and ((select private.is_officer('bencana_officer')) or (select private.is_officer('infra_officer')))
    )
  );

-- For tables that officers edit directly.
create function private.audit_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is not null then
    insert into public.audit_log (actor_id, action, target_table, target_id, details)
    values (
      auth.uid(), lower(tg_op), tg_table_name,
      case when tg_op = 'DELETE' then old.id else new.id end::text,
      jsonb_strip_nulls(jsonb_build_object(
        'old', case when tg_op <> 'INSERT' then to_jsonb(old) end,
        'new', case when tg_op <> 'DELETE' then to_jsonb(new) end
      ))
    );
  end if;
  return null;
end;
$$;
