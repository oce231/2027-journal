-- Étape Films : à coller dans Supabase > SQL Editor, puis « Run ».
create table if not exists public.films (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  tmdb_id int,
  titre text not null,
  annee text not null default '',
  realisateur text not null default '',
  pays text not null default '',
  genres text not null default '',
  duree int,
  resume text not null default '',
  affiche text,
  statut text not null default 'a_voir' check (statut in ('a_voir', 'commence', 'termine')),
  note smallint check (note between 1 and 5),
  vu_le date,
  commentaire text not null default '',
  critique text not null default '',
  citations text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, tmdb_id)
);

-- Réglages privés (dont la clé TMDB, qui ne doit pas être dans le code public).
create table if not exists public.settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  tmdb_key text not null default ''
);

alter table public.films enable row level security;
alter table public.settings enable row level security;
drop policy if exists "mes films" on public.films;
create policy "mes films" on public.films for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "mes reglages" on public.settings;
create policy "mes reglages" on public.settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.films, public.settings from anon;
grant select, insert, update, delete on public.films, public.settings to authenticated;
