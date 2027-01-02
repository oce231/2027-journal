-- Étape Lettre et bocal : à coller dans Supabase > SQL Editor, puis « Run ».
create table if not exists public.letters (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  texte text not null default '',
  scellee_le date
);

create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  texte text not null,
  jour date not null,
  created_at timestamptz not null default now()
);

alter table public.letters enable row level security;
alter table public.moments enable row level security;
drop policy if exists "ma lettre" on public.letters;
create policy "ma lettre" on public.letters for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "mes moments" on public.moments;
create policy "mes moments" on public.moments for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.letters, public.moments from anon;
grant select, insert, update, delete on public.letters, public.moments to authenticated;
