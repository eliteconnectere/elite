create table if not exists public.inbox_notification_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  known_message_ids jsonb not null default '[]'::jsonb,
  pending_count integer not null default 0 check (pending_count >= 0),
  updated_at timestamptz not null default now()
);

alter table public.inbox_notification_state enable row level security;

drop policy if exists "Users can read own inbox notification state" on public.inbox_notification_state;
create policy "Users can read own inbox notification state"
  on public.inbox_notification_state for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own inbox notification state" on public.inbox_notification_state;
create policy "Users can insert own inbox notification state"
  on public.inbox_notification_state for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own inbox notification state" on public.inbox_notification_state;
create policy "Users can update own inbox notification state"
  on public.inbox_notification_state for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update on public.inbox_notification_state to authenticated;
