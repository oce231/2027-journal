-- My 2027 Journal : à coller dans Supabase > SQL Editor, puis « Run ».
-- Peut être relancé sans effacer les données.

create table if not exists public.entries (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  mood text,
  texte text not null default '',
  activites text not null default '',
  souvenir text not null default '',
  citation text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null,
  path text not null unique,
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  period text not null check (period in ('annee', 'mois', 'semaine')),
  month smallint check (month between 1 and 12),
  title text not null,
  target int not null default 1 check (target > 0),
  progress int not null default 0 check (progress >= 0),
  seed_key text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, seed_key)
);

-- Sécurité : chaque compte ne voit que ses propres lignes.
alter table public.entries enable row level security;
alter table public.photos enable row level security;
alter table public.goals enable row level security;

drop policy if exists "mes fiches" on public.entries;
create policy "mes fiches" on public.entries for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "mes photos" on public.photos;
create policy "mes photos" on public.photos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "mes objectifs" on public.goals;
create policy "mes objectifs" on public.goals for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.entries, public.photos, public.goals from anon;
grant select, insert, update, delete on public.entries, public.photos, public.goals to authenticated;

-- Espace privé pour les photos.
insert into storage.buckets (id, name, public) values ('photos', 'photos', false)
on conflict (id) do update set public = false;

drop policy if exists "mes fichiers photos" on storage.objects;
create policy "mes fichiers photos" on storage.objects for all to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
