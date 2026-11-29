-- Shared Postgres Schema for PulsePass Customer Storefront & Admin Operations
-- Designed for safe multi-app sharing:
--   * Storefront uses anon/authenticated JWTs subject to strict RLS.
--   * Separate private Admin/Operations app uses service_role or dedicated admin edge functions.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helper: unique 8-character uppercase referral code (prefix PP + 6 chars)
-- ---------------------------------------------------------------------------
create or replace function public.generate_referral_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  candidate text;
  i integer;
  exists_already boolean;
begin
  loop
    candidate := 'PP';
    for i in 1..6 loop
      candidate := candidate || substr(alphabet, 1 + floor(random() * length(alphabet))::integer, 1);
    end loop;

    select exists(
      select 1 from public.profiles where referral_code = candidate
    ) into exists_already;

    exit when not exists_already;
  end loop;

  return candidate;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  service_username text unique,
  referral_code text not null unique default public.generate_referral_code(),
  referred_by_user_id uuid references public.profiles(id) on delete set null,
  referral_reward_claimed boolean not null default false,
  subscription_status text not null default 'inactive'
    check (subscription_status in ('inactive', 'trialing', 'active', 'past_due', 'canceled', 'expired')),
  active_plan text
    check (active_plan in ('plan_1m', 'plan_3m', 'plan_1y', 'trial_1d') or active_plan is null),
  current_period_end timestamptz,
  free_months_earned integer not null default 0 check (free_months_earned >= 0),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  trial_used boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_no_self_referral check (referred_by_user_id is null or referred_by_user_id <> id)
);

-- ---------------------------------------------------------------------------
-- 2. orders
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  stripe_session_id text not null unique,
  stripe_payment_intent_id text,
  stripe_subscription_id text,
  order_type text not null
    check (order_type in ('plan_1m', 'plan_3m', 'plan_1y', 'trial_1d', 'password_reset')),
  amount_cents integer not null check (amount_cents >= 0),
  status text not null default 'pending'
    check (status in ('pending', 'paid_verified', 'provisioning', 'active', 'failed')),
  payment_double_checked_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 3. fulfillment_jobs
-- ---------------------------------------------------------------------------
create table if not exists public.fulfillment_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  job_type text not null
    check (job_type in ('create_account', 'extend_month', 'password_reset', 'activate_trial')),
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'failed', 'manual_review')),
  manual_approval_required boolean not null default false,
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prevent duplicate fulfillment jobs from webhook retries for the same order/user/type
create unique index if not exists idx_fulfillment_jobs_idempotent
  on public.fulfillment_jobs (order_id, user_id, job_type)
  where order_id is not null;

-- ---------------------------------------------------------------------------
-- 4. referral_ledger
-- ---------------------------------------------------------------------------
create table if not exists public.referral_ledger (
  id uuid primary key default gen_random_uuid(),
  referrer_user_id uuid not null references public.profiles(id) on delete cascade,
  referred_user_id uuid not null unique references public.profiles(id) on delete cascade,
  triggering_order_id uuid references public.orders(id) on delete set null,
  reward_months integer not null default 1 check (reward_months > 0),
  status text not null default 'pending_payment'
    check (status in ('pending_payment', 'earned', 'applied_at_warehouse')),
  stripe_credit_applied_at timestamptz,
  stripe_credit_reference text,
  created_at timestamptz not null default now(),
  constraint referral_ledger_no_self check (referrer_user_id <> referred_user_id)
);

-- ---------------------------------------------------------------------------
-- 5. support_messages
-- ---------------------------------------------------------------------------
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  sender text not null check (sender in ('customer', 'agent')),
  message text not null check (char_length(trim(message)) > 0 and char_length(message) <= 4000),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index if not exists idx_profiles_referral_code_upper on public.profiles (upper(referral_code));
create index if not exists idx_orders_user_created on public.orders (user_id, created_at desc);
create index if not exists idx_orders_status on public.orders (status);
create index if not exists idx_fulfillment_jobs_status_created on public.fulfillment_jobs (status, created_at asc);
create index if not exists idx_fulfillment_jobs_user on public.fulfillment_jobs (user_id);
create index if not exists idx_referral_ledger_referrer_status on public.referral_ledger (referrer_user_id, status);
create index if not exists idx_support_messages_user_created on public.support_messages (user_id, created_at asc);

-- ---------------------------------------------------------------------------
-- Timestamp & Integrity Triggers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_fulfillment_jobs_updated_at on public.fulfillment_jobs;
create trigger trg_fulfillment_jobs_updated_at
  before update on public.fulfillment_jobs
  for each row execute function public.set_updated_at();

