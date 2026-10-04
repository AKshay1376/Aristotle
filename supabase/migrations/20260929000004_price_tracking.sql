-- Run after the product source migration. Tracking is opt-in and separate from saved insights.
create table public.tracked_products (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_product_id text not null,
  identity_hash text not null,
  retailer text not null,
  title text not null,
  brand text,
  model text,
  canonical_url text not null,
  image_url text,
  selected_variant jsonb not null default '{}'::jsonb,
  product_document jsonb not null,
  mode text not null check (mode in ('same_retailer', 'lowest_match')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  baseline_amount numeric(14, 2) check (baseline_amount >= 0),
  tracking_enabled boolean not null default true,
  last_check_status text not null default 'never'
    check (last_check_status in ('never', 'ok', 'no_match', 'provider_error', 'currency_mismatch', 'out_of_stock')),
  last_check_error text,
  last_checked_at timestamptz,
  next_check_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, identity_hash, mode)
);

create table public.price_snapshots (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tracked_product_id uuid not null,
  retailer text not null,
  listing_url text not null,
  amount numeric(14, 2) not null check (amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  original_amount numeric(14, 2) check (original_amount >= 0),
  availability text,
  seller text,
  match_confidence text not null check (match_confidence in ('source', 'exact', 'high')),
  captured_at timestamptz not null,
  foreign key (tracked_product_id, user_id) references public.tracked_products(id, user_id) on delete cascade
);

create table public.price_alerts (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  tracked_product_id uuid not null,
  type text not null check (type in ('target_price', 'percentage_drop')),
  target_amount numeric(14, 2) check (target_amount > 0),
  percentage_drop numeric(5, 2) check (percentage_drop > 0 and percentage_drop < 100),
  enabled boolean not null default true,
  condition_met boolean not null default false,
  last_triggered_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tracked_product_id, user_id) references public.tracked_products(id, user_id) on delete cascade,
  unique (id, user_id),
  check ((type = 'target_price' and target_amount is not null and percentage_drop is null) or
    (type = 'percentage_drop' and percentage_drop is not null and target_amount is null))
);

create table public.alert_events (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_id uuid not null,
  tracked_product_id uuid not null,
  title text not null,
  listing_url text not null,
  previous_price numeric(14, 2),
  current_price numeric(14, 2) not null check (current_price >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  triggered_at timestamptz not null,
  delivered_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'delivered', 'failed')),
  foreign key (alert_id, user_id) references public.price_alerts(id, user_id) on delete cascade,
  foreign key (tracked_product_id, user_id) references public.tracked_products(id, user_id) on delete cascade
);

create index tracked_products_due_idx on public.tracked_products(next_check_at) where tracking_enabled;
create index tracked_products_user_idx on public.tracked_products(user_id, updated_at desc);
create index price_snapshots_history_idx on public.price_snapshots(user_id, tracked_product_id, captured_at desc);
create index price_alerts_product_idx on public.price_alerts(user_id, tracked_product_id);
create index alert_events_pending_idx on public.alert_events(user_id, status, triggered_at);

alter table public.tracked_products enable row level security;
alter table public.price_snapshots enable row level security;
alter table public.price_alerts enable row level security;
alter table public.alert_events enable row level security;
revoke all on public.tracked_products, public.price_snapshots, public.price_alerts, public.alert_events from anon;
grant select, insert, update, delete on public.tracked_products, public.price_snapshots, public.price_alerts, public.alert_events to authenticated;

create policy tracked_products_owner on public.tracked_products for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy price_snapshots_owner on public.price_snapshots for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy price_alerts_owner on public.price_alerts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy alert_events_owner on public.alert_events for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
