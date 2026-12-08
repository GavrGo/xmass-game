-- СИНХРОНИЗАЦИЯ ИГРОКА МЕЖДУ УСТРОЙСТВАМИ.
-- ВЫПОЛНИТЬ ОДИН РАЗ в Supabase → SQL Editor (после 019_activity_log).
--
-- Что делает:
--   1) users.free_spins      — накопленные фриспины слота (раньше жили только в памяти телефона).
--   2) users.slot_lock_until — до какого момента слот заблокирован после 💣💣💣 (тоже было только на телефоне).
--   3) users.mastery         — опыт мастерства по играм (если колонки ещё нет).
--   4) user_apply(...)       — одно изменение игрока целиком и атомарно, прямо в базе:
--        p_inc     — что ПРИБАВИТЬ: {"chips": 10, "tickets": -3, "slot_spins": 3, ...}
--        p_set     — что ЗАПИСАТЬ: {"exchange_fee": 12, "slot_pity": 0, ...}
--        p_mastery — сколько опыта мастерства прибавить: {"babka": 5}
--      Прибавление считается от значения В БАЗЕ, а не от того, что видит телефон.
--      Поэтому игра на телефоне и компьютере одновременно, дуэли и автоспин
--      больше не затирают изменения друг друга.
--      Рекорды (best_*) только растут. Если баланс уходит в минус — ничего не меняется,
--      возвращается ошибка not_enough.
--
-- Всё безопасно запускать повторно.

alter table public.users add column if not exists free_spins integer not null default 0;
alter table public.users add column if not exists slot_lock_until timestamptz;
alter table public.users add column if not exists mastery jsonb not null default '{}'::jsonb;

create or replace function public.user_apply(
  p_id bigint,
  p_inc jsonb default '{}'::jsonb,
  p_set jsonb default '{}'::jsonb,
  p_mastery jsonb default '{}'::jsonb
) returns public.users
language plpgsql
as $$
declare
  k text;
  v jsonb;
  m jsonb;
  u public.users;
  части text[] := '{}';
  -- Числа, которые меняются только прибавлением
  можно_прибавлять constant text[] := array[
    'chips', 'tickets', 'hearts', 'slot_spins', 'slot_pity', 'free_spins',
    'free_spin_level', 'salary_level', 'time_level', 'exchange_level', 'trash_level', 'puzzles_solved'
  ];
  нельзя_записывать constant text[] := array[
    'telegram_id', 'created_at', 'updated_at', 'banned', 'verified', 'chips', 'tickets', 'hearts', 'free_spins', 'mastery'
  ];
begin
  p_inc := coalesce(p_inc, '{}'::jsonb);
  p_set := coalesce(p_set, '{}'::jsonb);
  p_mastery := coalesce(p_mastery, '{}'::jsonb);

  select mastery into m from public.users where telegram_id = p_id for update;
  if not found then raise exception 'user_not_found'; end if;

  -- 1) Записать поля как есть
  for k in select jsonb_object_keys(p_set) loop
    if k = any(нельзя_записывать) then raise exception 'field_not_allowed: %', k; end if;
    if p_inc ? k then raise exception 'field_twice: %', k; end if;
    if k like 'best\_%' then
      -- рекорд только растёт: устройство со старым рекордом не понизит его
      части := части || format('%I = greatest(coalesce(%I, 0), (jsonb_populate_record(null::public.users, $1)).%I)', k, k, k);
    else
      части := части || format('%I = (jsonb_populate_record(null::public.users, $1)).%I', k, k);
    end if;
  end loop;

  -- 2) Прибавить числа (к значению в базе)
  for k in select jsonb_object_keys(p_inc) loop
    if not (k = any(можно_прибавлять)) then raise exception 'field_not_allowed: %', k; end if;
    части := части || format('%I = coalesce(%I, 0) + ($2 ->> %L)::numeric', k, k, k);
  end loop;

  -- 3) Опыт мастерства по играм
  if p_mastery <> '{}'::jsonb then
    m := coalesce(m, '{}'::jsonb);
    for k, v in select * from jsonb_each(p_mastery) loop
      m := jsonb_set(m, array[k],
        coalesce(m -> k, '{}'::jsonb)
          || jsonb_build_object('xp', coalesce((m -> k ->> 'xp')::numeric, 0) + (v #>> '{}')::numeric));
    end loop;
    части := части || 'mastery = $3'::text;
  end if;

  -- Одна запись = одно событие realtime (без промежуточных состояний)
  if array_length(части, 1) is null then
    select * into u from public.users where telegram_id = p_id;
  else
    execute 'update public.users set ' || array_to_string(части, ', ') || ' where telegram_id = $4 returning *'
      into u using p_set, p_inc, m, p_id;
  end if;

  if u.chips < 0 or u.tickets < 0 or u.hearts < 0 or u.free_spins < 0 then
    raise exception 'not_enough';  -- откатит запись целиком
  end if;
  return u;
end $$;

grant execute on function public.user_apply(bigint, jsonb, jsonb, jsonb) to anon, authenticated;

-- Готово. Игра сама начнёт пользоваться этой функцией после обновления страницы.
