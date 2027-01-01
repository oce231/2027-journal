-- Étape Découvertes : à coller dans Supabase > SQL Editor, puis « Run ».
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  categorie text not null,
  jour date not null,
  titre text not null,
  lieu text not null default '',
  description text not null default '',
  note_perso text not null default '',
  created_at timestamptz not null default now()
);

alter table public.activities enable row level security;
drop policy if exists "mes activites" on public.activities;
create policy "mes activites" on public.activities for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.activities from anon;
grant select, insert, update, delete on public.activities to authenticated;

-- Les photos peuvent être rattachées à une activité.
alter table public.photos add column if not exists activity_id uuid references public.activities on delete set null;
