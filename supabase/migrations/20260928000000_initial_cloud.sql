-- Run in the Supabase SQL editor. Every user-owned table has RLS and owner-scoped grants.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  type text,
  goals jsonb not null default '[]'::jsonb,
  context text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, user_id)
);

create table public.sources (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  normalized_url text not null,
  type text not null check (type in ('youtube', 'article', 'webpage')),
  title text not null,
  url text not null,
  video_id text,
  channel text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, normalized_url),
  unique (id, user_id)
);

create table public.saved_insights (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_id uuid not null,
  title text not null,
  content text not null,
  origin text not null check (origin in ('analysis', 'chat', 'page')),
  timestamp_seconds double precision,
  timestamp_label text,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  unique (id, user_id),
  foreign key (source_id, user_id) references public.sources(id, user_id)
);

create table public.project_insights (
  project_id uuid not null,
  insight_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (project_id, insight_id),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade,
  foreign key (insight_id, user_id) references public.saved_insights(id, user_id) on delete cascade
);

create table public.applied_results (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null,
  source_id uuid not null,
  source_type text not null,
  source_id_value text not null,
  result jsonb not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade,
  foreign key (source_id, user_id) references public.sources(id, user_id)
);

create index projects_user_updated_idx on public.projects (user_id, updated_at);
create index sources_user_idx on public.sources (user_id);
create index saved_insights_user_updated_idx on public.saved_insights (user_id, updated_at);
create index project_insights_user_idx on public.project_insights (user_id);
create index applied_results_user_idx on public.applied_results (user_id);

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.sources enable row level security;
alter table public.saved_insights enable row level security;
alter table public.project_insights enable row level security;
alter table public.applied_results enable row level security;

revoke all on public.profiles, public.projects, public.sources, public.saved_insights,
  public.project_insights, public.applied_results from anon;
grant select, insert, update, delete on public.profiles, public.projects, public.sources,
  public.saved_insights, public.project_insights, public.applied_results to authenticated;

create policy profiles_owner on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy projects_owner on public.projects for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy sources_owner on public.sources for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy saved_insights_owner on public.saved_insights for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy project_insights_owner on public.project_insights for all to authenticated
  using (user_id = (select auth.uid()) and exists (
    select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid())
  ) and exists (
    select 1 from public.saved_insights i where i.id = insight_id and i.user_id = (select auth.uid())
  ))
  with check (user_id = (select auth.uid()) and exists (
    select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid())
  ) and exists (
    select 1 from public.saved_insights i where i.id = insight_id and i.user_id = (select auth.uid())
  ));
create policy applied_results_owner on public.applied_results for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
