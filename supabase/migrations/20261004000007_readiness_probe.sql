-- A public-key connectivity check that executes inside Postgres without reading user data.
-- Apply before deploying the server change; user-owned table grants and RLS stay untouched.
create function public.aristotle_readiness() returns boolean
language sql stable security invoker set search_path = pg_catalog as $$
  select true;
$$;

revoke all on function public.aristotle_readiness() from public, anon, authenticated;
grant execute on function public.aristotle_readiness() to anon;
