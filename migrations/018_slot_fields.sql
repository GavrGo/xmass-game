-- СЛОТ: поля прогресса (опыт слота и гарантия сердечек).
-- ВЫПОЛНИТЬ ОДИН РАЗ в Supabase → SQL Editor (после 017_verified).
--
-- Что делает:
--   1) users.slot_spins — опыт слота. Теперь копится за ПОТРАЧЕННЫЕ БИЛЕТЫ:
--      ставка x1 → +1, x3 → +3, x5 → +5, x10 → +10 за крутку.
--   2) users.slot_pity — сколько круток подряд не выпадало сердечко.
--      Когда доходит до порога из config.ts (ОПЫТ_СЛОТА.гарантияСпинов),
--      сердечки выпадают принудительно, счётчик обнуляется.
--
-- Обе колонки добавляются безопасно: если они уже есть — ничего не сломается.

alter table public.users
  add column if not exists slot_spins integer not null default 0;

alter table public.users
  add column if not exists slot_pity integer not null default 0;

-- Готово. После этого крутите слот — опыт и гарантия начнут сохраняться.
