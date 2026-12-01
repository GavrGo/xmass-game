-- УЧАСТНИКИ: значок верификации (галочка справа от эмодзи игрока).
-- ВЫПОЛНИТЬ ОДИН РАЗ в Supabase → SQL Editor (после 016_final_announce).
--
-- Что делает:
--   1) добавляет колонку users.verified — её ставит галочка «Участник» в админке;
--   2) победитель финала выбирается только среди участников;
--   3) итоговая рассылка (топ-3) тоже считает 2-е и 3-е место только среди участников.
--
-- Правило из игры: 1–3 места достаются только участникам со значком,
-- все остальные, сколько бы хэпэшек у них ни было, начинают с 4-го места.

alter table public.users add column if not exists verified boolean not null default false;

create index if not exists users_verified_hearts_idx on public.users (verified, hearts desc);

-- Победитель финала — только среди участников.
create or replace function public.leaderboard_final(p_final timestamptz)
returns public.leaderboard_final language plpgsql security definer as $$
declare r public.leaderboard_final;
begin
  select * into r from public.leaderboard_final where final_at = p_final;
  if found then return r; end if;
  if now() < p_final then return null; end if;
  insert into public.leaderboard_final (final_at, telegram_id, nickname, emoji, hearts)
    select p_final, telegram_id, nickname, emoji, hearts from public.users
    where verified
    order by hearts desc, created_at asc limit 1
  on conflict (final_at) do nothing;
  select * into r from public.leaderboard_final where final_at = p_final;
  return r;
end $$;

-- Объявление итогов: 2-е и 3-е место — тоже только среди участников.
create or replace function public.final_announce_claim(p_final timestamptz)
returns jsonb language plpgsql security definer as $$
declare
  w public.leaderboard_final;
  t jsonb;
begin
  if now() < p_final then return null; end if;

  w := public.leaderboard_final(p_final);
  if w is null or w.nickname is null then return null; end if;

  with ranked as (
    select telegram_id, nickname,
           row_number() over (order by hearts desc, created_at asc) as rn
    from public.users
    where verified
  ),
  others as (
    select nickname, rn
    from ranked
    where not (telegram_id is not distinct from w.telegram_id
               and nickname = w.nickname)
    order by rn
    limit 2
  )
  select jsonb_agg(
           jsonb_build_object('place', p, 'nickname', nickname)
         order by p
       )
    into t
    from (
      select 1 as p, w.nickname as nickname
      union all
      select (row_number() over (order by rn) + 1)::int, nickname
        from others
    ) s;

  insert into public.final_announcements (final_at, top)
  values (p_final, coalesce(t, '[]'::jsonb))
  on conflict (final_at) do nothing;

  if not found then
    return null;
  end if;

  return coalesce(t, '[]'::jsonb);
end;
$$;

notify pgrst, 'reload schema';
