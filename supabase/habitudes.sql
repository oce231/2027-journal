-- Étape Habitudes : à coller dans Supabase > SQL Editor, puis « Run ».
alter table public.goals drop constraint if exists goals_period_check;
alter table public.goals add constraint goals_period_check check (period in ('annee', 'mois', 'semaine', 'jour'));

create table if not exists public.habit_logs (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  goal_id uuid not null references public.goals on delete cascade,
  day date not null,
  primary key (goal_id, day)
);

alter table public.habit_logs enable row level security;
drop policy if exists "mes habitudes" on public.habit_logs;
create policy "mes habitudes" on public.habit_logs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.habit_logs from anon;
grant select, insert, update, delete on public.habit_logs to authenticated;
