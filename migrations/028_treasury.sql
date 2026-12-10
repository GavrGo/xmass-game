-- ВЫПОЛНИТЬ ОДИН РАЗ в Supabase → SQL Editor (после 026).
--
-- «Рождественская казна» (события tax и treasury в src/events.json):
--   1) «Налог на роскошь» (сутки): с дохода в фишках берётся процент (богатые платят больше, неактивные — ничего).
--      Игра сама удерживает налог из выигрыша и отправляет его в казну: treasury_pay_tax.
--   2) Розыгрыш (следующие сутки): у КАЖДОГО игрока на кону вся казна. 3 попытки мини-игры «Звездопад»;
--      каждая приносит процент казны, всего не больше 100%. Выплату начисляет сервер: treasury_begin / treasury_finish.
--      Казна от выигрышей не уменьшается — каждый играет сам с собой, а не за долю других.
--
-- Окна налога и розыгрыша записаны здесь (treasury_settings) — сервер вне них не принимает налог и не платит.
-- Если даты в events.json поменяются, обновите их и здесь:
--   update public.treasury_settings set tax_from = '…', tax_to = '…', draw_from = '…', draw_to = '…' where id = 1;

create table if not exists public.treasury_settings (
  id           integer primary key default 1 check (id = 1),
  tax_from     timestamptz not null,
  tax_to       timestamptz not null,
  draw_from    timestamptz not null,
  draw_to      timestamptz not null,
  max_attempts integer not null default 3
);
insert into public.treasury_settings (id, tax_from, tax_to, draw_from, draw_to, max_attempts)
values (1, '2026-12-14 12:00:00+03', '2026-12-15 12:00:00+03', '2026-12-15 12:00:00+03', '2026-12-16 12:00:00+03', 3)
on conflict (id) do update set tax_from = excluded.tax_from, tax_to = excluded.tax_to,
  draw_from = excluded.draw_from, draw_to = excluded.draw_to, max_attempts = excluded.max_attempts;

create table if not exists public.treasury_tax (
  telegram_id bigint primary key,
  paid        bigint not null default 0,
  updated_at  timestamptz not null default now()
);

create table if not exists public.treasury_plays (
  id          bigserial primary key,
  telegram_id bigint not null,
  attempt     integer not null,
  percent     numeric not null,
  chips       bigint not null,
  created_at  timestamptz not null default now(),
  finished_at timestamptz,             -- null — попытка начата, но результат ещё не пришёл (брошена — так и останется 0%)
  unique (telegram_id, attempt)
);

alter table public.treasury_plays add column if not exists finished_at timestamptz;

-- Читать всем (казна и результаты открыты), писать — только через функции ниже
alter table public.treasury_settings enable row level security;
alter table public.treasury_tax enable row level security;
alter table public.treasury_plays enable row level security;
drop policy if exists "treasury settings read" on public.treasury_settings;
drop policy if exists "treasury tax read" on public.treasury_tax;
drop policy if exists "treasury plays read" on public.treasury_plays;
create policy "treasury settings read" on public.treasury_settings for select to anon, authenticated using (true);
create policy "treasury tax read" on public.treasury_tax for select to anon, authenticated using (true);
create policy "treasury plays read" on public.treasury_plays for select to anon, authenticated using (true);
grant select on public.treasury_settings, public.treasury_tax, public.treasury_plays to anon, authenticated;

-- Сколько в казне
create or replace function public.treasury_bank() returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(paid), 0)::bigint from public.treasury_tax
$$;
grant execute on function public.treasury_bank() to anon, authenticated;

