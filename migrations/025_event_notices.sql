-- =====================================================================
--  025 — сообщения бота об ивентах (api/events-tick.js)
--
--  Таблица-«журнал отправленного»: у каждого события (старт/конец ивента, старт/конец набега)
--  свой ключ, например "golden-slot:start". Функция бота сначала вставляет ключ, и только если
--  вставка прошла (ключа ещё не было) — рассылает. Так каждое сообщение уходит ровно один раз,
--  сколько бы игроков одновременно ни «будили» бота.
--
--  Запустить один раз: Supabase → SQL Editor → вставить файл → Run. Повторный запуск ничего не испортит.
-- =====================================================================

create table if not exists public.event_notices (
  key      text primary key,
  sent_at  timestamptz not null default now(),
  sent     integer not null default 0,
  failed   integer not null default 0
);

alter table public.event_notices enable row level security;

drop policy if exists "event notices read" on public.event_notices;
create policy "event notices read" on public.event_notices for select to anon using (true);
drop policy if exists "event notices insert" on public.event_notices;
create policy "event notices insert" on public.event_notices for insert to anon with check (true);
drop policy if exists "event notices update" on public.event_notices;
create policy "event notices update" on public.event_notices for update to anon using (true) with check (true);
