import { supabase } from "./supabase";
import { getTelegramId } from "./telegram";

export type ПолеСтатистики =
  | "seconds_in_game" | "slot_spins" | "wheel_spins"
  | "plays_ksuha" | "plays_match3" | "plays_puzzle" | "plays_jira" | "plays_babka" | "plays_blackjack" | "plays_drift"
  | "wheel_x3" | "wheel_x5" | "wheel_x10" | "wheel_x100" | "wheel_wins" | "wheel_losses" | "slot_bombs";

// Локальный запуск (npm run dev) не трогает боевую статистику. Включить: VITE_DEV_WRITE_LOG=1.
const ЛОКАЛЬНО = import.meta.env.DEV && import.meta.env.VITE_DEV_WRITE_LOG !== "1";

export function стат(поле: ПолеСтатистики, n = 1) {
  const id = getTelegramId();
  if (!id || n < 1 || ЛОКАЛЬНО) return;
  supabase.rpc("stat_inc", { p_id: id, p_field: поле, p_n: n }).then(() => {}, () => {});
}

export function статМакс(поле: "max_wheel_win_bet" | "max_wheel_loss_bet" | "max_chips_win", значение: number) {
  const id = getTelegramId();
  if (!id || значение < 1 || ЛОКАЛЬНО) return;
  supabase.rpc("stat_max", { p_id: id, p_field: поле, p_value: значение }).then(() => {}, () => {});
}

let запущено = false;

/** Считает секунды, пока приложение открыто и видно; отправляет раз в 30 с и при сворачивании. */
export function запуститьУчётВремени() {
  if (запущено) return;
  запущено = true;
  let накоплено = 0;
  const отправить = () => { if (накоплено > 0) { стат("seconds_in_game", накоплено); накоплено = 0; } };
  setInterval(() => {
    if (document.visibilityState === "visible") накоплено += 1;
    if (накоплено >= 30) отправить();
  }, 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") отправить(); });
  window.addEventListener("pagehide", отправить);
}

export interface СтрокаСтатистики {
  telegram_id: number;
  seconds_in_game: number;
  slot_spins: number;
  wheel_spins: number;
  plays_ksuha: number;
  plays_match3: number;
  plays_puzzle: number;
  plays_jira: number;
  plays_babka: number;
  plays_blackjack: number;
  plays_drift: number;
  duels_sent: number;
  wheel_x3?: number;
  wheel_x5?: number;
  wheel_x10?: number;
  wheel_x100?: number;
  wheel_wins?: number;
  wheel_losses?: number;
  slot_bombs?: number;
  max_wheel_win_bet?: number;
  max_wheel_loss_bet?: number;
  // Копилка балансов (считается триггером в базе, см. migrations/019_activity_log.sql)
  chips_earned?: number;
  chips_spent?: number;
  tickets_earned?: number;
  hearts_won?: number;
  hearts_lost?: number;
  max_chips_win?: number;
}

export async function загрузитьСтатистику(): Promise<СтрокаСтатистики[]> {
  const { data, error } = await supabase.from("user_stats").select("*");
  if (error) throw error;
  return data ?? [];
}

// =====================================================================
//  Данные для админки (вкладка «Статистика» и живая лента)
// =====================================================================

export interface СтрокаДуэли {
  id: string;
  challenger_id: number;
  target_id: number;
  bet: number;
  status: string;
  winner_id: number | null;
  created_at: string;
  finished_at: string | null;
}

/** Все дуэли (для дайджеста). Свежие сверху. */
export async function загрузитьВсеДуэли(предел = 4000): Promise<СтрокаДуэли[]> {
  const { data, error } = await supabase
    .from("duels")
    .select("id, challenger_id, target_id, bet, status, winner_id, created_at, finished_at")
    .order("created_at", { ascending: false })
    .limit(предел);
  if (error) throw error;
  return (data ?? []) as СтрокаДуэли[];
}

export interface СтрокаРекорда {
  id: number;
  column_key: string;
  old_holder: number;
  old_nick: string;
  new_holder: number;
  new_nick: string;
  value: number;
  created_at: string;
}

/** История побитых рекордов (для дайджеста). */
export async function загрузитьВсеРекорды(предел = 400): Promise<СтрокаРекорда[]> {
  const { data, error } = await supabase
    .from("record_notices")
    .select("id, column_key, old_holder, old_nick, new_holder, new_nick, value, created_at")
    .order("id", { ascending: false })
    .limit(предел);
  if (error) throw error;
  return (data ?? []) as СтрокаРекорда[];
}
