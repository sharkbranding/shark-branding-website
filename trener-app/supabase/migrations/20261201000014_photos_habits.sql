-- =====================================================================
-- Fotky pred/po (porovnanie s posuvníkom) a denné návyky so sériou dní
-- =====================================================================

-- súhlas klienta s použitím fotiek ako referencie (zapína si ho klient sám)
alter table public.clients add column if not exists photo_consent boolean not null default false;

create table if not exists public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  taken_on date not null default current_date,
  pose text not null default 'front' check (pose in ('front', 'side', 'back', 'other')),
  path text not null,
  uploaded_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists progress_photos_client_idx on public.progress_photos (client_id, taken_on);
alter table public.progress_photos enable row level security;

drop policy if exists progress_photos_trainer on public.progress_photos;
create policy progress_photos_trainer on public.progress_photos for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
drop policy if exists progress_photos_client on public.progress_photos;
create policy progress_photos_client on public.progress_photos for select using (client_id = public.my_client_id());
drop policy if exists progress_photos_client_insert on public.progress_photos;
create policy progress_photos_client_insert on public.progress_photos for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and path like (public.my_trainer_id()::text || '/' || public.my_client_id()::text || '/%'));
drop policy if exists progress_photos_client_delete on public.progress_photos;
create policy progress_photos_client_delete on public.progress_photos for delete
  using (client_id = public.my_client_id() and uploaded_by = auth.uid());

-- klient smie meniť iba svoj súhlas s fotkami (ostatné údaje klienta mení tréner)
create or replace function public.set_photo_consent(p_value boolean) returns void
language sql security definer set search_path = public as $$
  update public.clients set photo_consent = p_value where id = public.my_client_id()
$$;
grant execute on function public.set_photo_consent(boolean) to authenticated;

-- návyky (nastavuje tréner, odškrtáva klient)
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  name text not null,
  icon text not null default '✅',
  target text,
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists habits_client_idx on public.habits (client_id, position);
alter table public.habits enable row level security;
drop policy if exists habits_trainer on public.habits;
create policy habits_trainer on public.habits for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
drop policy if exists habits_client on public.habits;
create policy habits_client on public.habits for select using (client_id = public.my_client_id());

create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  unique (habit_id, day)
);
create index if not exists habit_logs_client_idx on public.habit_logs (client_id, day);
alter table public.habit_logs enable row level security;
drop policy if exists habit_logs_trainer on public.habit_logs;
create policy habit_logs_trainer on public.habit_logs for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.owns_client(client_id));
drop policy if exists habit_logs_client on public.habit_logs;
create policy habit_logs_client on public.habit_logs for select using (client_id = public.my_client_id());
drop policy if exists habit_logs_client_insert on public.habit_logs;
create policy habit_logs_client_insert on public.habit_logs for insert
  with check (client_id = public.my_client_id() and trainer_id = public.my_trainer_id()
              and exists (select 1 from public.habits h where h.id = habit_id and h.client_id = public.my_client_id())
              and day between current_date - 7 and current_date + 1);
drop policy if exists habit_logs_client_delete on public.habit_logs;
create policy habit_logs_client_delete on public.habit_logs for delete
  using (client_id = public.my_client_id() and day >= current_date - 7);

-- základné návyky jedným klikom
create or replace function public.add_default_habits(p_client uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from public.clients where id = p_client and trainer_id = auth.uid()) then
    raise exception 'Nemáte prístup k tomuto klientovi';
  end if;
  insert into public.habits (trainer_id, client_id, name, icon, target, position)
  select auth.uid(), p_client, v.name, v.icon, v.target, v.pos
  from (values ('Voda', '💧', '2,5 l', 0), ('Kroky', '👟', '8 000', 1), ('Spánok', '😴', '7+ hodín', 2)) as v(name, icon, target, pos)
  where not exists (select 1 from public.habits h where h.client_id = p_client and h.name = v.name);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.add_default_habits(uuid) to authenticated;

grant select, insert, update, delete on public.progress_photos, public.habits, public.habit_logs to authenticated;
grant all on public.progress_photos, public.habits, public.habit_logs to service_role;
