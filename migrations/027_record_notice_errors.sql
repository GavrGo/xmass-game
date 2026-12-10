-- ВЫПОЛНИТЬ ОДИН РАЗ в Supabase → SQL Editor (после 026).
--
-- Уведомления «твой рекорд побит»: запоминаем, почему Telegram не доставил сообщение
-- (например, игрок не разрешил боту писать). Когда игрок даст разрешение и зайдёт в игру,
-- такие уведомления за последние дни досылаются ему заново.
-- Без этой миграции игра работает как раньше, просто причина отказа не сохраняется.

alter table public.record_notices add column if not exists tg_error text;

-- Диагностика (можно выполнить отдельно):
--   select id, created_at, column_key, old_nick, new_nick, value, tg_sent, tg_error, seen
--   from public.record_notices order by id desc limit 20;

-- Ничья в рекорде. Раньше «прежним рекордсменом» считался один игрок — тот, кто раньше
-- ЗАРЕГИСТРИРОВАЛСЯ, а не кто раньше набрал результат. Пример: ex*bigboss набрала 10 в 3 в ряд,
-- потом Nika Lavrova тоже набрала 10 (она зарегистрировалась на 13 минут раньше), и когда рекорд
-- побили (11), уведомление ушло только Nika. Теперь уведомление получают ВСЕ, у кого был
-- рекордный результат (все, кто делил первое место).
create or replace function public.record_holder_change() returns trigger language plpgsql as $$
declare
  col text := TG_ARGV[0];
  newval integer := coalesce((to_jsonb(new) ->> col)::integer, 0);
  oldval integer := coalesce((to_jsonb(old) ->> col)::integer, 0);
  top integer;
begin
  if newval <= oldval then return new; end if;
  execute format('select max(%I) from public.users where telegram_id <> $1', col)
    into top using new.telegram_id;
  -- oldval > top: игрок и так единственный рекордсмен, просто улучшил свой результат
  if top is null or top <= 0 or newval <= top or oldval > top then return new; end if;
  execute format(
    'insert into public.record_notices (column_key, old_holder, old_nick, new_holder, new_nick, value)
     select $1, telegram_id, nickname, $2, $3, $4 from public.users
     where %I = $5 and telegram_id <> $2',
    col
  ) using col, new.telegram_id, new.nickname, newval, top;
  return new;
end;
$$;
