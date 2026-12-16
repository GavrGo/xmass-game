-- ВЫПОЛНИТЬ ОДИН РАЗ в Supabase → SQL Editor.
--
-- «Максимальный выигрыш» (user_stats.max_chips_win) сломался после «Лута казны»: розыгрыш писался в ленту
-- как обычная партия (kind 'игра', game 'starfall') с фишками из казны, и игра отправляла их в stat_max.
-- Игра больше так не делает (src/lib/activity.ts), а старые значения пересчитываем по ленте, как в 031:
-- выигрыш партии мини-игры (обычной и проклятой), спина слота и колеса (без ставки) — без лута казны.

update public.user_stats s set max_chips_win = greatest(0, coalesce((
  select max(case when a.kind = 'колесо' then a.chips - a.bet else a.chips end)
  from public.activity_log a
  where a.telegram_id = s.telegram_id
    and a.kind in ('игра', 'проклятая', 'слот', 'колесо')
    and a.game <> 'starfall'
    and a.chips > 0
), 0));