-- Prevent authenticated customers from tampering with billing, referral, or subscription columns
create or replace function public.prevent_profile_tampering()
returns trigger
language plpgsql
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'authenticated' then
    if new.id is distinct from old.id
      or new.referral_code is distinct from old.referral_code
      or new.referred_by_user_id is distinct from old.referred_by_user_id
      or new.referral_reward_claimed is distinct from old.referral_reward_claimed
      or new.subscription_status is distinct from old.subscription_status
      or new.active_plan is distinct from old.active_plan
      or new.current_period_end is distinct from old.current_period_end
      or new.free_months_earned is distinct from old.free_months_earned
      or new.stripe_customer_id is distinct from old.stripe_customer_id
      or new.stripe_subscription_id is distinct from old.stripe_subscription_id
      or new.trial_used is distinct from old.trial_used
      or new.created_at is distinct from old.created_at
    then
      raise exception 'Restricted profile columns can only be updated by service_role';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_prevent_tampering on public.profiles;
create trigger trg_profiles_prevent_tampering
  before update on public.profiles
  for each row execute function public.prevent_profile_tampering();

-- Auto-create profile + lock optional referral code on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_username text;
  clean_username text;
  raw_ref text;
  referrer_id uuid;
begin
  raw_username := trim(coalesce(new.raw_user_meta_data ->> 'service_username', ''));
  if raw_username <> '' then
    clean_username := left(regexp_replace(raw_username, '[^a-zA-Z0-9._-]', '', 'g'), 32);
    if char_length(clean_username) < 3 then
      clean_username := null;
    end if;
  else
    clean_username := null;
  end if;

  raw_ref := upper(trim(coalesce(new.raw_user_meta_data ->> 'referral_code', '')));
  if raw_ref <> '' then
    select p.id
      into referrer_id
      from public.profiles p
     where upper(p.referral_code) = raw_ref
       and p.id <> new.id
     limit 1;
  end if;

  insert into public.profiles (
    id,
    email,
    service_username,
    referred_by_user_id
  )
  values (
    new.id,
    coalesce(new.email, ''),
    clean_username,
    referrer_id
  )
  on conflict (id) do nothing;

  if referrer_id is not null then
    insert into public.referral_ledger (
      referrer_user_id,
      referred_user_id,
      reward_months,
      status
    )
    values (
      referrer_id,
      new.id,
      1,
      'pending_payment'
    )
    on conflict (referred_user_id) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Atomic helper for crediting earned free months (service_role only)
create or replace function public.increment_free_months_earned(
  target_user_id uuid,
  months_delta integer default 1
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  new_total integer;
begin
  if months_delta <= 0 then
    raise exception 'months_delta must be positive';
  end if;

  update public.profiles
     set free_months_earned = free_months_earned + months_delta
   where id = target_user_id
  returning free_months_earned into new_total;

  return coalesce(new_total, 0);
end;
$$;

revoke all on function public.increment_free_months_earned(uuid, integer) from public, anon, authenticated;
grant execute on function public.increment_free_months_earned(uuid, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Strict Row-Level Security (RLS)
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.fulfillment_jobs enable row level security;
alter table public.referral_ledger enable row level security;
alter table public.support_messages enable row level security;

-- profiles: owner read + restricted self-update (guarded by trg_profiles_prevent_tampering)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

revoke insert, delete on public.profiles from anon, authenticated;

-- orders: owner read-only; mutations exclusively via service_role Edge Functions
drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own"
  on public.orders
  for select
  to authenticated
  using (auth.uid() = user_id);

revoke insert, update, delete on public.orders from anon, authenticated;

-- fulfillment_jobs: strictly service_role only (zero policies for anon/authenticated)
revoke all on public.fulfillment_jobs from anon, authenticated;

-- referral_ledger: full admin controls restricted to service_role;
-- authenticated users may view only rows where they are the referrer.
drop policy if exists "referral_ledger_select_referrer" on public.referral_ledger;
create policy "referral_ledger_select_referrer"
  on public.referral_ledger
  for select
  to authenticated
  using (auth.uid() = referrer_user_id);

revoke insert, update, delete on public.referral_ledger from anon, authenticated;

-- support_messages: owner read + owner customer message insert
drop policy if exists "support_messages_select_own" on public.support_messages;
create policy "support_messages_select_own"
  on public.support_messages
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "support_messages_insert_own" on public.support_messages;
create policy "support_messages_insert_own"
  on public.support_messages
  for insert
  to authenticated
  with check (auth.uid() = user_id and sender = 'customer');

revoke update, delete on public.support_messages from anon, authenticated;
