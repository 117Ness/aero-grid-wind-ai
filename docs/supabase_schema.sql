-- Aero-Grid Wind AI: Phase 2 IoT Telemetry Schema (Supabase Postgres)
-- Run this in the Supabase SQL Editor to enable live telemetry streaming.

create table if not exists public.telemetry_readings (
    id bigint generated always as identity primary key,
    site_id text not null,
    wind_speed_ms double precision not null,
    power_w double precision not null,
    rotor_rpm double precision,
    wind_dir_deg double precision,
    recorded_at timestamptz not null default now()
);

create index if not exists idx_telemetry_readings_site_time
    on public.telemetry_readings (site_id, recorded_at desc);

-- Enable Row Level Security with read access for the Next.js dashboard
alter table public.telemetry_readings enable row level security;

create policy "Allow public read access to telemetry_readings"
    on public.telemetry_readings
    for select
    using (true);

-- Enable Supabase Realtime postgres_changes (INSERT) broadcasts
alter publication supabase_realtime add table public.telemetry_readings;
