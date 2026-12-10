-- =====================================================================
--  026 — АНТИФРОД
--
--  Запускать ПОСЛЕ 023 и 024. Один раз: Supabase → SQL Editor → вставить файл → Run.
--  Повторный запуск безопасен. Ничего не удаляет и не обнуляет.
--
--  Что было: база верила любому telegram_id, который присылал телефон. Публичный ключ лежит
--  в коде игры, поэтому любой мог одним запросом начислить фишки себе или изменить чужой профиль.
--
--  Что делает файл:
--   1) Сессии по подписи Telegram. При запуске игра отправляет initData (Telegram подписывает его
--      токеном бота), база сама проверяет подпись и выдаёт токен сессии. Дальше каждый запрос
--      приходит с заголовком x-session, и база знает, кто на самом деле пишет: public.me().
--   2) Флажки подозрений (таблица fraud_flags): слишком крупные начисления за раз, рекорд
--      сильно выше всех остальных, уходы из игры посреди партии (сигнал «кормит скрины нейронке»).
--      Флажки ничего не запрещают — их смотрит админ во вкладке «Защита».
--   3) Защита записи. Правила уже на месте, но ВЫКЛЮЧЕНЫ: игра работает как раньше.
--      Включает админ во вкладке «Защита», когда там видно, что сессии подтверждаются у всех игроков.
--      После включения:
--        • игрок меняет только свой профиль (через user_apply, дуэли, статистику);
--        • напрямую менять таблицы игроков, статистики и дуэлей может только админ —
--          правки в админке работают как раньше;
--        • в ленту можно писать только от своего имени.
--      Выключить обратно — той же кнопкой или строкой:
--        update public.anti_fraud_settings set enforce = false;
--
--  ВАЖНО после запуска: положить токен бота (тот же, что BOT_TOKEN в Vercel) — одной строкой:
--    insert into public.app_secrets (name, value) values ('bot_token', 'ВАШ_ТОКЕН')
--      on conflict (name) do update set value = excluded.value;
--  Токен виден только базе: у игры к этой таблице доступа нет.
--
--  На будущее: функции user_apply, duel_create, duel_accept, duel_decline стали «обёртками»
--  с проверкой, а прежние тела переименованы в *_core. Править логику — в *_core.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Секреты (только для функций базы) ----------
create table if not exists public.app_secrets (
  name text primary key,
  value text not null
);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

-- ---------- Настройки ----------
create table if not exists public.anti_fraud_settings (
  id integer primary key default 1 check (id = 1),
  enforce boolean not null default false,
  changed_at timestamptz not null default now(),
  changed_by bigint
);
insert into public.anti_fraud_settings (id) values (1) on conflict (id) do nothing;
alter table public.anti_fraud_settings enable row level security;
drop policy if exists "af settings read" on public.anti_fraud_settings;
create policy "af settings read" on public.anti_fraud_settings for select to anon, authenticated using (true);

create or replace function public.anti_fraud_enforced() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select enforce from public.anti_fraud_settings where id = 1), false)
$$;

-- ---------- Сессии ----------
create table if not exists public.sessions (
  token text primary key default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  telegram_id bigint not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);
create index if not exists sessions_tg_idx on public.sessions (telegram_id, created_at desc);
alter table public.sessions enable row level security;
revoke all on public.sessions from anon, authenticated;

-- Кто прислал запрос (по заголовку x-session). null — сессии нет.
create or replace function public.me() returns bigint
language sql stable security definer set search_path = public as $$
  select s.telegram_id from public.sessions s
  where s.token = nullif(nullif(current_setting('request.headers', true), '')::json ->> 'x-session', '')
    and s.expires_at > now()
$$;

create or replace function public.is_admin_me() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.telegram_id = public.me())
$$;

-- Раскодировать %XX из initData
create or replace function public.url_decode(s text) returns text
language plpgsql immutable as $$
declare
  r bytea := ''::bytea;
  i integer := 1;
  n integer := length(s);
  c text;
begin
  while i <= n loop
    c := substr(s, i, 1);
    if c = '%' and i + 2 <= n then
      r := r || decode(substr(s, i + 1, 2), 'hex');
      i := i + 3;
    else
      r := r || convert_to(c, 'UTF8');
      i := i + 1;
    end if;
  end loop;
  return convert_from(r, 'UTF8');
end $$;

