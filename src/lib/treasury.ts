// «Рождественская казна» (миграция 028): налог с дохода в фишках (событие tax) и розыгрыш казны (событие treasury).
// Числа — ИВЕНТЫ.казна и ЗВЕЗДОПАД в config.ts, тексты — Т.ивенты.казна.
//
// Налог: игра удерживает процент из каждого выигрыша фишек (вызов — в послеДолга, lib/merchant.ts),
// копит его в телефоне и пачками отправляет в казну (treasury_pay_tax). Богатые платят больше,
// неактивные и самые отстающие — ничего. В тесте событий (админ) налог не удерживается.
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { getTelegramId } from "./telegram";
import { ИВЕНТЫ, ЗВЕЗДОПАД } from "../config";
import { поСиле, сила } from "./economy";
import { идётИвент, идётПоРасписанию, пройтиЛично, тестИвента, useИвенты } from "./events";

const К = ИВЕНТЫ.казна;
const КЛЮЧ_ДОЛГА = "100hp_treasury_pending";
const КЛЮЧ_ЗАПЛАЧЕНО = "100hp_treasury_paid";

// ---------- Налог ----------
/** Ставка налога для текущего игрока, %. */
export function ставкаНалога(): number {
  if (сила() * 100 < К.безНалогаСлабееПроц) return 0;
  return Math.round(поСиле(К.налогПроц));
}

let миграцияЕсть: boolean | null = null; // без миграции 028 налог не берём (его некуда положить)
async function проверитьМиграцию() {
  if (миграцияЕсть !== null) return миграцияЕсть;
  const { error } = await supabase.rpc("treasury_bank");
  миграцияЕсть = !error;
  return миграцияЕсть;
}

const читать = (ключ: string) => { try { return Number(localStorage.getItem(ключ) || 0) || 0; } catch { return 0; } };
const записать = (ключ: string, n: number) => { try { localStorage.setItem(ключ, String(n)); } catch {} };
/** Сколько налога удержано на этом телефоне (для окна события). */
export const удержаноНалога = () => читать(КЛЮЧ_ЗАПЛАЧЕНО);

let таймер: ReturnType<typeof setTimeout> | null = null;
async function отправитьНалог() {
  таймер = null;
  const n = читать(КЛЮЧ_ДОЛГА);
  const id = getTelegramId();
  if (n <= 0 || !id) return;
  const { error } = await supabase.rpc("treasury_pay_tax", { p_id: id, p_amount: n });
  if (!error) { записать(КЛЮЧ_ДОЛГА, Math.max(0, читать(КЛЮЧ_ДОЛГА) - n)); обновитьКазну(); return; }
  if (/tax_closed/.test(error.message)) записать(КЛЮЧ_ДОЛГА, 0); // налог уже закрыт — опоздавшее не отправить
}
function запланировать() {
  if (!таймер) таймер = setTimeout(отправитьНалог, К.отправлятьСекунд * 1000);
}
// Уходит из приложения — отправить сразу
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") отправитьНалог(); });
}
/** При запуске: дослать налог, оставшийся с прошлого раза. */
export function дослатьНалог() {
  проверитьМиграцию().then((есть) => { if (есть && читать(КЛЮЧ_ДОЛГА) > 0) отправитьНалог(); }).catch(() => {});
}

type Доход = { chips?: number; tickets?: number; hearts?: number };
/** Выигрыш после налога в казну (только фишки). Вызывается из послеДолга — то есть везде, где игра платит. */
export function послеНалога<T extends Доход>(доход: T): T {
  const x = доход.chips ?? 0;
  if (x <= 0 || !идётИвент("tax")) return доход;
  const ставка = ставкаНалога();
  if (ставка <= 0) return доход;
  // дробь — случайным округлением: с мелких выигрышей налог тоже берётся (в среднем ровно ставка)
  const налог = Math.min(x, Math.floor((x * ставка) / 100 + Math.random()));
  if (налог <= 0) return доход;
  // тест событий (админ): только показать, сколько бы взяли, — ничего не списывать
  if (тестИвента()) {
    window.dispatchEvent(new CustomEvent("treasury-tax", { detail: { налог, тест: true } }));
    return доход;
  }
  if (миграцияЕсть === false) return доход;
  if (миграцияЕсть === null) { проверитьМиграцию(); return доход; }
  записать(КЛЮЧ_ДОЛГА, читать(КЛЮЧ_ДОЛГА) + налог);
  записать(КЛЮЧ_ЗАПЛАЧЕНО, читать(КЛЮЧ_ЗАПЛАЧЕНО) + налог);
  запланировать();
  window.dispatchEvent(new CustomEvent("treasury-tax", { detail: { налог, тест: false } }));
  return { ...доход, chips: x - налог };
}

