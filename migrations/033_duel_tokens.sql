-- =====================================================================
--  033 — жетоны дуэлей: награда за бой с торговцем (проклятые игры)
--
--  Победа над торговцем на каждой 3-й стадии даёт жетон (по очереди):
--    • safe  — «Дуэль без риска»: проиграл вызвавший — его ставку возвращает торговец
--              (вызванный при победе получает обе ставки, как обычно).
--    • force — «Дуэль без отказа»: отказ (или молчание 24 часа) стоит вызванному
--              пошлину — половину ставки, она уходит вызвавшему.
--  Жетон тратится при вызове. Обычные дуэли работают как раньше.
--
--  Защита: жетоны лежат в отдельной таблице, писать в неё можно только через функции;
--  выдать жетон можно не чаще раза в 20 минут (быстрее стадии торговца не проходятся);
--  ставка «без риска» — не больше 20% хэпэшек вызывающего.
--  Числа ниже повторены в src/config.ts → ПРОКЛЯТЫЕ.бой.жетоны (меняйте вместе).
--
--  Нужны миграции 007, 023, 026. Запустить один раз: Supabase → SQL Editor → вставить файл → Run.
-- =====================================================================

alter table public.duels add column if not exists kind text not null default 'normal';  -- normal | safe | force
alter table public.duels add column if not exists fee integer not null default 0;       -- force: сколько взяли за отказ

create table if not exists public.duel_tokens (
  id          uuid primary key default gen_random_uuid(),
  telegram_id bigint not null,
  kind        text not null check (kind in ('safe', 'force')),
  granted_at  timestamptz not null default now(),
  used_at     timestamptz,
  duel_id     uuid
);
create index if not exists duel_tokens_user on public.duel_tokens (telegram_id) where used_at is null;
alter table public.duel_tokens enable row level security;
drop policy if exists "duel tokens read" on public.duel_tokens;
create policy "duel tokens read" on public.duel_tokens for select to anon, authenticated using (true);

-- Выдать жетон за победу над торговцем
create or replace function public.duel_token_grant(p_user bigint, p_kind text)
returns public.duel_tokens language plpgsql security definer set search_path = public as $$
declare t public.duel_tokens;
begin
  perform public.af_check_self(p_user);
  if p_kind not in ('safe', 'force') then raise exception 'Нет такого жетона'; end if;
  if exists (select 1 from public.duel_tokens where telegram_id = p_user and granted_at > now() - interval '20 minutes') then
    raise exception 'Жетон уже выдан недавно';
  end if;
  insert into public.duel_tokens (telegram_id, kind) values (p_user, p_kind) returning * into t;
  return t;
end $$;
revoke all on function public.duel_token_grant(bigint, text) from public;
grant execute on function public.duel_token_grant(bigint, text) to anon, authenticated;

-- Вызов с жетоном: тратит жетон и создаёт дуэль нужного вида
create or replace function public.duel_create_special(p_challenger bigint, p_target bigint, p_pick text, p_bet integer, p_kind text)
returns public.duels language plpgsql security definer set search_path = public as $$
declare d public.duels; tid uuid; моих integer;
begin
  perform public.af_check_self(p_challenger);
  if p_kind not in ('safe', 'force') then raise exception 'Нет такого жетона'; end if;
  select id into tid from public.duel_tokens
    where telegram_id = p_challenger and kind = p_kind and used_at is null
    order by granted_at limit 1 for update;
  if tid is null then raise exception 'Нет жетона для такой дуэли'; end if;
  if p_kind = 'safe' then
    select hearts into моих from public.users where telegram_id = p_challenger;
    if p_bet > greatest(1, floor(coalesce(моих, 0) * 0.2)) then
      raise exception 'Ставка без риска — не больше 20%% ваших хэпэшек';
    end if;
  end if;
  d := public.duel_create_core(p_challenger, p_target, p_pick, p_bet);
  update public.duels set kind = p_kind where id = d.id returning * into d;
  update public.duel_tokens set used_at = now(), duel_id = d.id where id = tid;
  return d;
