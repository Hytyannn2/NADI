-- NADI database v2, file 5 of 7: dialect words, and the one function officers use to decide.

create table public.dialect_corrections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  dialect_text text not null check (char_length(dialect_text) between 1 and 300),
  meaning text not null check (char_length(meaning) between 1 and 300),
  region text not null default 'kelantan' check (char_length(region) <= 20),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
create index dialect_corrections_user_id_idx on public.dialect_corrections (user_id);
create index dialect_corrections_status_idx on public.dialect_corrections (status);
create trigger daily_limit before insert on public.dialect_corrections
  for each row execute function private.limit_per_day('user_id', '100');

alter table public.dialect_corrections enable row level security;
grant select (id, dialect_text, meaning, region, status, created_at)
  on public.dialect_corrections to anon, authenticated;
grant insert (dialect_text, meaning, region) on public.dialect_corrections to authenticated;
create policy "everyone reads approved" on public.dialect_corrections for select
  using (status = 'approved');
create policy "sender and infra officers read the rest" on public.dialect_corrections for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_officer('infra_officer')));
create policy "members suggest" on public.dialect_corrections for insert to authenticated
  with check (user_id = (select auth.uid()));

-- The decision and its audit entry are one transaction: neither can happen without the other.
create function public.officer_review(p_queue text, p_id uuid, p_action text, p_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text := case p_queue
    when 'shelter_corrections' then 'bencana_officer'
    when 'help_requests' then 'bencana_officer'
    when 'aid_posts' then 'bencana_officer'
    when 'reports' then 'infra_officer'
    when 'dialect_corrections' then 'infra_officer'
  end;
  v_fix public.shelter_corrections;
begin
  if v_role is null or not private.is_officer(v_role) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  case p_queue || ':' || p_action
    when 'shelter_corrections:approve', 'shelter_corrections:reject' then
      update public.shelter_corrections
      set status = case p_action when 'approve' then 'approved' else 'rejected' end,
          reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(p_note, 300)
      where id = p_id and status = 'pending'
      returning * into v_fix;
      if found and p_action = 'approve' then
        update public.shelters
        set lat = v_fix.lat, lng = v_fix.lng, is_exact = true, near_place = null
        where id = v_fix.shelter_id;
      end if;
    when 'reports:verify' then
      update public.reports set status = 'verified' where id = p_id;
    when 'reports:resolve' then
      update public.reports set status = 'resolved' where id = p_id;
    when 'reports:reject' then
      update public.reports set status = 'rejected' where id = p_id;
    when 'dialect_corrections:approve' then
      update public.dialect_corrections set status = 'approved' where id = p_id;
    when 'dialect_corrections:reject' then
      update public.dialect_corrections set status = 'rejected' where id = p_id;
    when 'help_requests:hide' then
      update public.help_requests set is_hidden = true where id = p_id;
    when 'help_requests:show' then
      update public.help_requests set is_hidden = false where id = p_id;
    when 'aid_posts:hide' then
      update public.aid_posts set is_hidden = true where id = p_id;
    when 'aid_posts:show' then
      update public.aid_posts set is_hidden = false where id = p_id;
    else
      raise exception 'unknown_action';
  end case;
  if not found then
    raise exception 'not_found';
  end if;

  insert into public.audit_log (actor_id, action, target_table, target_id, details)
  values (auth.uid(), p_action, p_queue, p_id::text,
          jsonb_strip_nulls(jsonb_build_object('note', left(p_note, 300))));
end;
$$;
grant execute on function public.officer_review(text, uuid, text, text) to authenticated;
