// Проклятые игры: режим (переключатель над списком мини-игр), очки проклятий по категориям.
// Открываются вместе с престижем — после «Мести торговца» (тест — админка, карточка «Мести торговца», тест престижа).
// Очки хранятся в users.mastery под ключами `curse:rage` / `curse:shadow` / `curse:life` (база прибавляет, без миграции).
import { useEffect, useState } from "react";
import { ПРОКЛЯТЫЕ, ПРЕСТИЖ } from "../config";
import { престижОткрыт } from "./events";
import type { User } from "../types";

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

/** Очки проклятий игрока по категориям. */
export function очкиПроклятий(u: Pick<User, "mastery"> | null | undefined): Record<Категория, number> {
  const м = (u?.mastery ?? {}) as Record<string, { xp?: number }>;
  return { rage: Math.floor(м[ключОчков("rage")]?.xp ?? 0), shadow: Math.floor(м[ключОчков("shadow")]?.xp ?? 0), life: Math.floor(м[ключОчков("life")]?.xp ?? 0) };
}

/** Сколько очков проклятий за партию: результат / эталон хорошего забега × очковЗаХорошийЗабег. */
export function очкиЗаПартию(игра: string, результат: number): number {
  const эталон = ПРЕСТИЖ.эталон[игра] ?? 1;
  return Math.max(0, Math.round((результат / эталон) * ПРОКЛЯТЫЕ.очковЗаХорошийЗабег));
}
/** Для change(…, …, мастерство): прибавка очков в категорию игры. */
export const прибавкаОчков = (игра: string, очки: number): Record<string, number> => (очки > 0 ? { [ключОчков(категорияИгры(игра))]: очки } : {});
