-- NADI database v2, file 6 of 7: frozen features, and live updates.

-- Jobs and marketplace are frozen by the owner: kept, no new work. Only the server may touch
-- them, exactly as before.
create table public.job_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  employer text not null,
  category text not null,
  description text,
  place text not null,
  district text,
  state text,
  lat double precision,
  lng double precision,
  wage_myr numeric(10, 2) not null check (wage_myr >= 0),
  wage_type text not null check (wage_type in ('hourly', 'daily', 'monthly')),
  apply_url text,
  whatsapp text,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index job_posts_user_id_idx on public.job_posts (user_id);
alter table public.job_posts enable row level security;
grant select, insert, update, delete on public.job_posts to service_role;

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  category text not null,
  description text,
  place text not null,
  district text,
  state text,
  lat double precision,
  lng double precision,
  operating_hours text,
  whatsapp text,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index vendors_user_id_idx on public.vendors (user_id);
alter table public.vendors enable row level security;
grant select, insert, update, delete on public.vendors to service_role;

-- Live updates only for tables where every reader may see every column. Tables with private
-- columns stay out: a mistake there would push private data to every open phone.
alter publication supabase_realtime add table public.sensor_readings, public.help_messages;
