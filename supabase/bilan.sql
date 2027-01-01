-- Étape Bilan : à coller dans Supabase > SQL Editor, puis « Run ».
create table if not exists public.reviews (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  month smallint not null check (month between 1 and 12),
  texte text not null default '',
  primary key (user_id, month)
);

alter table public.reviews enable row level security;
drop policy if exists "mes bilans" on public.reviews;
create policy "mes bilans" on public.reviews for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.reviews from anon;
grant select, insert, update, delete on public.reviews to authenticated;
