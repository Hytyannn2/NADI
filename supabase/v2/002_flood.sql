-- NADI database v2, file 2 of 7: river sensors, shelters, flood zones, notices.
-- Everyone may read all of this without signing in.

-- sensors -------------------------------------------------------------------
-- Levels belong to one site: they are measured from that site's own reference point.
create table public.sensors (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 3 and 80),
  mode text not null check (mode in ('lab', 'demo', 'river')),
  river text,
  place text not null,
  district text,
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  reference_point text,
  warning_level_m real,
  danger_level_m real,
  levels_source text,
  stale_after_seconds integer not null default 60 check (stale_after_seconds > 0),
  is_active boolean not null default true,
  last_alert_at timestamptz,
  last_alert_risk text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (warning_level_m < danger_level_m),
  check ((warning_level_m is null) = (danger_level_m is null)),
  constraint river_site_needs_its_own_levels check (
    mode <> 'river'
    or (danger_level_m is not null and levels_source is not null and reference_point is not null)
  )
);
comment on column public.sensors.reference_point is 'What 0 m means at this site.';
comment on column public.sensors.levels_source is 'Who set the warning and danger levels, and from what.';
create trigger touch before update on public.sensors
  for each row execute function private.touch_updated_at();
create trigger audit after insert or update or delete on public.sensors
  for each row execute function private.audit_change();

alter table public.sensors enable row level security;
grant select on public.sensors to anon, authenticated, service_role;
grant insert, update on public.sensors to authenticated;
grant update (last_alert_at, last_alert_risk) on public.sensors to service_role;
create policy "everyone reads" on public.sensors for select using (true);
create policy "flood officers add" on public.sensors for insert to authenticated
  with check ((select private.is_officer('bencana_officer')));
create policy "flood officers change" on public.sensors for update to authenticated
  using ((select private.is_officer('bencana_officer')))
  with check ((select private.is_officer('bencana_officer')));

-- sensor_readings -----------------------------------------------------------
-- What the sensor measured, never what it means. Added by the server, changed by nobody.
create table public.sensor_readings (
  id bigint generated always as identity primary key,
  sensor_id uuid not null references public.sensors (id) on delete cascade,
  distance_cm real check (distance_cm >= 0),
  level_m real,
  rise_cm_hr real,
  is_fault boolean not null default false,
  battery_pct real check (battery_pct between 0 and 100),
  rssi_dbm real,
  temperature_c real,
  humidity_pct real check (humidity_pct between 0 and 100),
  pressure_hpa real,
  received_at timestamptz not null default now(),
  constraint fault_has_no_level check (is_fault = (level_m is null))
);
comment on column public.sensor_readings.distance_cm is 'Raw distance from the sensor to the water.';
comment on column public.sensor_readings.level_m is 'Calculated height above the site''s reference point. Null when the sensor is faulty.';
comment on column public.sensor_readings.received_at is 'Server time. The node has no clock.';
create index sensor_readings_sensor_id_received_at_idx
  on public.sensor_readings (sensor_id, received_at desc);

alter table public.sensor_readings enable row level security;
grant select on public.sensor_readings to anon, authenticated;
grant select, insert on public.sensor_readings to service_role;
create policy "everyone reads" on public.sensor_readings for select using (true);

-- The one place that turns a reading into a risk. "normal" never means safe, and a
-- missing, old or faulty reading always says so.
create view public.sensor_status with (security_invoker = true) as
select
  s.id, s.name, s.mode, s.river, s.place, s.district, s.lat, s.lng,
  s.reference_point, s.warning_level_m, s.danger_level_m, s.levels_source,
  r.distance_cm, r.level_m, r.rise_cm_hr, r.battery_pct, r.rssi_dbm,
  r.temperature_c, r.humidity_pct, r.pressure_hpa, r.received_at,
  case
    when r.id is null then 'no_data'
    when r.received_at < now() - make_interval(secs => s.stale_after_seconds) then 'stale'
    when r.is_fault then 'fault'
    when s.danger_level_m is null then 'not_rated'
    when r.level_m >= s.danger_level_m then 'danger'
    when r.level_m >= s.warning_level_m then 'warning'
    else 'normal'
  end as risk
from public.sensors s
left join lateral (
  select * from public.sensor_readings
  where sensor_id = s.id
  order by received_at desc
  limit 1
) r on true
where s.is_active;
grant select on public.sensor_status to anon, authenticated, service_role;

