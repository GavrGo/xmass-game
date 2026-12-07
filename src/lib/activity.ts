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

const ВКЛ = true;

export type ВидСобытия = "игра" | "колесо" | "слот" | "блэкджек" | "обмен" | "прокачка" | "рекорд" | "дуэль" | "прочее";

export interface Событие {
  вид: ВидСобытия;
  /** ключ игры: ksuha | match3 | puzzle | jira | babka | drift | wheel | slot | blackjack | duel */
  игра?: string;
  /** очки / результат заезда */
  очки?: number;
  фишки?: number;
  билеты?: number;
  хэпэшки?: number;
  ставка?: number;
  соперник?: string;
  результат?: "win" | "lose" | "draw" | "sent" | "";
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
  if (!ВКЛ) return;
  const id = getTelegramId();
  if (!id) return;
  подписатьсяНаУход();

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
