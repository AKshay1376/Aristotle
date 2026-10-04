-- Apply after 20260928000000_initial_cloud.sql. Requires pgvector in extensions.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table public.memory_items (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('saved_insight', 'applied_result', 'project_context')),
  source_id uuid not null,
  project_id uuid,
  project_ids uuid[] not null default '{}',
  title text not null,
  content text not null,
  source_title text,
  source_url text,
  source_timestamp_seconds double precision,
  origin text not null,
  metadata jsonb not null default '{}'::jsonb,
  embedding extensions.vector(768) not null,
  embedding_model text not null,
  content_hash text not null,
  source_updated_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source_type, source_id),
  foreign key (project_id, user_id) references public.projects(id, user_id) on delete cascade
);

create index memory_items_owner_idx on public.memory_items (user_id, source_type, source_id);
create index memory_items_project_ids_idx on public.memory_items using gin (project_ids);
create index memory_items_embedding_idx on public.memory_items using hnsw (embedding extensions.vector_cosine_ops);

alter table public.memory_items enable row level security;
revoke all on public.memory_items from anon;
grant select, insert, update, delete on public.memory_items to authenticated;

-- The source and every project reference must belong to this same user.
create policy memory_items_owner on public.memory_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      (source_type = 'saved_insight' and exists (
        select 1 from public.saved_insights s
        where s.id = source_id and s.user_id = (select auth.uid()) and s.deleted_at is null
      )) or
      (source_type = 'applied_result' and exists (
        select 1 from public.applied_results a
        where a.id = source_id and a.user_id = (select auth.uid())
      )) or
      (source_type = 'project_context' and exists (
        select 1 from public.projects p
        where p.id = source_id and p.user_id = (select auth.uid()) and p.deleted_at is null
      ))
    )
    and (project_id is null or exists (
      select 1 from public.projects p
      where p.id = project_id and p.user_id = (select auth.uid()) and p.deleted_at is null
    ))
    and not exists (
      select 1 from unnest(project_ids) linked_id
      where not exists (
        select 1 from public.projects p
        where p.id = linked_id and p.user_id = (select auth.uid()) and p.deleted_at is null
      )
    )
  );

-- SECURITY INVOKER preserves the caller's RLS. Explicit owner filtering is defense in depth.
create or replace function public.search_memory(
  query_embedding extensions.vector(768),
  required_embedding_model text,
  query_terms text[] default '{}',
  scope_project_id uuid default null,
  allowed_source_types text[] default null,
  match_count integer default 12
)
returns table (
  id uuid, title text, content text, source_type text, source_id uuid,
  project_id uuid, project_ids uuid[], source_title text, source_url text,
  source_timestamp_seconds double precision, origin text,
  similarity double precision, keyword_score double precision, score double precision
)
language sql stable security invoker
set search_path = public, extensions
as $$
  with candidates as (
    select m.id, m.title, m.content, m.source_type, m.source_id,
      m.project_id, m.project_ids, m.source_title, m.source_url,
      m.source_timestamp_seconds, m.origin,
      greatest(0, 1 - (m.embedding <=> query_embedding))::double precision as similarity,
      (select count(*)::double precision from unnest(query_terms) term
       where length(term) >= 2 and position(lower(term) in lower(m.title || ' ' || m.content)) > 0)
       / greatest(1, cardinality(query_terms)) as keyword_score
    from public.memory_items m
    where m.user_id = (select auth.uid())
      and m.embedding_model = required_embedding_model
      and (scope_project_id is null or m.project_id = scope_project_id or scope_project_id = any(m.project_ids))
      and (allowed_source_types is null or m.source_type = any(allowed_source_types))
  )
  select c.*, (0.8 * c.similarity + 0.2 * c.keyword_score)::double precision as score
  from candidates c
  order by score desc, c.similarity desc
  limit least(greatest(match_count, 1), 50);
$$;

revoke all on function public.search_memory(extensions.vector, text, text[], uuid, text[], integer) from public, anon;
grant execute on function public.search_memory(extensions.vector, text, text[], uuid, text[], integer) to authenticated;
