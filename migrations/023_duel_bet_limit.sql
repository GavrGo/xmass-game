-- =====================================================================
--  023 — ставка дуэли не больше, чем хэпэшек у вызываемого игрока
--
--  Раньше можно было вызвать игрока с 9 ❤️ на 10 000 ❤️: он всё равно не мог принять.
--  Игра теперь сама ограничивает ставку, а база проверяет это ещё раз (обойти нельзя).
--
--  Запустить один раз: Supabase → SQL Editor → вставить файл → Run.
-- =====================================================================

create or replace function public.duel_create(p_challenger bigint, p_target bigint, p_pick text, p_bet integer)
returns public.duels language plpgsql security definer as $$
declare d public.duels;
begin
  if p_challenger = p_target then raise exception 'Нельзя вызвать самого себя'; end if;
  if p_bet < 1 then raise exception 'Ставка должна быть больше нуля'; end if;
  if exists (select 1 from public.duels where status = 'pending' and
      ((challenger_id = p_challenger and target_id = p_target) or (challenger_id = p_target and target_id = p_challenger))) then
    raise exception 'Между вами уже есть активная дуэль';
  end if;
  if not exists (select 1 from public.users where telegram_id = p_target and hearts >= p_bet) then
    raise exception 'У соперника меньше хэпэшек, чем ставка';
  end if;
  update public.users set hearts = hearts - p_bet where telegram_id = p_challenger and hearts >= p_bet;
  if not found then raise exception 'Недостаточно хэпэшек'; end if;
  insert into public.duels (challenger_id, target_id, bet, challenger_pick)
    values (p_challenger, p_target, p_bet, p_pick) returning * into d;
  perform public.stat_inc(p_challenger, 'duels_sent', 1);
  return d;
end $$;
