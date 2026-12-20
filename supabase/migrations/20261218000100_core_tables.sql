-- Fases 2 a 5: treino, recuperação, alimentação, suplementos, corpo, IA semanal e lembretes.
-- Toda tabela tem user_id + created_at e RLS: só o dono lê e escreve.

-- ---------- Check-in da manhã (um por dia) ----------
create table public.daily_checkins (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users (id) on delete cascade,
  checkin_date    date not null,
  sleep_hours     numeric(3, 1) not null check (sleep_hours >= 0 and sleep_hours <= 16),
  sleep_quality   smallint not null check (sleep_quality between 1 and 5),
  energy          smallint not null check (energy between 1 and 5),
  muscle_soreness smallint not null check (muscle_soreness between 1 and 5),
  mood            smallint not null check (mood between 1 and 5),
  stress          smallint not null check (stress between 1 and 5),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, checkin_date)
);

-- ---------- Dores e lesões ----------
create table public.pain_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  region      text not null,
  intensity   smallint not null check (intensity between 0 and 10),
  note        text not null default '',
  logged_on   date not null default current_date,
  created_at  timestamptz not null default now()
);

-- ---------- Treinos ----------
create table public.workouts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  workout_date   date not null default current_date,
  modality       text not null,
  duration_min   integer not null check (duration_min > 0 and duration_min <= 600),
  intensity      text not null check (intensity in ('leve', 'moderado', 'pesado')),
  note           text not null default '',
  template_id    uuid,
  created_at     timestamptz not null default now()
);

create table public.workout_templates (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  created_at  timestamptz not null default now()
);

create table public.template_exercises (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  template_id    uuid not null references public.workout_templates (id) on delete cascade,
  name           text not null,
  target_sets    smallint not null default 3 check (target_sets between 1 and 20),
  target_reps    text not null default '10',
  sort_order     smallint not null default 0,
  created_at     timestamptz not null default now()
);

create table public.exercise_sets (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  workout_id   uuid not null references public.workouts (id) on delete cascade,
  exercise     text not null,
  set_number   smallint not null check (set_number >= 1),
  reps         smallint check (reps >= 0 and reps <= 500),
  weight_kg    numeric(6, 2) check (weight_kg >= 0 and weight_kg <= 1000),
  created_at   timestamptz not null default now()
);

create table public.weekly_plan (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6), -- 0 = domingo
  modality    text not null,
  created_at  timestamptz not null default now(),
  unique (user_id, weekday, modality)
);

-- ---------- Nutrição ----------
create table public.nutrition_targets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  kcal          integer not null check (kcal > 0),
  protein_g     integer not null check (protein_g >= 0),
  carb_g        integer not null check (carb_g >= 0),
  fat_g         integer not null check (fat_g >= 0),
  water_ml      integer not null check (water_ml > 0),
  source        text not null default 'calculado' check (source in ('calculado', 'manual')),
  created_at    timestamptz not null default now()
);

create table public.meals (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  meal_date      date not null default current_date,
  meal_type      text not null check (meal_type in ('cafe', 'almoco', 'lanche', 'jantar', 'pre_treino', 'pos_treino')),
  photo_path     text,
  total_kcal     numeric(7, 1) not null default 0,
  total_protein_g numeric(7, 1) not null default 0,
  total_carb_g   numeric(7, 1) not null default 0,
  total_fat_g    numeric(7, 1) not null default 0,
  confidence     text check (confidence in ('baixa', 'media', 'alta')),
  ai_raw         jsonb,
  created_at     timestamptz not null default now()
);

create table public.meal_items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  meal_id     uuid not null references public.meals (id) on delete cascade,
  name        text not null,
  portion     text not null default '',
  kcal        numeric(7, 1) not null default 0,
  protein_g   numeric(7, 1) not null default 0,
  carb_g      numeric(7, 1) not null default 0,
  fat_g       numeric(7, 1) not null default 0,
  created_at  timestamptz not null default now()
);

create table public.water_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  amount_ml   integer not null check (amount_ml > 0 and amount_ml <= 5000),
  logged_at   timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

-- ---------- Suplementos ----------
create table public.supplements (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null,
  dose        text not null default '',
  schedule    text not null default '',   -- ex.: "08:00" ou "pré-treino"
  remind_at   time,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.supplement_logs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  supplement_id  uuid not null references public.supplements (id) on delete cascade,
  taken_on       date not null default current_date,
  created_at     timestamptz not null default now(),
  unique (supplement_id, taken_on)
);

-- ---------- Corpo ----------
create table public.body_weights (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  weighed_on  date not null default current_date,
  weight_kg   numeric(5, 2) not null check (weight_kg > 0 and weight_kg < 400),
  created_at  timestamptz not null default now(),
  unique (user_id, weighed_on)
);

create table public.progress_photos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  taken_on     date not null default current_date,
  angle        text not null check (angle in ('frente', 'lado', 'costas')),
  storage_path text not null,
  created_at   timestamptz not null default now()
);

-- ---------- IA semanal ----------
create table public.weekly_reviews (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  week_start  date not null,
  summary     jsonb not null default '{}'::jsonb,
  review_md   text not null,
  created_at  timestamptz not null default now()
);

-- ---------- Lembretes e push ----------
create table public.reminder_settings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('checkin', 'suplementos', 'refeicoes', 'agua')),
  enabled     boolean not null default true,
  time_of_day time,
  created_at  timestamptz not null default now(),
  unique (user_id, kind)
);

create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text not null default '',
  created_at  timestamptz not null default now()
);

-- ---------- RLS: dono only, em todas as tabelas ----------
do $$
declare
  t text;
begin
  foreach t in array array[
    'daily_checkins','pain_logs','workouts','workout_templates','template_exercises',
    'exercise_sets','weekly_plan','nutrition_targets','meals','meal_items','water_logs',
    'supplements','supplement_logs','body_weights','progress_photos','weekly_reviews',
    'reminder_settings','push_subscriptions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)',
      t || '_owner', t
    );
  end loop;
end $$;

-- Índices para as consultas mais comuns (por usuário e data)
create index on public.daily_checkins (user_id, checkin_date desc);
create index on public.workouts (user_id, workout_date desc);
create index on public.exercise_sets (user_id, exercise, created_at desc);
create index on public.meals (user_id, meal_date desc);
create index on public.water_logs (user_id, logged_at desc);
create index on public.body_weights (user_id, weighed_on desc);
create index on public.pain_logs (user_id, region, logged_on desc);
