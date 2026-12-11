-- ВЫПОЛНИТЬ ОДИН РАЗ в Supabase → SQL Editor (после 028).
--
-- Боты. Некоторые игроки тестируют на игре своих ботов. Админ ставит игроку галочку «Бот»
-- (вкладка «Игроки» → карточка → управление), и такой игрок:
--   • не попадает в рекорды мини-игр (лучшие результаты, рекордсмен в меню игры, +20% за рекорд);
--   • не бьёт чужие рекорды — уведомление «твой рекорд побит» не уходит, а его результаты
--     не считаются рекордом, который побили другие;
--   • не идёт в статистику (заработано, потрачено, максимальный выигрыш и т.д.), в лидерборд
--     по хэпэшкам и в расчёт силы игроков для событий.
-- Сам бот играет как обычно. Без этой миграции галочка не сохранится.

alter table public.users add column if not exists is_bot boolean not null default false;

-- Игрок не может поставить/снять себе флажок через user_apply (обёртка из 026 + одна проверка)
create or replace function public.user_apply(
  p_id bigint,
  p_inc jsonb default '{}'::jsonb,
  p_set jsonb default '{}'::jsonb,
  p_mastery jsonb default '{}'::jsonb
) returns public.users
language plpgsql security definer set search_path = public as $$
declare
  k text;
  v numeric;
  порог numeric;
  мой numeric;
  лучший numeric;
  рывок numeric;
begin
  perform public.af_check_self(p_id);

  -- Флажок «бот» ставит только админ (галочка в админке), сам игрок его не снимет и не поставит
  if coalesce(p_set, '{}'::jsonb) ? 'is_bot' then raise exception 'field_not_allowed: is_bot'; end if;

  -- Начисления: невозможные — отклонить, крупные — флажок
  for k, v in select key, (value #>> '{}')::numeric from jsonb_each(coalesce(p_inc, '{}'::jsonb)) loop
    if abs(v) > 1000000000 then raise exception 'too_much: %', k; end if;
    select flag_over into порог from public.fraud_limits where field = k;
    if порог is not null and v > порог then
      perform public.fraud_flag(p_id, 'big_gain', jsonb_build_object('field', k, 'value', v));
    end if;
  end loop;

  -- Рекорды: сильно выше всех остальных — флажок
  select flag_over into рывок from public.fraud_limits where field = 'record_jump';
  for k in select jsonb_object_keys(coalesce(p_set, '{}'::jsonb)) loop
    if k like 'best\_%' and рывок is not null then
      v := (p_set ->> k)::numeric;
      execute format('select coalesce(%I, 0) from public.users where telegram_id = $1', k) into мой using p_id;
      execute format('select coalesce(max(%I), 0) from public.users where telegram_id <> $1 and not is_bot', k) into лучший using p_id;
      if v > coalesce(мой, 0) and лучший > 0 and v > лучший * рывок then
        perform public.fraud_flag(p_id, 'record_jump',
          jsonb_build_object('field', k, 'value', v, 'prev', мой, 'best_others', лучший));
      end if;
    end if;
  end loop;

  return public.user_apply_core(p_id, p_inc, p_set, p_mastery);
end $$;
grant execute on function public.user_apply(bigint, jsonb, jsonb, jsonb) to anon, authenticated;

-- Уведомления «рекорд побит» (как в 027), но без ботов: бот рекорд не бьёт и рекордсменом не считается
create or replace function public.record_holder_change() returns trigger language plpgsql as $$
declare
  col text := TG_ARGV[0];
  newval integer := coalesce((to_jsonb(new) ->> col)::integer, 0);
  oldval integer := coalesce((to_jsonb(old) ->> col)::integer, 0);
  top integer;
begin
  if newval <= oldval or coalesce(new.is_bot, false) then return new; end if;
  execute format('select max(%I) from public.users where telegram_id <> $1 and not is_bot', col)
    into top using new.telegram_id;
  -- oldval > top: игрок и так единственный рекордсмен, просто улучшил свой результат
  if top is null or top <= 0 or newval <= top or oldval > top then return new; end if;
  execute format(
    'insert into public.record_notices (column_key, old_holder, old_nick, new_holder, new_nick, value)
     select $1, telegram_id, nickname, $2, $3, $4 from public.users
     where %I = $5 and telegram_id <> $2 and not is_bot',
    col
  ) using col, new.telegram_id, new.nickname, newval, top;
  return new;
end;
$$;

-- Готово. Галочка «Бот» появится в карточке игрока в админке.
