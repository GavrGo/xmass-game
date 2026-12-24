// Проклятые игры: режим (переключатель над списком мини-игр), очки проклятий по категориям.
// Открываются вместе с престижем — после «Мести торговца» (тест — админка, карточка «Мести торговца», тест престижа).
// Очки хранятся в users.mastery под ключами `curse:rage` / `curse:shadow` / `curse:life` (база прибавляет, без миграции).
import { useEffect, useState } from "react";
import { ПРОКЛЯТЫЕ } from "../config";
import { престижОткрыт } from "./events";
import type { User } from "../types";
import type { КолонкаРекорда } from "../api/users";

export type Категория = "rage" | "shadow" | "life";
export const КАТЕГОРИИ: Категория[] = ["rage", "shadow", "life"];
export const ключОчков = (к: Категория) => `curse:${к}`;

// Тестер до релиза: админ ставит игроку галочку «Тестер проклятых игр» (карточка игрока) — флаг в users.mastery
// под ключом `beta:curses` (клиент mastery только прибавляет, поэтому флаг не затрётся; без миграции).
export const КЛЮЧ_ТЕСТЕРА = "beta:curses";
export const тестерПроклятых = (u: Pick<User, "mastery"> | null | undefined) => ((u?.mastery ?? {})[КЛЮЧ_ТЕСТЕРА]?.xp ?? 0) > 0;
let тестер = false;
/** Вызывается при каждой отрисовке игры с текущим игроком (App.tsx). */
export function запомнитьТестера(u: Pick<User, "mastery"> | null | undefined) { тестер = тестерПроклятых(u); }
export const проклятыеОткрыты = () => тестер || престижОткрыт();
export const естьПроклятая = (игра: string) => ПРОКЛЯТЫЕ.готовы.includes(игра);
export const категорияИгры = (игра: string): Категория => ПРОКЛЯТЫЕ.категория[игра] ?? "rage";

const КЛЮЧ = "100hp_cursed_mode";
const слушатели = new Set<(в: boolean) => void>();
/** Игрок включил проклятый режим (и он уже открыт). */
export function проклятыйРежим(): boolean {
  if (!проклятыеОткрыты()) return false;
  try { return localStorage.getItem(КЛЮЧ) === "1"; } catch { return false; }
}
export function задатьПроклятыйРежим(вкл: boolean) {
  try { if (вкл) localStorage.setItem(КЛЮЧ, "1"); else localStorage.removeItem(КЛЮЧ); } catch { /* нет */ }
  слушатели.forEach((ф) => ф(вкл));
}
export function useПроклятыйРежим(): [boolean, (в: boolean) => void] {
  const [в, setВ] = useState(проклятыйРежим);
  useEffect(() => { const ф = () => setВ(проклятыйРежим()); слушатели.add(ф); return () => { слушатели.delete(ф); }; }, []);
  return [в, задатьПроклятыйРежим];
}
/** Эта партия — проклятая (режим включён и у игры есть проклятая версия). */
export const проклятаяПартия = (игра: string) => проклятыйРежим() && естьПроклятая(игра);

/** Свои рекорды проклятых игр (миграция 034): с обычными не сравниваются. */
export const КОЛОНКА_ПРОКЛЯТОГО: Record<string, КолонкаРекорда> = {
  ksuha: "best_cursed_ksuha", babka: "best_cursed_babka", drift: "best_cursed_drift",
  match3: "best_cursed_match3", jira: "best_cursed_jira", puzzle: "best_cursed_puzzle",
};
/** Колонка рекорда партии: проклятая — своя, иначе обычная. */
export const колонкаРекорда = (игра: string, обычная: КолонкаРекорда, проклято: boolean): КолонкаРекорда =>
  (проклято ? КОЛОНКА_ПРОКЛЯТОГО[игра] ?? обычная : обычная);
/** Ошибка записи из-за того, что колонки проклятого рекорда ещё нет (миграция 034 не выполнена). */
export const нетКолонки = (e: unknown, колонка: string) => String((e as { message?: string })?.message ?? "").includes(колонка);

/** Очки проклятий игрока по категориям. */
export function очкиПроклятий(u: Pick<User, "mastery"> | null | undefined): Record<Категория, number> {
  const м = (u?.mastery ?? {}) as Record<string, { xp?: number }>;
  return { rage: Math.floor(м[ключОчков("rage")]?.xp ?? 0), shadow: Math.floor(м[ключОчков("shadow")]?.xp ?? 0), life: Math.floor(м[ключОчков("life")]?.xp ?? 0) };
}

/** Сколько очков проклятий за партию (или её часть — этап, уровень, доску): от базовых фишек
 *  (без прокачки ЗП, бонусов и потолка, но с множителем режима). Доход мини-игр выровнен по минутам игры,
 *  поэтому очки во всех проклятых играх фармятся одинаково быстро и растут вместе со сложностью забега.
 *  путь — множитель за пройденные стадии торговца (`множительПути` в fight.ts). */
export function очкиЗаПартию(игра: string, фишки: number, удача: number, путь: number): number {
  // бросок удачи действует и на очки проклятий: +N% (крах — −N%)
  const к = ПРОКЛЯТЫЕ.очкиЗаФишку * (ПРОКЛЯТЫЕ.множительОчков[игра] ?? 1) * Math.max(0, 1 + удача) * путь;
  return Math.max(0, Math.round(фишки * к));
}
/** Во сколько раз проклятая партия платит фишками больше обычной за тот же результат (обычная — ×1). */
export const множительФишек = (игра: string, проклято: boolean): number => (проклято ? ПРОКЛЯТЫЕ.множительФишек[игра] ?? 1 : 1);
/** Для change(…, …, мастерство): прибавка очков в категорию игры. */
export const прибавкаОчков = (игра: string, очки: number): Record<string, number> => (очки > 0 ? { [ключОчков(категорияИгры(игра))]: очки } : {});
