-- Étape Bibliothèque : à coller dans Supabase > SQL Editor, puis « Run ».
create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ol_key text,
  titre text not null,
  auteur text not null default '',
  annee text not null default '',
  categories text not null default '',
  resume text not null default '',
  couverture int,
  statut text not null default 'a_lire' check (statut in ('a_lire', 'en_cours', 'termine', 'abandonne')),
  note smallint check (note between 1 and 5),
  debut date,
  fin date,
  commentaire text not null default '',
  critique text not null default '',
  citations text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, ol_key)
);

alter table public.books enable row level security;
drop policy if exists "mes livres" on public.books;
create policy "mes livres" on public.books for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.books from anon;
grant select, insert, update, delete on public.books to authenticated;
