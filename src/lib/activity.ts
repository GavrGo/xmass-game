// Живая лента действий игроков для админки.
//
// Как это устроено и почему не тормозит:
//   • события не уходят в базу по одному — они копятся в очереди и отправляются
//     одной пачкой раз в 1,2 секунды (а также при сворачивании вкладки);
//   • если сеть недоступна или запрос не удался — событие просто теряется,
//     игра никогда не ждёт ответа и не показывает ошибок;
//   • дуэли и побитые рекорды пишет сама база (триггеры в migrations/019), здесь их нет.
//
// Хочешь выключить ленту совсем — поставь ВКЛ = false (игра продолжит работать как раньше).

import { supabase } from "./supabase";
import { getTelegramId } from "./telegram";
import { статМакс } from "./stats";

const ВКЛ = true;
// Локальный запуск (npm run dev) с тестовым id из .env не пишет в боевую ленту,
// иначе в админке появляются «игроки» вида #111111. Включить для отладки: VITE_DEV_WRITE_LOG=1.
const ЛОКАЛЬНО = import.meta.env.DEV && import.meta.env.VITE_DEV_WRITE_LOG !== "1";

export type ВидСобытия = "игра" | "проклятая" | "кости" | "залог" | "колесо" | "слот" | "блэкджек" | "обмен" | "прокачка" | "рекорд" | "дуэль" | "прочее";

export interface Событие {
  вид: ВидСобытия;
  /** ключ игры: ksuha | match3 | puzzle | jira | babka | drift | wheel | slot | blackjack | duel;
   *  проклятая — те же ключи и merchant (бой с торговцем); кости — dice (бросок удачи) | dice-curse (снять проклятье) */
  игра?: string;
  /** очки / результат заезда */
  очки?: number;
  фишки?: number;
  билеты?: number;
  хэпэшки?: number;
  ставка?: number;
  соперник?: string;
  результат?: "win" | "lose" | "draw" | "sent" | "crash" | "";
  /** свободный текст (например, что именно прокачали) */
  текст?: string;
}

interface СтрокаЛога {
  telegram_id: number;
  nickname: string;
  emoji: string;
  kind: string;
  game: string;
  title: string;
  score: number;
  chips: number;
  tickets: number;
  hearts: number;
  bet: number;
  opponent: string;
  result: string;
  created_at: string;
}

/** Данные игрока для подписи в ленте (обновляются из UserContext). */
const я = { ник: "", эмодзи: "" };
export function запомнитьИгрока(ник?: string, эмодзи?: string) {
  if (ник) я.ник = ник;
  if (эмодзи) я.эмодзи = эмодзи;
}

const ОКНО_МС = 1200; // как часто отправляем пачку
const МАКС_В_ПАЧКЕ = 40; // больше не копим — отправляем раньше

let очередь: СтрокаЛога[] = [];
let таймер: ReturnType<typeof setTimeout> | null = null;
let слушатели = false;

/** Отправить накопленное одной пачкой. Никогда не бросает ошибок наружу. */
function отправить() {
  if (таймер) { clearTimeout(таймер); таймер = null; }
  if (!очередь.length) return;
  const пачка = очередь;
  очередь = [];
  supabase.from("activity_log").insert(пачка).then(
    () => {},
    () => {},
  );
}

function подписатьсяНаУход() {
  if (слушатели || typeof window === "undefined") return;
  слушатели = true;
  window.addEventListener("pagehide", отправить);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") отправить(); });
}

/** Записать событие игрока в живую ленту админки. */
export function журнал(с: Событие) {
  if (!ВКЛ || ЛОКАЛЬНО) return;
  const id = getTelegramId();
  if (!id) return;
  подписатьсяНаУход();
  // «Максимальный выигрыш» в статистике — выигрыш целой партии мини-игры или спина слота
  // (колесо присылает его само, без ставки). Миграция 031. «Лут казны» (starfall) — не выигрыш партии, а доля казны: не считаем.
  if ((с.вид === "игра" || с.вид === "проклятая" || с.вид === "слот") && с.игра !== "starfall" && (с.фишки ?? 0) > 0) статМакс("max_chips_win", Math.round(с.фишки!));

  очередь.push({
    telegram_id: id,
    nickname: я.ник,
    emoji: я.эмодзи,
    kind: с.вид,
    game: с.игра ?? "",
    title: с.текст ?? "",
    score: Math.round(с.очки ?? 0),
    chips: Math.round(с.фишки ?? 0),
    tickets: Math.round(с.билеты ?? 0),
    hearts: Math.round(с.хэпэшки ?? 0),
    bet: Math.round(с.ставка ?? 0),
    opponent: с.соперник ?? "",
    result: с.результат ?? "",
    created_at: new Date().toISOString(),
  });

  if (очередь.length >= МАКС_В_ПАЧКЕ) отправить();
  else if (!таймер) таймер = setTimeout(отправить, ОКНО_МС);
}

// =====================================================================
//  Чтение ленты (только для админки)
// =====================================================================

