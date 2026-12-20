-- Permite ao servidor (Edge Function do resumo do domingo) ler o ranking de um grupo.
-- Usuários continuam vendo só grupos dos quais fazem parte.

create or replace function public.group_leaderboard(p_group uuid)
returns table (
  member_id uuid, member_name text, total_points int, habit_points int, streak_points int, weekly_points int,
  best_streak int, treino_dias int, checkin_dias int, sono_meta_dias int, agua_meta_dias int,
  refeicao_dias int, suplemento_dias int, mobilidade_dias int
)
language plpgsql stable security definer set search_path = public as $$
declare s date; e date;
begin
  -- Membros veem o ranking; o servidor (resumo do domingo) também pode ler.
  if not (public.is_group_member(p_group) or auth.role() = 'service_role') then raise exception 'Você não faz parte deste grupo.'; end if;
  select g.period_start, g.period_end into s, e from public.groups g where g.id = p_group;
  if s is null or e is null then return; end if;

  return query
  with m as (
    select gm.user_id as uid,
           coalesce(nullif(trim(pr.name), ''), 'Sem nome') as nm,
           coalesce(pr.sleep_goal_h, 7.5) as sleep_goal,
           coalesce((select t.water_ml from public.nutrition_targets t where t.user_id = gm.user_id order by t.created_at desc limit 1), 2500) as water_goal
    from public.group_members gm
    left join public.profiles pr on pr.user_id = gm.user_id
    where gm.group_id = p_group
  ),
  g_days as (
    select m.uid, m.nm, m.sleep_goal, m.water_goal, gs::date as d
    from m cross join generate_series(s, e, interval '1 day') gs
  ),
  w as (
    select wk.user_id as uid, wk.workout_date as d, count(*) as n,
           bool_or(wk.modality = 'Mobilidade' and wk.duration_min >= 10) as mob
    from public.workouts wk
    where wk.workout_date between s and e and wk.user_id in (select uid from m)
    group by wk.user_id, wk.workout_date
  ),
  ck as (
    select c.user_id as uid, c.checkin_date as d, c.sleep_hours
    from public.daily_checkins c
    where c.checkin_date between s and e and c.user_id in (select uid from m)
  ),
  wa as (
    select x.user_id as uid, (x.logged_at at time zone 'America/Sao_Paulo')::date as d, sum(x.amount_ml) as ml
    from public.water_logs x
    where x.user_id in (select uid from m) and (x.logged_at at time zone 'America/Sao_Paulo')::date between s and e
    group by x.user_id, (x.logged_at at time zone 'America/Sao_Paulo')::date
  ),
  ml as (
    select mm.user_id as uid, mm.meal_date as d,
           count(distinct mm.meal_type) filter (where mm.meal_type in ('cafe', 'almoco', 'lanche', 'jantar')) as tipos
    from public.meals mm
    where mm.meal_date between s and e and mm.user_id in (select uid from m)
    group by mm.user_id, mm.meal_date
  ),
  su as (
    select sl.user_id as uid, sl.taken_on as d, count(*) as n
    from public.supplement_logs sl
    where sl.taken_on between s and e and sl.user_id in (select uid from m)
    group by sl.user_id, sl.taken_on
  ),
  dy as (
    select g.uid, g.d,
           coalesce(w.n, 0) as n_treino,
           coalesce(w.mob, false) as mob,
           (ck.uid is not null) as tem_ck,
           coalesce(ck.sleep_hours >= g.sleep_goal, false) as sono_ok,
           coalesce(wa.ml, 0) >= g.water_goal as agua_ok,
           coalesce(ml.tipos, 0) >= 3 as ref_ok,
           coalesce(su.n, 0) > 0 as sup_ok
    from g_days g
    left join w  on w.uid = g.uid and w.d = g.d
    left join ck on ck.uid = g.uid and ck.d = g.d
    left join wa on wa.uid = g.uid and wa.d = g.d
    left join ml on ml.uid = g.uid and ml.d = g.d
    left join su on su.uid = g.uid and su.d = g.d
  ),
  dp as (
    select dy.*,
           (case when n_treino >= 1 then 30 else 0 end
          + case when n_treino >= 2 then 10 else 0 end
          + case when tem_ck then 10 else 0 end
          + case when sono_ok then 15 else 0 end
          + case when agua_ok then 15 else 0 end
          + case when ref_ok then 15 else 0 end
          + case when sup_ok then 10 else 0 end
          + case when mob then 5 else 0 end) as pts
    from dy
  ),
  act as (
    select dp.*, row_number() over (partition by dp.uid order by dp.d) as rn
    from dp where pts > 0
  ),
  streaks as (
    select a.uid, a.d,
           row_number() over (partition by a.uid, (a.d - a.rn::int) order by a.d) as pos,
           count(*) over (partition by a.uid, (a.d - a.rn::int)) as len
    from act a
  ),
  blk as (
    select dp.uid, ((dp.d - s) / 7) as b, count(*) filter (where dp.n_treino >= 1) as dias
    from dp group by dp.uid, ((dp.d - s) / 7)
  ),
  plan as (
    select wp.user_id as uid, count(*)::int as planned
    from public.weekly_plan wp where wp.user_id in (select uid from m) group by wp.user_id
  ),
  dsum as (
    select dp.uid,
           sum(dp.pts) as habit,
           sum(case when dp.n_treino >= 1 then 1 else 0 end) as treino,
           sum(case when dp.tem_ck then 1 else 0 end) as ck_d,
           sum(case when dp.sono_ok then 1 else 0 end) as sono_d,
           sum(case when dp.agua_ok then 1 else 0 end) as agua_d,
           sum(case when dp.ref_ok then 1 else 0 end) as ref_d,
           sum(case when dp.sup_ok then 1 else 0 end) as sup_d,
           sum(case when dp.mob then 1 else 0 end) as mob_d
    from dp group by dp.uid
  ),
  ssum as (
    select st.uid, sum(5 * least(st.pos, 7)) as sp, max(st.len) as best from streaks st group by st.uid
  ),
  wsum as (
    select b.uid, sum(case when pl.planned > 0 and b.dias >= pl.planned then 30 else 0 end) as wp
    from blk b join plan pl on pl.uid = b.uid group by b.uid
  ),
  fin as (
    select m.uid, m.nm,
           coalesce(dsum.habit, 0)::int as habit,
           coalesce(ssum.sp, 0)::int as sp,
           coalesce(wsum.wp, 0)::int as wp,
           coalesce(ssum.best, 0)::int as best,
           coalesce(dsum.treino, 0)::int as treino,
           coalesce(dsum.ck_d, 0)::int as ck_d,
           coalesce(dsum.sono_d, 0)::int as sono_d,
           coalesce(dsum.agua_d, 0)::int as agua_d,
           coalesce(dsum.ref_d, 0)::int as ref_d,
           coalesce(dsum.sup_d, 0)::int as sup_d,
           coalesce(dsum.mob_d, 0)::int as mob_d
    from m
    left join dsum on dsum.uid = m.uid
    left join ssum on ssum.uid = m.uid
    left join wsum on wsum.uid = m.uid
  )
  select fin.uid, fin.nm,
         (fin.habit + fin.sp + fin.wp)::int, fin.habit, fin.sp, fin.wp, fin.best,
         fin.treino, fin.ck_d, fin.sono_d, fin.agua_d, fin.ref_d, fin.sup_d, fin.mob_d
  from fin
  order by (fin.habit + fin.sp + fin.wp) desc, fin.nm;
end $$;

grant execute on function public.group_leaderboard(uuid) to service_role;
