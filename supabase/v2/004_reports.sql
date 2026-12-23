-- NADI database v2, file 4 of 7: complaints (Aduan) and automatic pothole detections.
--
-- The public sees: category, status, severity, agency, area name and a rough position.
-- Private: who sent it, exact position, title, original words, photo, AI output, phone sensor data.
-- The sender gets their own through my_reports(), officers through officer_reports().

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null default 'form' check (source in ('form', 'detector')),
  category text not null check (category in ('jalan', 'saliran', 'lampu', 'sampah', 'pokok', 'kemudahan', 'lain')),
  status text not null default 'pending' check (status in ('pending', 'verified', 'resolved', 'rejected')),
  severity smallint check (severity between 1 and 5),
  urgency text check (urgency in ('low', 'medium', 'high')),
  agency text check (char_length(agency) <= 120),
  area_name text check (char_length(area_name) <= 150),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  -- Three decimals is a grid of about 110 m: enough for a map, not enough to find a house.
  lat_approx numeric(6, 3) generated always as (round(lat::numeric, 3)) stored,
  lng_approx numeric(6, 3) generated always as (round(lng::numeric, 3)) stored,
  title text not null check (char_length(title) between 1 and 200),
  original_text text check (char_length(original_text) <= 5000),
  user_correction text check (char_length(user_correction) <= 1000),
  photo text check (char_length(photo) <= 4000000),
  ai_analysis jsonb,
  ai_confidence real check (ai_confidence between 0 and 1),
  detector_data jsonb,
  cluster_id uuid,
  confirmations integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.reports.area_name is 'PUBLIC. Village or sub-district only, never a street address.';
comment on column public.reports.photo is 'Data URL. ponytail: move to Supabase Storage when photos fill the database.';
create index reports_user_id_idx on public.reports (user_id);
create index reports_created_at_idx on public.reports (created_at desc);
create index reports_status_idx on public.reports (status);
create index reports_cluster_id_idx on public.reports (cluster_id);
create index reports_detector_position_idx on public.reports (lat, lng) where source = 'detector';
create trigger touch before update on public.reports
  for each row execute function private.touch_updated_at();
create trigger daily_limit before insert on public.reports
  for each row execute function private.limit_per_day('user_id', '300');

alter table public.reports enable row level security;
grant select (id, source, category, status, severity, urgency, agency, area_name,
              lat_approx, lng_approx, confirmations, created_at, updated_at)
  on public.reports to anon, authenticated;
grant insert (source, category, severity, urgency, agency, area_name, lat, lng, title,
              original_text, photo, ai_analysis, ai_confidence, detector_data)
  on public.reports to authenticated;
grant update (user_correction) on public.reports to authenticated;
grant delete on public.reports to authenticated;
create policy "everyone reads, rejected ones only by their owner" on public.reports for select
  using (status <> 'rejected' or user_id = (select auth.uid()));
create policy "members report" on public.reports for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "owner corrects the text" on public.reports for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owner deletes" on public.reports for delete to authenticated
  using (user_id = (select auth.uid()));

create function public.my_reports()
returns setof public.reports
language sql stable security definer set search_path = ''
as $$
  select * from public.reports where user_id = (select auth.uid()) order by created_at desc;
$$;
create function public.officer_reports()
returns setof public.reports
language sql stable security definer set search_path = ''
as $$
  select * from public.reports where (select private.is_officer('infra_officer')) order by created_at desc;
$$;
grant execute on function public.my_reports(), public.officer_reports() to authenticated;

-- Pothole detections within 15 m and 48 hours are one pothole. It is verified once enough
-- different people hit it: 3 in Kota Bharu town, 2 elsewhere.
create function private.cluster_detection()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_cluster uuid;
  v_people integer;
  v_needed integer := case
    when new.lat between 6.08 and 6.18 and new.lng between 102.22 and 102.30 then 3 else 2 end;
begin
  -- ponytail: one lock for all detections; lock per map tile if they ever queue up.
  perform pg_advisory_xact_lock(hashtextextended('cluster_detection', 0));

  -- Flat-earth distance in metres: exact enough at 15 m.
  select cluster_id into v_cluster
  from public.reports
  where source = 'detector' and cluster_id is not null
    and created_at > now() - interval '48 hours'
    and lat between new.lat - 0.001 and new.lat + 0.001
    and lng between new.lng - 0.001 and new.lng + 0.001
    and sqrt(power((lat - new.lat) * 111320, 2)
           + power((lng - new.lng) * 111320 * cos(radians(new.lat)), 2)) <= 15
  order by created_at
  limit 1;
  v_cluster := coalesce(v_cluster, gen_random_uuid());

  update public.reports set cluster_id = v_cluster where id = new.id;
  select count(distinct user_id) into v_people from public.reports where cluster_id = v_cluster;
  update public.reports
  set confirmations = v_people,
      status = case when status = 'pending' and v_people >= v_needed then 'verified' else status end
  where cluster_id = v_cluster;
  return null;
end;
$$;
create trigger cluster after insert on public.reports
  for each row when (new.source = 'detector') execute function private.cluster_detection();
