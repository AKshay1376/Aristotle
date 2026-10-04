-- Run after the initial cloud migration to permit intentionally saved X sources.
alter table public.sources drop constraint if exists sources_type_check;
alter table public.sources add constraint sources_type_check
  check (type in ('youtube', 'article', 'webpage', 'x'));
