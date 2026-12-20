-- Fase 1: perfil do usuário.
-- Cada linha pertence a um auth.users (user_id). RLS: só o dono lê/escreve.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  user_id        uuid primary key references auth.users (id) on delete cascade,
  name           text not null default '',
  sex            text check (sex in ('masculino', 'feminino', 'outro')),
  birth_date     date,
  height_cm      numeric(5, 1) check (height_cm > 0 and height_cm < 300),
  weight_kg      numeric(5, 2) check (weight_kg > 0 and weight_kg < 400),
  sleep_goal_h   numeric(3, 1) not null default 7.5 check (sleep_goal_h > 0 and sleep_goal_h <= 14),
  health_notes   text not null default '',
  timezone       text not null default 'America/Sao_Paulo',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

create policy "profiles_select_own" on public.profiles
  for select to authenticated using (auth.uid() = user_id);

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (auth.uid() = user_id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "profiles_delete_own" on public.profiles
  for delete to authenticated using (auth.uid() = user_id);
