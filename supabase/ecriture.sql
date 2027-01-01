-- Étape Écriture : à coller dans Supabase > SQL Editor, puis « Run ».
create table if not exists public.writings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  titre text not null default '',
  categorie text not null default 'Texte libre',
  contenu text not null default '',
  jour date not null,
  archive boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.writings enable row level security;
drop policy if exists "mes textes" on public.writings;
create policy "mes textes" on public.writings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.writings from anon;
grant select, insert, update, delete on public.writings to authenticated;