-- Заплатить налог (игра удержала его из выигрыша). Возвращает казну.
create or replace function public.treasury_pay_tax(p_id bigint, p_amount bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare s public.treasury_settings;
begin
  perform public.af_check_self(p_id);
  select * into s from public.treasury_settings where id = 1;
  -- небольшой запас после конца: налог копится в телефоне и отправляется пачками
  if s.tax_from is null or now() < s.tax_from or now() > s.tax_to + interval '15 minutes' then
    raise exception 'tax_closed';
  end if;
  if p_amount is null or p_amount <= 0 then return public.treasury_bank(); end if;
  if p_amount > 100000000 then raise exception 'too_much'; end if;
  insert into public.treasury_tax as t (telegram_id, paid) values (p_id, p_amount)
  on conflict (telegram_id) do update set paid = t.paid + excluded.paid, updated_at = now();
  return public.treasury_bank();
end $$;
grant execute on function public.treasury_pay_tax(bigint, bigint) to anon, authenticated;

-- Розыгрыш. Попытка тратится в момент СТАРТА (treasury_begin), чтобы нельзя было бросить неудачную и начать
-- заново: брошенная попытка остаётся с 0%. Результат приходит в конце (treasury_finish): p_percent — сколько
-- процентов казны набрано в «Звездопаде». Сервер ограничивает общий процент (не больше 100), считает фишки
-- от казны и сам их начисляет. Админ вне окна розыгрыша получает «тестовый» ответ без записи и начисления.
create or replace function public.treasury_open(s public.treasury_settings) returns boolean
language sql stable as $$
  select s.draw_from is not null and now() >= s.draw_from and now() <= s.draw_to
$$;

create or replace function public.treasury_begin(p_id bigint)
returns json language plpgsql security definer set search_path = public as $$
declare s public.treasury_settings; n integer;
begin
  perform public.af_check_self(p_id);
  select * into s from public.treasury_settings where id = 1;
  if not public.treasury_open(s) then
    if public.is_admin_me() then return json_build_object('ok', true, 'test', true, 'attempt', 0); end if;
    return json_build_object('ok', false, 'reason', 'draw_closed');
  end if;
  perform pg_advisory_xact_lock(p_id); -- одна попытка игрока за раз
  select count(*) into n from public.treasury_plays where telegram_id = p_id;
  if n >= s.max_attempts then return json_build_object('ok', false, 'reason', 'no_attempts'); end if;
  insert into public.treasury_plays (telegram_id, attempt, percent, chips) values (p_id, n + 1, 0, 0);
  return json_build_object('ok', true, 'attempt', n + 1, 'left', s.max_attempts - n - 1);
end $$;
grant execute on function public.treasury_begin(bigint) to anon, authenticated;

create or replace function public.treasury_finish(p_id bigint, p_attempt integer, p_percent numeric)
returns json language plpgsql security definer set search_path = public as $$
declare
  s public.treasury_settings;
  r public.treasury_plays;
  pct numeric;
  всего numeric;
  bank bigint;
  было bigint;
  стало bigint;
  выплата bigint;
begin
  perform public.af_check_self(p_id);
  select * into s from public.treasury_settings where id = 1;
  pct := least(greatest(coalesce(p_percent, 0), 0), 100);
  bank := public.treasury_bank();
  if coalesce(p_attempt, 0) = 0 then
    if public.is_admin_me() then
      return json_build_object('ok', true, 'test', true, 'percent', pct, 'chips', floor(bank * pct / 100), 'bank', bank);
    end if;
    return json_build_object('ok', false, 'reason', 'bad_attempt');
  end if;

  perform pg_advisory_xact_lock(p_id);
  select * into r from public.treasury_plays where telegram_id = p_id and attempt = p_attempt;
  -- попытка должна быть начата, ещё не закрыта и не старше 15 минут (запас — на медленную сеть)
  if r.id is null or r.finished_at is not null or r.created_at < now() - interval '15 minutes' then
    return json_build_object('ok', false, 'reason', 'bad_attempt');
  end if;

  select coalesce(sum(percent), 0) into всего from public.treasury_plays where telegram_id = p_id and id <> r.id;
  pct := least(pct, 100 - всего);
  -- выплата — по нарастающему итогу, чтобы округления не съедали фишки
  было := floor(bank * всего / 100);
  стало := floor(bank * (всего + pct) / 100);
  выплата := greatest(стало - было, 0);

  update public.treasury_plays set percent = pct, chips = выплата, finished_at = now() where id = r.id;
  if выплата > 0 then
    update public.users set chips = chips + выплата where telegram_id = p_id;
  end if;
  if pct >= 30 then
    perform public.fraud_flag(p_id, 'treasury_big', json_build_object('percent', pct, 'chips', выплата)::jsonb);
  end if;
  return json_build_object('ok', true, 'attempt', r.attempt, 'percent', pct, 'chips', выплата,
    'total_percent', всего + pct, 'bank', bank);
end $$;
grant execute on function public.treasury_finish(bigint, integer, numeric) to anon, authenticated;