end $$;
revoke all on function public.duel_create_special(bigint, bigint, text, integer, text) from public;
grant execute on function public.duel_create_special(bigint, bigint, text, integer, text) to anon, authenticated;

-- Пошлина за отказ от дуэли «без отказа»: половина ставки (сколько есть), уходит вызвавшему
create or replace function public.duel_take_fee(d public.duels)
returns integer language plpgsql security definer set search_path = public as $$
declare сколько integer;
begin
  if d.kind <> 'force' then return 0; end if;
  select least(greatest(hearts, 0), ceil(d.bet * 0.5)::integer) into сколько from public.users where telegram_id = d.target_id for update;
  сколько := coalesce(сколько, 0);
  if сколько > 0 then
    update public.users set hearts = hearts - сколько where telegram_id = d.target_id;
    update public.users set hearts = hearts + сколько where telegram_id = d.challenger_id;
  end if;
  return сколько;
end $$;
revoke all on function public.duel_take_fee(public.duels) from public, anon, authenticated;

-- Отказ: ставка возвращается вызвавшему; у дуэли «без отказа» — ещё и пошлина
create or replace function public.duel_decline_core(p_id uuid, p_user bigint)
returns public.duels language plpgsql security definer set search_path = public as $$
declare d public.duels; f integer;
begin
  select * into d from public.duels where id = p_id for update;
  if not found or d.status <> 'pending' or d.target_id <> p_user then raise exception 'Вызов уже недоступен'; end if;
  update public.users set hearts = hearts + d.bet where telegram_id = d.challenger_id;
  f := public.duel_take_fee(d);
  update public.duels set status = 'declined', finished_at = now(), fee = f where id = p_id returning * into d;
  return d;
end $$;

-- Принять: как раньше; у дуэли «без риска» проигравшему вызвавшему ставку возвращает торговец
create or replace function public.duel_accept_core(p_id uuid, p_user bigint, p_pick text)
returns public.duels language plpgsql security definer set search_path = public as $$
declare d public.duels; w bigint;
begin
  select * into d from public.duels where id = p_id for update;
  if not found or d.status <> 'pending' or d.target_id <> p_user or d.expires_at <= now() then
    raise exception 'Вызов уже недоступен';
  end if;
  update public.users set hearts = hearts - d.bet where telegram_id = p_user and hearts >= d.bet;
  if not found then raise exception 'Недостаточно хэпэшек'; end if;
  if d.challenger_pick = p_pick then
    w := null;
    update public.users set hearts = hearts + d.bet where telegram_id in (d.challenger_id, p_user);
  else
    if (d.challenger_pick = 'rock' and p_pick = 'scissors') or (d.challenger_pick = 'scissors' and p_pick = 'paper')
       or (d.challenger_pick = 'paper' and p_pick = 'rock') then w := d.challenger_id; else w := p_user; end if;
    update public.users set hearts = hearts + 2 * d.bet where telegram_id = w;
    if d.kind = 'safe' and w = p_user then
      update public.users set hearts = hearts + d.bet where telegram_id = d.challenger_id;
    end if;
  end if;
  update public.duels set status = 'finished', target_pick = p_pick, winner_id = w, finished_at = now()
    where id = p_id returning * into d;
  return d;
end $$;

-- Просроченные (24 часа): ставка назад; у дуэли «без отказа» молчание = отказ, с пошлиной
create or replace function public.duel_expire_due()
returns setof public.duels language plpgsql security definer set search_path = public as $$
declare d public.duels; f integer;
begin
  for d in update public.duels set status = 'expired', finished_at = now()
           where status = 'pending' and expires_at <= now() returning * loop
    update public.users set hearts = hearts + d.bet where telegram_id = d.challenger_id;
    f := public.duel_take_fee(d);
    if f > 0 then update public.duels set fee = f where id = d.id returning * into d; end if;
    return next d;
  end loop;
end $$;

NOTIFY pgrst, 'reload schema';