// ---------- Казна и мои попытки ----------
export interface Попытка { attempt: number; percent: number; chips: number; finished: boolean }
export interface СостояниеКазны { банк: number | null; налог: number; попытки: Попытка[]; загружено: boolean }

const слушатели = new Set<() => void>();
function обновитьКазну() { слушатели.forEach((f) => f()); }

export async function загрузитьКазну(): Promise<СостояниеКазны> {
  const id = getTelegramId();
  const [банк, налог, попытки] = await Promise.all([
    supabase.rpc("treasury_bank"),
    id ? supabase.from("treasury_tax").select("paid").eq("telegram_id", id).maybeSingle() : Promise.resolve({ data: null } as any),
    id ? supabase.from("treasury_plays").select("attempt, percent, chips, finished_at").eq("telegram_id", id).order("attempt") : Promise.resolve({ data: [] } as any),
  ]);
  миграцияЕсть = !банк.error;
  return {
    банк: банк.error ? null : Number(банк.data) || 0,
    налог: Number(налог.data?.paid) || 0,
    попытки: (попытки.data ?? []).map((п: any) => ({ attempt: п.attempt, percent: Number(п.percent) || 0, chips: Number(п.chips) || 0, finished: !!п.finished_at })),
    загружено: true,
  };
}

/** Казна, мой налог и мои попытки; обновляется, пока идёт или объявлено событие казны. */
export function useКазна(): СостояниеКазны & { обновить: () => void } {
  const { текущий, следующий } = useИвенты(5000);
  const нужно = [текущий?.id, следующий?.id].some((id) => id === "tax" || id === "treasury") || идётПоРасписанию("treasury");
  const [с, setС] = useState<СостояниеКазны>({ банк: null, налог: 0, попытки: [], загружено: false });
  const [метка, setМетка] = useState(0);
  useEffect(() => {
    if (!нужно) return;
    let жив = true;
    const загрузить = () => загрузитьКазну().then((н) => {
      // все попытки сыграны (в т.ч. на другом устройстве) — для игрока розыгрыш кончился: без плашки и оформления
      if (н.попытки.length >= ЗВЕЗДОПАД.попыток && идётПоРасписанию("treasury") && !тестИвента()) пройтиЛично("treasury");
      if (жив) setС(н);
    }).catch(() => {});
    загрузить();
    const т = setInterval(загрузить, К.обновлятьКазнуСекунд * 1000);
    слушатели.add(загрузить);
    return () => { жив = false; clearInterval(т); слушатели.delete(загрузить); };
  }, [нужно, метка]);
  return { ...с, обновить: () => setМетка((м) => м + 1) };
}

// ---------- Розыгрыш ----------
export type ОтветКазны = { ok: boolean; reason?: string; test?: boolean; attempt?: number; left?: number; percent?: number; chips?: number; total_percent?: number; bank?: number };

/** Начать попытку: сервер сразу её списывает (брошенная попытка = 0%). */
export async function начатьПопытку(): Promise<ОтветКазны> {
  const id = getTelegramId();
  if (!id) return { ok: false, reason: "no_user" };
  const { data, error } = await supabase.rpc("treasury_begin", { p_id: id });
  if (error) return { ok: false, reason: error.message };
  return data as ОтветКазны;
}

/** Закончить попытку: сервер начисляет фишки от казны. */
export async function закончитьПопытку(попытка: number, процент: number): Promise<ОтветКазны> {
  const id = getTelegramId();
  if (!id) return { ok: false, reason: "no_user" };
  const { data, error } = await supabase.rpc("treasury_finish", { p_id: id, p_attempt: попытка, p_percent: Math.round(процент * 1000) / 1000 });
  обновитьКазну();
  if (error) return { ok: false, reason: error.message };
  return data as ОтветКазны;
}
