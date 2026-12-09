-- =====================================================================
--  024 — счётчики Drift Boss и Блэкджека снова считаются
--
--  Что было: миграция 011 переписала функцию stat_inc и потеряла в списке разрешённых полей
--  plays_blackjack (и не знала про plays_drift). Если 011 запускали после 015, база молча
--  отклоняла «+1 партия» в этих играх — в админке у них 0, хотя люди играют.
--
--  Что делает этот файл (безопасно для живой игры, ничего не обнуляет и не удаляет):
--    1) добавляет колонки, если их вдруг нет;
--    2) возвращает stat_inc полный список полей — со всеми, которые шлёт игра;
--    3) досчитывает партии из ленты activity_log (за последние ~3 дня, сколько там хранится):
--       только в большую сторону (greatest), учитываются партии текущего профиля игрока.
--
--  Запустить один раз: Supabase → SQL Editor → вставить файл → Run. Повторный запуск ничего не испортит.
-- =====================================================================

alter table public.user_stats add column if not exists plays_blackjack integer not null default 0;
alter table public.user_stats add column if not exists plays_drift integer not null default 0;

create or replace function public.stat_inc(p_id bigint, p_field text, p_n integer default 1)
returns void language plpgsql security definer as $$
begin
  if p_field not in ('seconds_in_game','slot_spins','wheel_spins','plays_ksuha','plays_match3',
                     'plays_puzzle','plays_jira','plays_babka','plays_blackjack','plays_drift','duels_sent',
                     'wheel_x3','wheel_x5','wheel_x10','wheel_x100','wheel_wins','wheel_losses','slot_bombs') then
    raise exception 'bad stat field';
  end if;
  execute format(
    'insert into public.user_stats (telegram_id, %1$I) values ($1, $2)
     on conflict (telegram_id) do update set %1$I = public.user_stats.%1$I + $2', p_field)
  using p_id, p_n;
end $$;

-- Досчитать из ленты: заезды Drift Boss и раздачи Блэкджека текущего профиля
do $$
begin
  if to_regclass('public.activity_log') is null then return; end if;

  insert into public.user_stats as s (telegram_id, plays_drift)
  select a.telegram_id, count(*)
  from public.activity_log a join public.users u on u.telegram_id = a.telegram_id
  where a.kind = 'игра' and a.game = 'drift' and a.created_at >= u.created_at
  group by a.telegram_id
  on conflict (telegram_id) do update set plays_drift = greatest(s.plays_drift, excluded.plays_drift);

  insert into public.user_stats as s (telegram_id, plays_blackjack)
  select a.telegram_id, count(*)
  from public.activity_log a join public.users u on u.telegram_id = a.telegram_id
  where a.kind = 'блэкджек' and a.created_at >= u.created_at
  group by a.telegram_id
  on conflict (telegram_id) do update set plays_blackjack = greatest(s.plays_blackjack, excluded.plays_blackjack);
end $$;
