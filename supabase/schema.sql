-- Spoural V1 schema
-- Apply this file in Supabase SQL Editor after reviewing it.
-- All user-generated tables have RLS enabled. Match ingestion is server-side only.

create extension if not exists pgcrypto;

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  source_id text unique,
  source_key text unique not null,
  sport text not null,
  competition text,
  category text,
  team_a text not null,
  team_b text not null,
  score_a integer,
  score_b integer,
  status text not null default 'upcoming' check (status in ('upcoming','live','finished','postponed','cancelled')),
  phase text,
  headline text,
  result_text text,
  scheduled_at timestamptz,
  source_updated_at timestamptz,
  last_synced_at timestamptz,
  is_stale boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists matches_status_schedule_idx on public.matches(status, scheduled_at);
create index if not exists matches_sport_status_idx on public.matches(sport, status);
create index if not exists matches_updated_idx on public.matches(last_synced_at desc);

create table if not exists public.predictions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  predicted_outcome text not null check (length(predicted_outcome) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(match_id, user_id)
);
create index if not exists predictions_match_idx on public.predictions(match_id);

create table if not exists public.reactions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('🔥','❤️','👏','😂','💪')),
  created_at timestamptz not null default now(),
  unique(match_id, user_id, emoji)
);
create index if not exists reactions_match_idx on public.reactions(match_id);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (length(nickname) between 2 and 24),
  message text not null check (length(message) between 1 and 400),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists comments_match_created_idx on public.comments(match_id, created_at desc);

create table if not exists public.comment_reports (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.comments(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (length(reason) between 3 and 200),
  created_at timestamptz not null default now(),
  unique(comment_id, reporter_id)
);

alter table public.matches enable row level security;
alter table public.predictions enable row level security;
alter table public.reactions enable row level security;
alter table public.comments enable row level security;
alter table public.comment_reports enable row level security;

-- A prediction is accepted or edited only while the source marks the match upcoming.
-- This is enforced in PostgreSQL, not just by hiding the UI control.
create or replace function public.enforce_prediction_open()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  current_status text;
begin
  select status into current_status
  from public.matches
  where id = new.match_id;

  if current_status is distinct from 'upcoming' then
    raise exception 'Predictions are closed for this match';
  end if;

  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.match_id <> old.match_id then
      raise exception 'Prediction owner and match cannot be changed';
    end if;
    new.updated_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists predictions_open_only on public.predictions;
create trigger predictions_open_only
before insert or update on public.predictions
for each row execute function public.enforce_prediction_open();

-- Safe match fields are public; only service-role/worker writes match data.
drop policy if exists "Anyone can read matches" on public.matches;
create policy "Anyone can read matches" on public.matches for select using (true);

drop policy if exists "Users read own predictions" on public.predictions;
create policy "Users read own predictions" on public.predictions
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users create own predictions" on public.predictions;
create policy "Users create own predictions" on public.predictions
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users update own predictions" on public.predictions;
create policy "Users update own predictions" on public.predictions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Read reactions" on public.reactions;
create policy "Read reactions" on public.reactions for select using (true);
drop policy if exists "Create own reactions" on public.reactions;
create policy "Create own reactions" on public.reactions
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Delete own reactions" on public.reactions;
create policy "Delete own reactions" on public.reactions
  for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Read visible comments" on public.comments;
create policy "Read visible comments" on public.comments for select using (is_hidden = false);
drop policy if exists "Create own comments" on public.comments;
create policy "Create own comments" on public.comments
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Update own comments" on public.comments;
create policy "Update own comments" on public.comments
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Delete own comments" on public.comments;
create policy "Delete own comments" on public.comments
  for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Create own reports" on public.comment_reports;
create policy "Create own reports" on public.comment_reports
  for insert to authenticated with check (auth.uid() = reporter_id);
drop policy if exists "Read own reports" on public.comment_reports;
create policy "Read own reports" on public.comment_reports
  for select to authenticated using (auth.uid() = reporter_id);

grant select on public.matches to anon, authenticated;
grant select, insert, update on public.predictions to authenticated;
grant select, insert, delete on public.reactions to authenticated;
grant select, insert, update, delete on public.comments to authenticated;
grant insert, select on public.comment_reports to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.matches;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.reactions;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.comments;
exception when duplicate_object then null;
end $$;