export interface ЗаписьЛенты {
  id: number;
  telegram_id: number | null;
  nickname: string;
  emoji: string;
  kind: string;
  game: string;
  title: string;
  score: number;
  chips: number;
  tickets: number;
  hearts: number;
  bet: number;
  opponent: string;
  result: string;
  created_at: string;
}

/** Последние события (свежие сверху). */
export async function загрузитьЛенту(сколько = 120): Promise<ЗаписьЛенты[]> {
  const { data, error } = await supabase
    .from("activity_log")
    .select("*")
    .order("id", { ascending: false })
    .limit(сколько);
  if (error) throw error;
  return (data ?? []) as ЗаписьЛенты[];
}

/**
 * События за период (свежие сверху). Supabase отдаёт максимум 1000 строк за запрос,
 * поэтому грузим страницами по 1000 — до «максимум». Вид события фильтрует база (есть индекс).
 */
export const МАКС_ЗА_ПЕРИОД = 20000;
export async function загрузитьПериод(
  от: Date, до: Date, вид?: string, приСтранице?: (сколько: number) => void,
): Promise<{ записи: ЗаписьЛенты[]; обрезано: boolean }> {
  const СТРАНИЦА = 1000;
  const записи: ЗаписьЛенты[] = [];
  for (let с = 0; с < МАКС_ЗА_ПЕРИОД; с += СТРАНИЦА) {
    let q = supabase
      .from("activity_log")
      .select("*")
      .gte("created_at", от.toISOString())
      .lt("created_at", до.toISOString());
    if (вид) q = q.eq("kind", вид);
    const { data, error } = await q.order("id", { ascending: false }).range(с, с + СТРАНИЦА - 1);
    if (error) throw error;
    записи.push(...((data ?? []) as ЗаписьЛенты[]));
    приСтранице?.(записи.length);
    if (!data || data.length < СТРАНИЦА) return { записи, обрезано: false };
  }
  return { записи, обрезано: true };
}

/**
 * Сколько событий в ленте за каждый из последних `дней` дней (по времени телефона), старые слева.
 * Считает база (head-запрос с count), строки не грузятся. До 31.12 лента копит всё (миграция 030), потом — 3 дня; пустые дни в начале админка не показывает.
 */
export async function событийПоДням(дней = 7): Promise<{ дата: Date; v: number }[]> {
  const сегодня = new Date();
  сегодня.setHours(0, 0, 0, 0);
  const дни = Array.from({ length: дней }, (_, i) => {
    const от = new Date(сегодня); от.setDate(от.getDate() - (дней - 1 - i));
    const до = new Date(от); до.setDate(до.getDate() + 1);
    return { от, до };
  });
  return Promise.all(дни.map(async ({ от, до }) => {
    const { count, error } = await supabase
      .from("activity_log")
      .select("id", { count: "exact", head: true })
      .gte("created_at", от.toISOString())
      .lt("created_at", до.toISOString());
    if (error) throw error;
    return { дата: от, v: count ?? 0 };
  }));
}

/** Подписка на новые события. Возвращает функцию отписки. */
export function слушатьЛенту(приСобытии: (з: ЗаписьЛенты) => void): () => void {
  const канал = supabase
    .channel("activity-feed")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "activity_log" }, (p) => {
      приСобытии(p.new as ЗаписьЛенты);
    })
    .subscribe();
  return () => { supabase.removeChannel(канал); };
}

/** Ник и эмодзи в ленте — текущие, по telegram_id: игрок, сменивший ник, показывается под новым
 *  (в записи хранится ник на момент события). Если игрока нет — остаётся записанный ник или #id. */
export function сТекущимиИменами(
  записи: ЗаписьЛенты[],
  игроки: { telegram_id: number; nickname: string; emoji: string }[],
): ЗаписьЛенты[] {
  const по = new Map(игроки.map((u) => [u.telegram_id, u]));
  return записи.map((з) => {
    const u = з.telegram_id == null ? undefined : по.get(з.telegram_id);
    return u && (u.nickname !== з.nickname || u.emoji !== з.emoji) ? { ...з, nickname: u.nickname, emoji: u.emoji } : з;
  });
}

/** Партии из ленты для статистики админки (кости, проклятые игры, перспективные): только нужные колонки, страницами по 1000. */
export interface ПартияЛенты { telegram_id: number | null; kind: string; game: string; title: string; opponent: string; score: number; chips: number; bet: number; result: string; created_at: string }
export async function загрузитьПартии(виды: string[], от: Date, максимум = 50000): Promise<ПартияЛенты[]> {
  const СТРАНИЦА = 1000;
  const записи: ПартияЛенты[] = [];
  for (let с = 0; с < максимум; с += СТРАНИЦА) {
    const { data, error } = await supabase.from("activity_log").select("telegram_id, kind, game, title, opponent, score, chips, bet, result, created_at")
      .in("kind", виды).gte("created_at", от.toISOString()).order("id", { ascending: false }).range(с, с + СТРАНИЦА - 1);
    if (error) throw error;
    записи.push(...((data ?? []) as ПартияЛенты[]));
    if (!data || data.length < СТРАНИЦА) break;
  }
  return записи;
}