-- shelters ------------------------------------------------------------------
create table public.shelters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  district text not null check (district in (
    'Bachok', 'Gua Musang', 'Jeli', 'Kota Bharu', 'Kuala Krai',
    'Machang', 'Pasir Mas', 'Pasir Puteh', 'Tanah Merah', 'Tumpat'
  )),
  kind text not null,
  lat double precision not null check (lat between 4 and 7),
  lng double precision not null check (lng between 101 and 103),
  is_exact boolean not null default false,
  near_place text,
  capacity integer check (capacity > 0),
  capacity_source text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The same name exists in more than one district, so a name alone is not enough.
  unique (district, name),
  constraint capacity_needs_a_source check (capacity is null or capacity_source is not null)
);
comment on column public.shelters.is_exact is 'False: the pin only shows the sub-district, not the building.';
create trigger touch before update on public.shelters
  for each row execute function private.touch_updated_at();
create trigger audit after insert or update or delete on public.shelters
  for each row execute function private.audit_change();

alter table public.shelters enable row level security;
grant select on public.shelters to anon, authenticated, service_role;
grant insert, update on public.shelters to authenticated;
create policy "everyone reads" on public.shelters for select using (true);
create policy "flood officers add" on public.shelters for insert to authenticated
  with check ((select private.is_officer('bencana_officer')));
create policy "flood officers change" on public.shelters for update to authenticated
  using ((select private.is_officer('bencana_officer')))
  with check ((select private.is_officer('bencana_officer')));

-- shelter_corrections -------------------------------------------------------
-- A resident suggests a better pin; an officer decides (officer_review, file 5).
create table public.shelter_corrections (
  id uuid primary key default gen_random_uuid(),
  shelter_id uuid not null references public.shelters (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lat double precision not null check (lat between 4 and 7),
  lng double precision not null check (lng between 101 and 103),
  notes text check (char_length(notes) <= 300),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);
create index shelter_corrections_shelter_id_idx on public.shelter_corrections (shelter_id);
create index shelter_corrections_user_id_idx on public.shelter_corrections (user_id);
create index shelter_corrections_reviewed_by_idx on public.shelter_corrections (reviewed_by);
create index shelter_corrections_pending_idx on public.shelter_corrections (created_at)
  where status = 'pending';
create trigger daily_limit before insert on public.shelter_corrections
  for each row execute function private.limit_per_day('user_id', '20');

alter table public.shelter_corrections enable row level security;
grant select on public.shelter_corrections to authenticated;
grant insert (shelter_id, lat, lng, notes) on public.shelter_corrections to authenticated;
create policy "sender and flood officers read" on public.shelter_corrections for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_officer('bencana_officer')));
create policy "members suggest" on public.shelter_corrections for insert to authenticated
  with check (user_id = (select auth.uid()));

-- flood_zones ---------------------------------------------------------------
-- Starts empty. The old figures had no source, and "low risk" can be read as "safe".
create table public.flood_zones (
  id uuid primary key default gen_random_uuid(),
  district text not null,
  area text not null,
  river text,
  risk text not null check (risk in ('critical', 'high', 'moderate', 'low')),
  note text,
  source_name text not null check (source_name <> ''),
  source_url text,
  source_date date not null,
  created_at timestamptz not null default now(),
  unique (district, area)
);
create trigger audit after insert or update or delete on public.flood_zones
  for each row execute function private.audit_change();

alter table public.flood_zones enable row level security;
grant select on public.flood_zones to anon, authenticated, service_role;
grant insert, update, delete on public.flood_zones to authenticated;
create policy "everyone reads" on public.flood_zones for select using (true);
create policy "flood officers add" on public.flood_zones for insert to authenticated
  with check ((select private.is_officer('bencana_officer')));
create policy "flood officers change" on public.flood_zones for update to authenticated
  using ((select private.is_officer('bencana_officer')))
  with check ((select private.is_officer('bencana_officer')));
create policy "flood officers delete" on public.flood_zones for delete to authenticated
  using ((select private.is_officer('bencana_officer')));

-- notices -------------------------------------------------------------------
create table public.notices (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('flood', 'info', 'maintenance')),
  title text not null check (char_length(title) between 3 and 150),
  body text not null check (char_length(body) <= 2000),
  district text,
  source_name text not null check (source_name <> ''),
  source_url text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz check (ends_at > starts_at),
  created_at timestamptz not null default now()
);
create index notices_starts_at_idx on public.notices (starts_at desc);
create trigger audit after insert or update or delete on public.notices
  for each row execute function private.audit_change();

alter table public.notices enable row level security;
grant select on public.notices to anon, authenticated, service_role;
grant insert, update, delete on public.notices to authenticated;
create policy "everyone reads" on public.notices for select using (true);
create policy "flood officers add" on public.notices for insert to authenticated
  with check ((select private.is_officer('bencana_officer')));
create policy "flood officers change" on public.notices for update to authenticated
  using ((select private.is_officer('bencana_officer')))
  with check ((select private.is_officer('bencana_officer')));
create policy "flood officers delete" on public.notices for delete to authenticated
  using ((select private.is_officer('bencana_officer')));
