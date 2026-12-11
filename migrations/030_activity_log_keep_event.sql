-- =====================================================================
--  030 — лента админки копит всё событие до 31 декабря
--
--  Было (022): храним 3 суток, предел 300 000 строк.
--  Стало: до конца 31.12.2026 (МСК) ничего не удаляется по возрасту — копится вся история
--  ивента для статистики по дням. Страховка от переполнения — предел 400 000 строк
--  (~130 МБ с индексами из 500 МБ бесплатного Supabase; при ~3–4 тыс. событий в день
--  месяц — это ~120 тыс. строк). С 1 января снова храним 3 суток.
--
--  Удалённые раньше дни не вернутся: история копится с момента запуска.
--  Запустить один раз: Supabase → SQL Editor → вставить файл → Run.
-- =====================================================================

create or replace function public.activity_log_trim() returns trigger
language plpgsql security definer as $$
begin
  if random() < 0.02 then
    if now() >= timestamptz '2027-01-01 00:00:00+03' then
      delete from public.activity_log where created_at < now() - interval '3 days';
    end if;
    delete from public.activity_log
      where id < (select coalesce(max(id), 0) - 400000 from public.activity_log);
  end if;
  return null;
end $$;
