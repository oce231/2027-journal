-- Étape Photos des films et livres : à coller dans Supabase > SQL Editor, puis « Run ».
-- (films.sql et livres.sql doivent avoir été lancés avant.)
alter table public.photos add column if not exists film_id uuid references public.films on delete set null;
alter table public.photos add column if not exists book_id uuid references public.books on delete set null;
alter table public.photos add column if not exists item_main boolean not null default false;
