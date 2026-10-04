-- Run after the X source migration to permit intentionally saved product sources.
alter table public.sources drop constraint if exists sources_type_check;
alter table public.sources add constraint sources_type_check
  check (type in ('youtube', 'article', 'webpage', 'x', 'product'));
