-- Internal hosted worker coordination only. No user data and no browser access.
create table public.tracking_scheduler_lease (
  id boolean primary key default true check (id),
  holder uuid not null,
  expires_at timestamptz not null
);
alter table public.tracking_scheduler_lease enable row level security;
revoke all on public.tracking_scheduler_lease from public, anon, authenticated;
grant all on public.tracking_scheduler_lease to service_role;

create function public.claim_tracking_scheduler(holder uuid) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
declare acquired boolean;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Unauthorized scheduler'; end if;
  insert into public.tracking_scheduler_lease(id, holder, expires_at)
    values(true, claim_tracking_scheduler.holder, now() + interval '180 seconds')
    on conflict(id) do update set holder = excluded.holder, expires_at = excluded.expires_at
    where tracking_scheduler_lease.expires_at < now()
    returning true into acquired;
  return coalesce(acquired, false);
end;
$$;

create function public.release_tracking_scheduler(holder uuid) returns void
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'Unauthorized scheduler'; end if;
  delete from public.tracking_scheduler_lease where id = true and tracking_scheduler_lease.holder = release_tracking_scheduler.holder;
end;
$$;
revoke all on function public.claim_tracking_scheduler(uuid) from public, anon, authenticated;
revoke all on function public.release_tracking_scheduler(uuid) from public, anon, authenticated;
grant execute on function public.claim_tracking_scheduler(uuid) to service_role;
grant execute on function public.release_tracking_scheduler(uuid) to service_role;
