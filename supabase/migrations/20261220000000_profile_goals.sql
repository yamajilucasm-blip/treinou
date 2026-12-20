-- Objetivos do perfil (usados pelo Treinador) e meta de peso por exercício nas fichas.
-- Idempotente: pode rodar mais de uma vez sem erro.

alter table public.profiles
  add column if not exists goals text[] not null default '{}';

alter table public.template_exercises
  add column if not exists target_weight_kg numeric(6, 2)
  check (target_weight_kg is null or (target_weight_kg >= 0 and target_weight_kg <= 1000));
