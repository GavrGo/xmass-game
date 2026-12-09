-- =====================================================================
--  022 — лента админки хранит больше истории
--
--  Было (019): раз в ~50 пачек удалялось всё старше 3 дней И всё, что за пределами
--  последних 5000 строк. При 20 активных игроках (автоспин, дуэли, игры) 5000 строк —
--  это меньше часа, поэтому назад на день посмотреть было нельзя.
--
--  Стало: храним 3 суток, предел — 300 000 строк (~100 МБ с индексами из 500 МБ
--  бесплатного Supabase). Плюс индексы для выборки «за период» и «по игроку».
--
--  Запустить один раз: Supabase → SQL Editor → вставить файл → Run.
-- =====================================================================

create or replace function public.activity_log_trim() returns trigger
language plpgsql security definer as $$
begin
  if random() < 0.02 then
    delete from public.activity_log where created_at < now() - interval '3 days';
    delete from public.activity_log
      where id < (select coalesce(max(id), 0) - 300000 from public.activity_log);
  end if;
  return null;
end $$;

-- Выборка «за период» уже идёт по activity_log_created_idx (019).
-- Для фильтра по виду события и поиска по игроку за период:
create index if not exists activity_log_kind_created_idx on public.activity_log (kind, created_at desc);
create index if not exists activity_log_player_created_idx on public.activity_log (telegram_id, created_at desc);
