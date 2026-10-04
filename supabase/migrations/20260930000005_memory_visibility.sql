-- Apply after the semantic memory migration. Hide stale indexed rows as soon
-- as their underlying saved insight or project is soft-deleted, even before
-- the next index cleanup pass removes the row.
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
      and (scope_project_id is null or exists (
        select 1 from public.projects scoped
        where scoped.id = scope_project_id and scoped.user_id = m.user_id and scoped.deleted_at is null
      ))
      and (scope_project_id is null or m.project_id = scope_project_id or scope_project_id = any(m.project_ids))
      and (allowed_source_types is null or m.source_type = any(allowed_source_types))
      and (
        (m.source_type = 'saved_insight' and exists (
          select 1 from public.saved_insights s
          where s.id = m.source_id and s.user_id = m.user_id and s.deleted_at is null
        )) or
        (m.source_type = 'applied_result' and exists (
          select 1 from public.applied_results a
          where a.id = m.source_id and a.user_id = m.user_id
        )) or
        (m.source_type = 'project_context' and exists (
          select 1 from public.projects p
          where p.id = m.source_id and p.user_id = m.user_id and p.deleted_at is null
        ))
      )
  )
  select c.*, (0.8 * c.similarity + 0.2 * c.keyword_score)::double precision as score
  from candidates c
  order by score desc, c.similarity desc
  limit least(greatest(match_count, 1), 50);
$$;

revoke all on function public.search_memory(extensions.vector, text, text[], uuid, text[], integer) from public, anon;
grant execute on function public.search_memory(extensions.vector, text, text[], uuid, text[], integer) to authenticated;
