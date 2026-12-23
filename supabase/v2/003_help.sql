-- NADI database v2, file 3 of 7: neighbour help and donated goods.
-- Not a rescue channel: danger to life goes to 999.

-- help_requests -------------------------------------------------------------
-- Private: phone, posted_by, accepted_by. Only the two people involved get them,
-- through my_help_requests().
create table public.help_requests (
  id uuid primary key default gen_random_uuid(),
  posted_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  display_name text not null check (char_length(display_name) between 1 and 80),
  need text not null check (char_length(need) between 3 and 1000),
  area text not null check (char_length(area) between 2 and 150),
  phone text check (phone ~ '^\+?[0-9][0-9 -]{6,18}$'),
  tools_needed text check (char_length(tools_needed) <= 300),
  people_needed smallint check (people_needed between 1 and 100),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  status text not null default 'open' check (status in ('open', 'accepted', 'completed')),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accepted_has_a_volunteer check (status <> 'accepted' or accepted_by is not null),
  constraint open_has_no_volunteer check (status <> 'open' or accepted_by is null)
);
create index help_requests_posted_by_idx on public.help_requests (posted_by);
create index help_requests_accepted_by_idx on public.help_requests (accepted_by);
create index help_requests_created_at_idx on public.help_requests (created_at desc);
create trigger touch before update on public.help_requests
  for each row execute function private.touch_updated_at();
create trigger daily_limit before insert on public.help_requests
  for each row execute function private.limit_per_day('posted_by', '10');

-- A volunteer who deletes their account must not leave the person waiting forever.
create function private.reopen_without_volunteer()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.accepted_by is null then
    new.accepted_at := null;
    if new.status = 'accepted' then
      new.status := 'open';
    end if;
  end if;
  return new;
end;
$$;
create trigger reopen before update of accepted_by on public.help_requests
  for each row execute function private.reopen_without_volunteer();

alter table public.help_requests enable row level security;
grant select (id, display_name, need, area, tools_needed, people_needed, priority, status, created_at, updated_at)
  on public.help_requests to authenticated;
grant insert (display_name, need, area, phone, tools_needed, people_needed, priority)
  on public.help_requests to authenticated;
grant delete on public.help_requests to authenticated;
create policy "members read, hidden ones only by their owner" on public.help_requests for select to authenticated
  using (not is_hidden or posted_by = (select auth.uid()));
create policy "members ask" on public.help_requests for insert to authenticated
  with check (posted_by = (select auth.uid()));
create policy "owner cancels" on public.help_requests for delete to authenticated
  using (posted_by = (select auth.uid()));

create function public.my_help_requests()
returns setof public.help_requests
language sql stable security definer set search_path = ''
as $$
  select * from public.help_requests
  where posted_by = (select auth.uid())
     or accepted_by = (select auth.uid())
  order by created_at desc;
$$;

create function public.accept_help_request(p_id uuid)
returns public.help_requests
language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.help_requests;
begin
  -- One at a time per volunteer, so two quick taps cannot pass the limit together.
  perform pg_advisory_xact_lock(hashtextextended('accept' || auth.uid()::text, 0));
  if (select count(*) from public.help_requests
      where accepted_by = auth.uid() and status = 'accepted') >= 3 then
    raise exception 'too_many_active';
  end if;

  update public.help_requests
  set status = 'accepted', accepted_by = auth.uid(), accepted_at = now()
  where id = p_id and status = 'open' and not is_hidden and posted_by <> auth.uid()
  returning * into v_row;
  if not found then
    raise exception 'not_available';
  end if;

  insert into public.audit_log (actor_id, action, target_table, target_id)
  values (auth.uid(), 'accept', 'help_requests', p_id::text);
  return v_row;
end;
$$;

