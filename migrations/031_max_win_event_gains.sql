-- ВЫПОЛНИТЬ ОДИН РАЗ в Supabase → SQL Editor.
--
-- 1) «Максимальный выигрыш» в статистике админки.
--    Раньше его считал триггер баланса как самое большое РАЗОВОЕ изменение фишек. Из-за этого:
--      • 3 в ряд и Jira платят за каждый этап/уровень отдельно — в статистику попадал один этап
--        (144к), а не вся партия (183к в ленте);
--      • туда же попадали любые другие начисления (правки админа, обменник и т.п.).
--    Теперь триггер его не трогает: игра сама присылает выигрыш партии / спина / колеса (stat_max).
--    Старые значения пересчитываются по ленте (лента хранит события примерно с 9 декабря).
--
-- 2) Итоги события «Золотой слот»: сколько бонусов сверху получил каждый игрок и все вместе.
--    Таблица event_gains, функции event_gain_add (игра шлёт свою прибавку пачками) и event_gain_total.

-- =====================================================================
--  1. МАКСИМАЛЬНЫЙ ВЫИГРЫШ
-- =====================================================================
create or replace function public.users_balance_ledger() returns trigger
language plpgsql security definer as $$
declare
  d_chips   bigint := coalesce(new.chips,   0) - coalesce(old.chips,   0);
  d_tickets bigint := coalesce(new.tickets, 0) - coalesce(old.tickets, 0);
  d_hearts  bigint := coalesce(new.hearts,  0) - coalesce(old.hearts,  0);
begin
  if d_chips = 0 and d_tickets = 0 and d_hearts = 0 then return new; end if;
  insert into public.user_stats as s
    (telegram_id, chips_earned, chips_spent, tickets_earned, hearts_won, hearts_lost)
  values
    (new.telegram_id, greatest(d_chips, 0), greatest(-d_chips, 0),
     greatest(d_tickets, 0), greatest(d_hearts, 0), greatest(-d_hearts, 0))
  on conflict (telegram_id) do update set
    chips_earned   = s.chips_earned   + greatest(d_chips, 0),
    chips_spent    = s.chips_spent    + greatest(-d_chips, 0),
    tickets_earned = s.tickets_earned + greatest(d_tickets, 0),
    hearts_won     = s.hearts_won     + greatest(d_hearts, 0),
    hearts_lost    = s.hearts_lost    + greatest(-d_hearts, 0);
  return new;
end $$;

create or replace function public.stat_max(p_id bigint, p_field text, p_value integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.af_check_self(p_id);
  if p_field not in ('max_wheel_win_bet','max_wheel_loss_bet','max_chips_win') then
    raise exception 'bad stat field';
  end if;
  execute format(
    'insert into public.user_stats (telegram_id, %1$I) values ($1, $2)
     on conflict (telegram_id) do update set %1$I = greatest(public.user_stats.%1$I, $2)', p_field)
  using p_id, p_value;
end $$;

-- Пересчёт по ленте: партия мини-игры, спин слота, выигрыш колеса (без ставки).
update public.user_stats s set max_chips_win = coalesce((
  select max(case when a.kind = 'колесо' then a.chips - a.bet else a.chips end)
  from public.activity_log a
  where a.telegram_id = s.telegram_id
    and a.kind in ('игра', 'слот', 'колесо')
    and a.chips > 0
), 0);
update public.user_stats set max_chips_win = 0 where max_chips_win < 0;

-- =====================================================================
--  2. ИТОГИ СОБЫТИЙ: БОНУСЫ СВЕРХУ
-- =====================================================================
create table if not exists public.event_gains (
  telegram_id bigint not null,
  event_id    text   not null,
  chips       bigint not null default 0,
  tickets     bigint not null default 0,
  hearts      bigint not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (telegram_id, event_id)
);
alter table public.event_gains enable row level security;
drop policy if exists "event gains read" on public.event_gains;
create policy "event gains read" on public.event_gains for select to anon, authenticated using (true);
grant select on public.event_gains to anon, authenticated;

create or replace function public.event_gain_add(p_id bigint, p_event text, p_chips bigint, p_tickets bigint, p_hearts bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.af_check_self(p_id);
  if p_event not in ('golden-slot') then raise exception 'bad event'; end if;
  insert into public.event_gains as g (telegram_id, event_id, chips, tickets, hearts)
  values (p_id, p_event, greatest(p_chips, 0), greatest(p_tickets, 0), greatest(p_hearts, 0))
  on conflict (telegram_id, event_id) do update set
    chips = g.chips + greatest(p_chips, 0),
    tickets = g.tickets + greatest(p_tickets, 0),
    hearts = g.hearts + greatest(p_hearts, 0),
    updated_at = now();
end $$;
grant execute on function public.event_gain_add(bigint, text, bigint, bigint, bigint) to anon, authenticated;

-- Сумма по всем игрокам (без ботов).
create or replace function public.event_gain_total(p_event text)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'chips', coalesce(sum(g.chips), 0),
    'tickets', coalesce(sum(g.tickets), 0),
    'hearts', coalesce(sum(g.hearts), 0),
    'players', count(*)
  )
  from public.event_gains g
  left join public.users u on u.telegram_id = g.telegram_id
  where g.event_id = p_event and coalesce(u.is_bot, false) = false
$$;
grant execute on function public.event_gain_total(text) to anon, authenticated;

-- =====================================================================
--  3. ГРАФИКИ АДМИНКИ (вкладка «Статистика»), без ботов
-- =====================================================================
-- Заработок фишек выбранных игроков по часам: партии мини-игр, спины слота, выигрыши колеса (без ставки).
create or replace function public.admin_chips_hourly(p_ids bigint[], p_from timestamptz)
returns table(telegram_id bigint, hour timestamptz, chips bigint)
language sql stable security definer set search_path = public as $$
  select a.telegram_id, date_trunc('hour', a.created_at) as hour,
         sum(case when a.kind = 'колесо' then a.chips - a.bet else a.chips end)::bigint as chips
  from public.activity_log a
  where a.telegram_id = any(p_ids) and a.created_at >= p_from
    and a.kind in ('игра', 'слот', 'колесо') and a.chips > 0
  group by 1, 2
  order by 2
$$;
grant execute on function public.admin_chips_hourly(bigint[], timestamptz) to anon, authenticated;

-- Активность по часам суток (МСК), сумма по всем дням: событий и разных игроков.
create or replace function public.admin_activity_by_hour(p_from timestamptz)
returns table(h integer, events bigint, players bigint, days bigint)
language sql stable security definer set search_path = public as $$
  select extract(hour from a.created_at at time zone 'Europe/Moscow')::integer as h,
         count(*)::bigint as events,
         count(distinct a.telegram_id)::bigint as players,
         count(distinct (a.created_at at time zone 'Europe/Moscow')::date)::bigint as days
  from public.activity_log a
  left join public.users u on u.telegram_id = a.telegram_id
  where a.created_at >= p_from and coalesce(u.is_bot, false) = false
  group by 1
  order by 1
$$;
grant execute on function public.admin_activity_by_hour(timestamptz) to anon, authenticated;
