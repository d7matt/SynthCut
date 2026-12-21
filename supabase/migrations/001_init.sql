create extension if not exists pgcrypto;

create table if not exists public.brands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  name text not null,
  default_language text not null default 'en',
  brand_kit jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  kind text not null check (kind in ('photo', 'rough_video', 'hook_clip', 'voice', 'export')),
  storage_path text not null,
  duration_sec numeric(6,2),
  consent_verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'planning', 'generating', 'assembling', 'needs_review', 'done', 'failed')),
  aspect_ratio text not null default '9:16' check (aspect_ratio in ('9:16', '1:1', '16:9')),
  brief jsonb not null default '{}'::jsonb,
  retries int not null default 0,
  max_retries int not null default 2,
  estimated_cost_usd numeric(8,4) not null default 0,
  actual_cost_usd numeric(8,4) not null default 0,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.job_events (
  id bigserial primary key,
  job_id uuid not null references public.jobs(id) on delete cascade,
  stage text not null,
  provider text,
  cost_usd numeric(8,4) not null default 0,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_jobs_status_created on public.jobs(status, created_at);

alter table public.brands enable row level security;
alter table public.assets enable row level security;
alter table public.jobs enable row level security;
alter table public.job_events enable row level security;
