-- Esportes que cada pessoa pratica (escolhidos no cadastro e no perfil).
-- Quem já existia (o dono do app) recebe as modalidades que já usava.
alter table public.profiles
  add column if not exists sports text[] not null default '{}';

update public.profiles
set sports = array['Jiu-jitsu', 'Tênis', 'Academia', 'Mobilidade']
where sports = '{}';
