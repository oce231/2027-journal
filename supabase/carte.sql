-- Étape Carte et envies : à coller dans Supabase > SQL Editor, puis « Run ».
-- (activites.sql doit avoir été lancé avant.)
alter table public.activities add column if not exists lat double precision;
alter table public.activities add column if not exists lon double precision;

create table if not exists public.wishes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  titre text not null,
  fait_le date,
  created_at timestamptz not null default now()
);

alter table public.wishes enable row level security;
drop policy if exists "mes envies" on public.wishes;
create policy "mes envies" on public.wishes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.wishes from anon;
grant select, insert, update, delete on public.wishes to authenticated;
