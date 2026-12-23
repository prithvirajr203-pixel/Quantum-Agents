-- MASTER GROWTH ENGINE - multi-user migration (re-runnable, never deletes data)
-- Run AFTER 001_init.sql

-- 1) One row per dashboard user = their connected Instagram account.
--    The access token is stored ENCRYPTED by the backend (Fernet). The browser never receives it.
create table if not exists public.instagram_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  account_id text not null,
  username text,
  token_encrypted text not null,
  token_last4 text,
  status text not null default 'active',          -- active | error | disconnected
  last_error text,
  connected_at timestamptz default now(),
  token_refreshed_at timestamptz default now(),
  last_synced_at timestamptz,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique (user_id),       -- v1: one Instagram account per user
  unique (account_id)     -- an Instagram account can belong to only one dashboard user
);
create index if not exists instagram_connections_status_idx on public.instagram_connections (status);

-- 2) Every data table is already keyed by account_id. Add indexes so per-user queries stay fast.
do $$
declare t text;
begin
  foreach t in array array[
    'growth_runs','instagram_media','instagram_comments','engagement_records',
    'post_analysis','audience_research_1','hashtag_research_1','competitor_research_1',
    'engagement_strategy_1','content_distribution_1','follower_growth_1','instagram_analytics_1',
    'growth_optimization_1','master_growth_reports','instagram_posts'
  ] loop
    begin
      execute format('create index if not exists %I on public.%I (account_id)', t || '_account_idx', t);
    exception when others then raise notice 'skip index on %: %', t, sqlerrm;
    end;
  end loop;
end $$;

-- 3) RLS ON, no policies: only the backend / n8n (service key) can touch this table.
alter table public.instagram_connections enable row level security;
