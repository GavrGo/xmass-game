// Сила игрока в экономике (0 — самый отстающий, 1 — самый сильный) — для событий:
// позитивные дают отстающим больше, негативные сильнее бьют по лидерам. Числа — СИЛА_ИГРОКА и ИВЕНТЫ в config.ts.
//
// Формулы — game/strength.ts. Данные — users и user_stats (их читают все).
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { ботыЕсть } from "../api/users";
import { СИЛА_ИГРОКА, ИВЕНТЫ, type ПоСиле } from "../config";
import { значениеПоСиле, рассчитатьСилу, type ДанныеЭкономики } from "../game/strength";
export { рассчитатьСилу, type ДанныеЭкономики } from "../game/strength";

/** Загрузить экономику всех игроков (users + user_stats). */
export async function загрузитьЭкономику(): Promise<ДанныеЭкономики[]> {
  const боты = await ботыЕсть(); // боты (миграция 029) в силу игроков не идут
  const [u, s] = await Promise.all([
    supabase.from("users").select(`telegram_id, nickname, hearts, chips, tickets, slot_spins, free_spin_level, salary_level, time_level, exchange_level, trash_level, created_at, updated_at, banned${боты ? ", is_bot" : ""}`),
    supabase.from("user_stats").select("telegram_id, chips_earned, tickets_earned, hearts_won"),
  ]);
  if (u.error) throw u.error;
  const стат = new Map<number, any>((s.data ?? []).map((r: any) => [Number(r.telegram_id), r])); // нет колонок — считаем без них
  return (u.data ?? []).filter((r: any) => !r.banned && !r.is_bot).map((r: any) => ({ ...r, ...(стат.get(Number(r.telegram_id)) ?? {}), telegram_id: Number(r.telegram_id) }));
}

// ---------- Сила текущего игрока ----------
const КЛЮЧ_ТЕСТА = "100hp_strength_test";
let моя: number | null = null; // пока не загружено — середина (прежние «общие» числа)
let мои: ДанныеЭкономики | null = null; // экономика текущего игрока (для целей «от дохода»)
const слушатели = new Set<() => void>();
const уведомить = () => слушатели.forEach((f) => f());

/** Тест для админа: «как будто моя сила такая» (0…1) — только на этом устройстве. null — выключить. */
export function задатьТестСилы(s: number | null) {
  try { s === null ? localStorage.removeItem(КЛЮЧ_ТЕСТА) : localStorage.setItem(КЛЮЧ_ТЕСТА, String(s)); } catch {}
  уведомить();
}
export function тестСилы(): number | null {
  try { const v = localStorage.getItem(КЛЮЧ_ТЕСТА); return v === null ? null : Math.min(1, Math.max(0, Number(v))); } catch { return null; }
}

/** Экономика текущего игрока (null — ещё не загружена). */
export const моиДанные = () => мои;
/** Загружена ли сила (или включён тест) — чтобы не фиксировать цели по «средним» числам. */
export const силаГотова = () => тестСилы() !== null || моя !== null;

/** Сила текущего игрока 0…1 (до загрузки — 0.5). */
export function сила(): number { return тестСилы() ?? моя ?? 0.5; }

/** Значение «по силе»: слабому при 0, сильному при 1, между — плавно. */
export function поСиле(д: ПоСиле, s = сила()): number { return значениеПоСиле(д, s); }

/**
 * Значение «по силе» для Рождественской ярмарки: отстающим — всё, лидерам (сильнее ИВЕНТЫ.ярмарка.лидерыОтПроц) — почти ничего.
 * Пока сила не загружена — как лидеру: иначе лидер успел бы купить со скидкой сразу после входа.
 */
export function поСилеЯрмарки(д: ПоСиле, s = силаГотова() ? сила() : 1): number {
  const { отстающиеДоПроц: от, лидерыОтПроц: до } = ИВЕНТЫ.ярмарка;
  return значениеПоСиле(д, Math.min(1, Math.max(0, (s * 100 - от) / (до - от))));
}

let запущено: number | null = null;
/** Считать силу игрока при входе и раз в СИЛА_ИГРОКА.обновлятьМинут. */
export function запуститьСилу(telegramId: number) {
  if (запущено === telegramId) return;
  запущено = telegramId;
  const обновить = () => загрузитьЭкономику()
    .then((все) => {
      // Игра открыта — значит, играет: иначе лидер после пары дней отдыха считался бы самым слабым (сила 0) и получал максимум бонусов
      const список = все.map((д) => (д.telegram_id === telegramId ? { ...д, updated_at: new Date().toISOString() } : д));
      const s = рассчитатьСилу(список).get(telegramId);
      мои = список.find((д) => д.telegram_id === telegramId) ?? null;
      if (s !== undefined) моя = s;
      уведомить();
    })
    .catch((e) => console.warn("strength:", e));
  обновить();
  setInterval(обновить, СИЛА_ИГРОКА.обновлятьМинут * 60_000);
}

/** Сила для интерфейса (перерисовывается, когда пересчиталась). */
export function useСила(): number {
  const [с, setС] = useState(сила());
  useEffect(() => {
    const f = () => setС(сила());
    слушатели.add(f);
    return () => { слушатели.delete(f); };
  }, []);
  return с;
}