-- The phone number has done its job once the work is done.
create function public.complete_help_request(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.help_requests
  set status = 'completed', phone = null
  where id = p_id and status = 'accepted' and auth.uid() in (posted_by, accepted_by);
  if not found then
    raise exception 'not_available';
  end if;
end;
$$;

create function public.release_help_request(p_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.help_requests
  set accepted_by = null
  where id = p_id and status = 'accepted' and accepted_by = auth.uid();
  if not found then
    raise exception 'not_available';
  end if;
  insert into public.audit_log (actor_id, action, target_table, target_id)
  values (auth.uid(), 'release', 'help_requests', p_id::text);
end;
$$;

grant execute on function
  public.my_help_requests(), public.accept_help_request(uuid),
  public.complete_help_request(uuid), public.release_help_request(uuid)
  to authenticated;

-- help_messages -------------------------------------------------------------
create table public.help_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.help_requests (id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index help_messages_request_id_created_at_idx on public.help_messages (request_id, created_at);
create index help_messages_sender_id_idx on public.help_messages (sender_id);
create trigger daily_limit before insert on public.help_messages
  for each row execute function private.limit_per_day('sender_id', '500');

-- A new volunteer must not read what the asker told an earlier one.
create function private.can_read_help_message(p_request_id uuid, p_sent_at timestamptz)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.help_requests
    where id = p_request_id
      and (
        posted_by = (select auth.uid())
        or (accepted_by = (select auth.uid()) and p_sent_at >= accepted_at)
      )
  );
$$;
create function private.can_send_help_message(p_request_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.help_requests
    where id = p_request_id and status = 'accepted' and not is_hidden
      and (select auth.uid()) in (posted_by, accepted_by)
  );
$$;
grant execute on function
  private.can_read_help_message(uuid, timestamptz), private.can_send_help_message(uuid)
  to authenticated;

alter table public.help_messages enable row level security;
grant select on public.help_messages to authenticated;
grant insert (request_id, body) on public.help_messages to authenticated;
create policy "the two people involved read" on public.help_messages for select to authenticated
  using (private.can_read_help_message(request_id, created_at));
create policy "the two people involved write" on public.help_messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and private.can_send_help_message(request_id));

-- aid_posts -----------------------------------------------------------------
-- Private: user_id. The contact is for signed-in members, so it cannot be harvested anonymously.
create table public.aid_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('need', 'offer')),
  display_name text not null check (char_length(display_name) between 1 and 80),
  title text not null check (char_length(title) between 3 and 150),
  description text not null check (char_length(description) between 3 and 1000),
  area text not null check (char_length(area) between 2 and 150),
  category text not null check (char_length(category) <= 80),
  contact text check (char_length(contact) <= 100),
  is_fulfilled boolean not null default false,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index aid_posts_user_id_idx on public.aid_posts (user_id);
create index aid_posts_created_at_idx on public.aid_posts (created_at desc);
create trigger daily_limit before insert on public.aid_posts
  for each row execute function private.limit_per_day('user_id', '10');

alter table public.aid_posts enable row level security;
grant select (id, kind, display_name, title, description, area, category, is_fulfilled, created_at)
  on public.aid_posts to anon, authenticated;
grant select (contact) on public.aid_posts to authenticated;
grant insert (kind, display_name, title, description, area, category, contact)
  on public.aid_posts to authenticated;
grant update (is_fulfilled) on public.aid_posts to authenticated;
grant delete on public.aid_posts to authenticated;
create policy "everyone reads, hidden ones only by their owner" on public.aid_posts for select
  using (not is_hidden or user_id = (select auth.uid()));
create policy "members post" on public.aid_posts for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "owner marks fulfilled" on public.aid_posts for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner deletes" on public.aid_posts for delete to authenticated
  using (user_id = (select auth.uid()));

create function public.my_aid_posts()
returns setof public.aid_posts
language sql stable security definer set search_path = ''
as $$
  select * from public.aid_posts where user_id = (select auth.uid()) order by created_at desc;
$$;
grant execute on function public.my_aid_posts() to authenticated;