-- ---------- Флажки подозрений ----------
create table if not exists public.fraud_flags (
  id bigserial primary key,
  telegram_id bigint,
  kind text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists fraud_flags_created_idx on public.fraud_flags (created_at desc);
create index if not exists fraud_flags_tg_idx on public.fraud_flags (telegram_id, created_at desc);
alter table public.fraud_flags enable row level security;
drop policy if exists "af flags admin read" on public.fraud_flags;
create policy "af flags admin read" on public.fraud_flags for select to anon, authenticated using (public.is_admin_me());
drop policy if exists "af flags admin delete" on public.fraud_flags;
create policy "af flags admin delete" on public.fraud_flags for delete to anon, authenticated using (public.is_admin_me());

-- Пороги флажков (админ меняет во вкладке «Защита»)
create table if not exists public.fraud_limits (
  field text primary key,
  flag_over numeric not null
);
insert into public.fraud_limits (field, flag_over) values
  ('chips', 30000),       -- фишек за одно начисление
  ('tickets', 5000),      -- билетов за одно начисление
  ('hearts', 2000),       -- хэпэшек за одно начисление
  ('record_jump', 1.5)    -- новый рекорд во столько раз выше лучшего у остальных
on conflict (field) do nothing;
alter table public.fraud_limits enable row level security;
drop policy if exists "af limits read" on public.fraud_limits;
create policy "af limits read" on public.fraud_limits for select to anon, authenticated using (true);
drop policy if exists "af limits admin update" on public.fraud_limits;
create policy "af limits admin update" on public.fraud_limits for update to anon, authenticated
  using (public.is_admin_me()) with check (public.is_admin_me());

-- Записать флажок (вызывается только из функций базы)
create or replace function public.fraud_flag(p_id bigint, p_kind text, p_detail jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  -- не больше 30 флажков на игрока в час — чтобы таблица не распухла
  if (select count(*) from public.fraud_flags
      where telegram_id is not distinct from p_id and created_at > now() - interval '1 hour') >= 30 then
    return;
  end if;
  insert into public.fraud_flags (telegram_id, kind, detail) values (p_id, p_kind, coalesce(p_detail, '{}'::jsonb));
end $$;
revoke all on function public.fraud_flag(bigint, text, jsonb) from public, anon, authenticated;

-- Сообщение от игры (уходы из партии). Только от своего имени и только известные виды.
create or replace function public.fraud_report(p_kind text, p_detail jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  кто bigint := public.me();
begin
  if кто is null or p_kind not in ('leaves') then return; end if;
  perform public.fraud_flag(кто, p_kind, p_detail);
end $$;
grant execute on function public.fraud_report(text, jsonb) to anon, authenticated;

-- ---------- Открыть сессию по initData Telegram ----------
create or replace function public.session_open(p_init_data text)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  токен_бота text;
  пара text;
  k text;
  v text;
  подпись text;
  строки text[] := '{}';
  ключ bytea;
  расчёт text;
  когда bigint;
  игрок json;
  id bigint;
  сессия text;
begin
  select value into токен_бота from public.app_secrets where name = 'bot_token';
  if токен_бота is null then return json_build_object('ok', false, 'reason', 'no_bot_token'); end if;
  if p_init_data is null or length(p_init_data) < 20 or length(p_init_data) > 8000 then
    return json_build_object('ok', false, 'reason', 'no_init_data');
  end if;

  foreach пара in array string_to_array(p_init_data, '&') loop
    k := public.url_decode(split_part(пара, '=', 1));
    v := public.url_decode(substr(пара, length(split_part(пара, '=', 1)) + 2));
    if k = 'hash' then
      подпись := v;
    else
      строки := строки || (k || '=' || v);
      if k = 'auth_date' then когда := v::bigint; end if;
      if k = 'user' then игрок := v::json; end if;
    end if;
  end loop;

  id := (игрок ->> 'id')::bigint;
  if подпись is null or id is null then
    perform public.fraud_flag(id, 'session_fail', json_build_object('reason', 'no_hash_or_user')::jsonb);
    return json_build_object('ok', false, 'reason', 'no_hash_or_user');
  end if;

  select array_agg(x order by x collate "C") into строки from unnest(строки) as x;
  ключ := hmac(convert_to(токен_бота, 'UTF8'), convert_to('WebAppData', 'UTF8'), 'sha256');
  расчёт := encode(hmac(convert_to(array_to_string(строки, chr(10)), 'UTF8'), ключ, 'sha256'), 'hex');

  if расчёт <> lower(подпись) then
    perform public.fraud_flag(id, 'session_fail', json_build_object('reason', 'bad_signature')::jsonb);
    return json_build_object('ok', false, 'reason', 'bad_signature');
  end if;
  if когда is null or когда < extract(epoch from now()) - 7 * 86400 then
    return json_build_object('ok', false, 'reason', 'expired');
  end if;

  delete from public.sessions where expires_at < now();
  insert into public.sessions (telegram_id) values (id) returning token into сессия;
  return json_build_object('ok', true, 'token', сессия, 'telegram_id', id);
end $$;
grant execute on function public.session_open(text) to anon, authenticated;

-- ---------- Состояние для админки ----------
create or replace function public.anti_fraud_status()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'enforce', public.anti_fraud_enforced(),
    'bot_token', exists (select 1 from public.app_secrets where name = 'bot_token'),
    'me', public.me(),
    'admin', public.is_admin_me(),
    'sessions', coalesce((
      select json_agg(json_build_object('telegram_id', telegram_id, 'last', last))
      from (select telegram_id, max(created_at) as last from public.sessions group by telegram_id) s
    ), '[]'::json),
    'fails_24h', (select count(*) from public.fraud_flags where kind = 'session_fail' and created_at > now() - interval '24 hours')
  )
$$;
grant execute on function public.anti_fraud_status() to anon, authenticated;

-- Включить / выключить защиту записи (только админ с подтверждённой сессией)
create or replace function public.anti_fraud_set(p_enforce boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin_me() then raise exception 'admin_only'; end if;
  update public.anti_fraud_settings set enforce = p_enforce, changed_at = now(), changed_by = public.me() where id = 1;
  return p_enforce;
end $$;
grant execute on function public.anti_fraud_set(boolean) to anon, authenticated;

-- =====================================================================
--  Правила записи в таблицы. Пока enforce = false — всё как раньше.
-- =====================================================================

-- users: читать всем; создать — только себя; менять и удалять напрямую — только админ
-- (игрок меняет себя через user_apply)
drop policy if exists "dev users all" on public.users;
drop policy if exists "users read" on public.users;
drop policy if exists "users insert self" on public.users;
drop policy if exists "users update admin" on public.users;
drop policy if exists "users delete admin" on public.users;
create policy "users read" on public.users for select to anon, authenticated using (true);
create policy "users insert self" on public.users for insert to anon, authenticated
  with check (not public.anti_fraud_enforced() or telegram_id = public.me());
create policy "users update admin" on public.users for update to anon, authenticated
  using (not public.anti_fraud_enforced() or public.is_admin_me())
  with check (not public.anti_fraud_enforced() or public.is_admin_me());
create policy "users delete admin" on public.users for delete to anon, authenticated
  using (not public.anti_fraud_enforced() or public.is_admin_me());

-- user_stats: читать всем; писать — через stat_inc/stat_max; напрямую — только админ
drop policy if exists "dev stats all" on public.user_stats;
drop policy if exists "stats read" on public.user_stats;
drop policy if exists "stats write admin" on public.user_stats;
create policy "stats read" on public.user_stats for select to anon, authenticated using (true);
create policy "stats write admin" on public.user_stats for all to anon, authenticated
  using (not public.anti_fraud_enforced() or public.is_admin_me())
  with check (not public.anti_fraud_enforced() or public.is_admin_me());

-- duels: читать всем; писать — через duel_*; напрямую — только админ
drop policy if exists "dev duels all" on public.duels;
drop policy if exists "duels read" on public.duels;
drop policy if exists "duels write admin" on public.duels;
create policy "duels read" on public.duels for select to anon, authenticated using (true);
create policy "duels write admin" on public.duels for all to anon, authenticated
  using (not public.anti_fraud_enforced() or public.is_admin_me())
  with check (not public.anti_fraud_enforced() or public.is_admin_me());

-- activity_log: читать всем; писать — только от своего имени; править и удалять — админ
do $$
begin
  if to_regclass('public.activity_log') is null then return; end if;
  execute 'drop policy if exists "dev activity all" on public.activity_log';
  execute 'drop policy if exists "activity read" on public.activity_log';
  execute 'drop policy if exists "activity insert self" on public.activity_log';
  execute 'drop policy if exists "activity admin update" on public.activity_log';
  execute 'drop policy if exists "activity admin delete" on public.activity_log';
  execute 'create policy "activity read" on public.activity_log for select to anon, authenticated using (true)';
  execute 'create policy "activity insert self" on public.activity_log for insert to anon, authenticated
    with check (not public.anti_fraud_enforced() or telegram_id = public.me())';
  execute 'create policy "activity admin update" on public.activity_log for update to anon, authenticated
    using (not public.anti_fraud_enforced() or public.is_admin_me())
    with check (not public.anti_fraud_enforced() or public.is_admin_me())';
  execute 'create policy "activity admin delete" on public.activity_log for delete to anon, authenticated
    using (not public.anti_fraud_enforced() or public.is_admin_me())';
end $$;

-- =====================================================================
--  Функции с проверкой «это твой профиль»
-- =====================================================================

-- Переименовать прежние тела в *_core (один раз) и закрыть к ним доступ снаружи
do $$
begin
  if to_regprocedure('public.user_apply_core(bigint,jsonb,jsonb,jsonb)') is null then
    alter function public.user_apply(bigint, jsonb, jsonb, jsonb) rename to user_apply_core;
  end if;
  if to_regprocedure('public.duel_create_core(bigint,bigint,text,integer)') is null then
    alter function public.duel_create(bigint, bigint, text, integer) rename to duel_create_core;
  end if;
  if to_regprocedure('public.duel_accept_core(uuid,bigint,text)') is null then
    alter function public.duel_accept(uuid, bigint, text) rename to duel_accept_core;
  end if;
  if to_regprocedure('public.duel_decline_core(uuid,bigint)') is null then
    alter function public.duel_decline(uuid, bigint) rename to duel_decline_core;
  end if;
end $$;
revoke all on function public.user_apply_core(bigint, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.duel_create_core(bigint, bigint, text, integer) from public, anon, authenticated;
revoke all on function public.duel_accept_core(uuid, bigint, text) from public, anon, authenticated;
revoke all on function public.duel_decline_core(uuid, bigint) from public, anon, authenticated;

-- Свой ли профиль (или админ). Пока защита выключена — пропускает всех.
create or replace function public.af_check_self(p_id bigint)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if public.anti_fraud_enforced() and p_id is distinct from public.me() and not public.is_admin_me() then
    raise exception 'not_your_profile';
  end if;
end $$;
revoke all on function public.af_check_self(bigint) from public, anon, authenticated;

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
      execute format('select coalesce(max(%I), 0) from public.users where telegram_id <> $1', k) into лучший using p_id;
      if v > coalesce(мой, 0) and лучший > 0 and v > лучший * рывок then
        perform public.fraud_flag(p_id, 'record_jump',
          jsonb_build_object('field', k, 'value', v, 'prev', мой, 'best_others', лучший));
      end if;
    end if;
  end loop;

  return public.user_apply_core(p_id, p_inc, p_set, p_mastery);
end $$;
grant execute on function public.user_apply(bigint, jsonb, jsonb, jsonb) to anon, authenticated;

create or replace function public.duel_create(p_challenger bigint, p_target bigint, p_pick text, p_bet integer)
returns public.duels language plpgsql security definer set search_path = public as $$
begin
  perform public.af_check_self(p_challenger);
  return public.duel_create_core(p_challenger, p_target, p_pick, p_bet);
end $$;
grant execute on function public.duel_create(bigint, bigint, text, integer) to anon, authenticated;

create or replace function public.duel_accept(p_id uuid, p_user bigint, p_pick text)
returns public.duels language plpgsql security definer set search_path = public as $$
begin
  perform public.af_check_self(p_user);
  return public.duel_accept_core(p_id, p_user, p_pick);
end $$;
grant execute on function public.duel_accept(uuid, bigint, text) to anon, authenticated;

create or replace function public.duel_decline(p_id uuid, p_user bigint)
returns public.duels language plpgsql security definer set search_path = public as $$
begin
  perform public.af_check_self(p_user);
  return public.duel_decline_core(p_id, p_user);
end $$;
grant execute on function public.duel_decline(uuid, bigint) to anon, authenticated;

-- Статистика — тот же список полей, что в 024, плюс проверка «свой профиль»
create or replace function public.stat_inc(p_id bigint, p_field text, p_n integer default 1)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.af_check_self(p_id);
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

create or replace function public.stat_max(p_id bigint, p_field text, p_value integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.af_check_self(p_id);
  if p_field not in ('max_wheel_win_bet','max_wheel_loss_bet') then
    raise exception 'bad stat field';
  end if;
  execute format(
    'insert into public.user_stats (telegram_id, %1$I) values ($1, $2)
     on conflict (telegram_id) do update set %1$I = greatest(public.user_stats.%1$I, $2)', p_field)
  using p_id, p_value;
end $$;

-- Готово. Не забудьте положить токен бота (см. начало файла).
