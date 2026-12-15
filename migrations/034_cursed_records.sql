-- 034: свои рекорды проклятых мини-игр (они хардкорнее, с обычными не сравниваются).
-- Колонки best_* — user_apply сам пишет их «только растут» (020), антифрод «record_jump» тоже их видит (026).
-- Ksuha — препятствия, Бабка — дороги, Drift — очки, 3 в ряд — этапы, Jira — уровень, пятнашки — сколько проклятых собрано.
alter table public.users add column if not exists best_cursed_ksuha integer not null default 0;
alter table public.users add column if not exists best_cursed_babka integer not null default 0;
alter table public.users add column if not exists best_cursed_drift integer not null default 0;
alter table public.users add column if not exists best_cursed_match3 integer not null default 0;
alter table public.users add column if not exists best_cursed_jira integer not null default 0;
alter table public.users add column if not exists best_cursed_puzzle integer not null default 0;

-- Готово. Пока миграции нет, игра платит как обычно, а проклятый рекорд просто не сохраняется.
