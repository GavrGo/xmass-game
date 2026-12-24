// Ивенты: расписание (src/events.json), серверное время, текущее состояние, моды и личные итоги.
// Числа модов — в src/config.ts (ИВЕНТЫ), тексты — в src/texts.ts (Т.ивенты).
import { useEffect, useState } from "react";
import расписание from "../events.json";
import { ИВЕНТЫ } from "../config";
import { поСиле, поСилеЯрмарки } from "./economy";
import { ПРЕСТИЖ } from "../config";
import { подключитьПрестиж } from "../game/mastery";
import { supabase } from "./supabase";
import { getTelegramId } from "./telegram";

export type IdИвента = "golden-slot" | "tax" | "treasury" | "angry-merchant" | "fair" | "bounty";
export type ВидНабега = "exchange-closed" | "wheel-skulls" | "commission" | "no-records" | "mastery-nerf" | "markup";
export const ВИДЫ_НАБЕГОВ: ВидНабега[] = ["exchange-closed", "commission", "wheel-skulls", "no-records", "mastery-nerf", "markup"];
export interface Набег { id: string; вид: ВидНабега; начало: number; конец: number }
export interface Ивент { id: IdИвента; враг: boolean; анонс: number; начало: number; конец: number; набеги: Набег[] }

const t = (s: string) => Date.parse(s);
export const РАСПИСАНИЕ: Ивент[] = расписание.ивенты.map((и: any) => ({
  id: и.id, враг: и.вид === "враг", анонс: t(и.анонс), начало: t(и.начало), конец: t(и.конец),
  набеги: (и.набеги ?? []).map((н: any) => ({ id: н.id, вид: н.вид, начало: t(н.начало), конец: t(н.конец) })),
}));

// ---------- Серверное время: сдвиг по заголовку Date ответа сервера (часы телефона могут врать) ----------
// После сверки время идёт от монотонных часов (performance.now): перевод часов телефона назад
// не продлевает событие. При возврате в приложение и раз в 5 минут сверяемся с сервером заново
// (в фоне монотонные часы на некоторых телефонах стоят).
let сдвиг = 0;
let опора: { сервер: number; perf: number } | null = null;
export const сейчас = () => (опора ? опора.сервер + (performance.now() - опора.perf) : Date.now() + сдвиг);
export async function синхронизироватьВремя() {
  try {
    const t0 = Date.now(), p0 = performance.now();
    const r = await fetch(`/?time=${t0}`, { method: "HEAD", cache: "no-store" });
    const t1 = Date.now(), p1 = performance.now();
    const d = r.headers.get("date");
    if (d) {
      const сервер = Date.parse(d) + 500; // Date округлён до секунды
      сдвиг = сервер - (t0 + t1) / 2;
      опора = { сервер, perf: (p0 + p1) / 2 };
    }
    уведомить();
  } catch {}
}
if (typeof window !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") синхронизироватьВремя(); });
  setInterval(() => { if (document.visibilityState === "visible") синхронизироватьВремя(); }, 5 * 60_000);
}

// ---------- Престиж мастерства: открывается после конца события ПРЕСТИЖ.открытиеПосле (или тест админа) ----------
const КЛЮЧ_ТЕСТА_ПРЕСТИЖА = "100hp_prestige_test";
export function престижОткрыт(): boolean {
  try { if (localStorage.getItem(КЛЮЧ_ТЕСТА_ПРЕСТИЖА) === "1") return true; } catch {}
  const и = РАСПИСАНИЕ.find((x) => x.id === ПРЕСТИЖ.открытиеПосле);
  return !!и && сейчас() >= и.конец;
}
export const тестПрестижа = () => { try { return localStorage.getItem(КЛЮЧ_ТЕСТА_ПРЕСТИЖА) === "1"; } catch { return false; } };
export function задатьТестПрестижа(вкл: boolean) {
  try { вкл ? localStorage.setItem(КЛЮЧ_ТЕСТА_ПРЕСТИЖА, "1") : localStorage.removeItem(КЛЮЧ_ТЕСТА_ПРЕСТИЖА); } catch {}
  уведомить();
}
подключитьПрестиж(престижОткрыт);

// ---------- Тестовый режим для админа: ивент «как будто идёт» или «в анонсе» прямо сейчас ----------
const КЛЮЧ_ТЕСТА = "100hp_event_test";
type Тест = { id: IdИвента; режим: "анонс" | "идёт" | "итог"; с: number; набег?: ВидНабега };
function прочитатьТест(): Тест | null {
  try { return JSON.parse(localStorage.getItem(КЛЮЧ_ТЕСТА) || "null"); } catch { return null; }
}
export function тестИвента(): Тест | null { return прочитатьТест(); }
export function задатьТест(id: IdИвента | null, режим: Тест["режим"] = "идёт", набег?: ВидНабега) {
  try {
    if (!id) localStorage.removeItem(КЛЮЧ_ТЕСТА);
    else {
      // набег в тесте: ивент идёт, и набег этого вида начался только что (окно ивента не показываем заново)
      const прошлый = прочитатьТест();
      const с = набег && прошлый?.id === id && прошлый.режим === "идёт" ? прошлый.с : сейчас();
      localStorage.setItem(КЛЮЧ_ТЕСТА, JSON.stringify({ id, режим, с, набег, сНабега: сейчас() }));
      if (набег) { уведомить(); return; }
      // сбрасываем «уже видел», чтобы окно показалось снова (итоги показываются тем, кто видел старт)
      // флажки теста — свои, отдельно от настоящих: тест не «съедает» окна настоящего события
      if (режим === "итог") localStorage.setItem(ключТеста("seen", id), "1");
      else localStorage.removeItem(ключТеста("seen", id));
      localStorage.removeItem(ключТеста("summary", id));
      if (режим !== "итог") localStorage.removeItem(ключТеста("gain", id));
    }
  } catch {}
  уведомить();
}
function расписаниеСТестом(): Ивент[] {
  const тест = прочитатьТест();
  if (!тест) return РАСПИСАНИЕ;
  return РАСПИСАНИЕ.map((и) => {
    if (и.id !== тест.id) return { ...и, анонс: Infinity, начало: Infinity, конец: Infinity };
    const длит = и.конец - и.начало;
    if (тест.режим === "анонс") return { ...и, анонс: тест.с - 1000, начало: тест.с + 3 * 3600_000, конец: тест.с + 3 * 3600_000 + длит };
    if (тест.режим === "итог") return { ...и, анонс: тест.с - 2 * длит, начало: тест.с - длит - 1000, конец: тест.с - 1000 };
    const сдвинуть = тест.с - 1000 - и.начало;
    if (тест.набег) {
      const сН = (тест as any).сНабега ?? тест.с;
      return { ...и, анонс: и.анонс + сдвинуть, начало: тест.с - 1000, конец: тест.с - 1000 + длит, набеги: [{ id: "test", вид: тест.набег, начало: сН - 1000, конец: сН + 3 * 3600_000 }] };
    }
    return { ...и, анонс: и.анонс + сдвинуть, начало: тест.с - 1000, конец: тест.с - 1000 + длит, набеги: и.набеги.map((н) => ({ ...н, начало: н.начало + сдвинуть, конец: н.конец + сдвинуть })) };
  });
}

// ---------- Состояние ----------
export interface СостояниеИвентов {
  сейчас: number;
  текущий: Ивент | null;        // идёт прямо сейчас
  следующий: Ивент | null;      // объявлен (идёт таймер), ещё не начался
  набег: Набег | null;          // идёт набег торговца
  прошедший: Ивент | null;      // последний закончившийся (для окна итогов)
}
// ---------- Событие, которое игрок уже прошёл лично ----------
// «Розыгрыш казны»: сыграл все попытки — для него событие кончилось (без плашки и оформления), хотя для других ещё идёт.
// Флажок хранит начало события — следующее такое же событие (или тест) его не задевает.
const ключЛичноПрошёл = (id: IdИвента) => `100hp_event_done_${id}`;
function личноПрошёл(и: Ивент): boolean {
  if (прочитатьТест()) return false; // в тесте админа — всегда как у всех
  try { return localStorage.getItem(ключЛичноПрошёл(и.id)) === String(и.начало); } catch { return false; }
}
/** Отметить, что игрок прошёл идущее событие id: оформление и плашка выключаются сразу. */
export function пройтиЛично(id: IdИвента) {
  const и = состояние(сейчас(), false).текущий;
  if (!и || и.id !== id || прочитатьТест()) return;
  try { if (localStorage.getItem(ключЛичноПрошёл(id)) === String(и.начало)) return; localStorage.setItem(ключЛичноПрошёл(id), String(и.начало)); } catch { return; }
  уведомить();
}

/** лично = false — как по расписанию, не глядя на то, прошёл ли игрок событие (экран самой игры события). */
export function состояние(т = сейчас(), лично = true): СостояниеИвентов {
  const список = расписаниеСТестом();
  const поРасписанию = список.find((и) => т >= и.начало && т < и.конец) ?? null;
  const текущий = поРасписанию && лично && личноПрошёл(поРасписанию) ? null : поРасписанию;
  const следующий = текущий ? null : список.filter((и) => т >= и.анонс && т < и.начало && и !== поРасписанию).sort((a, b) => a.начало - b.начало)[0] ?? null;
  const набег = текущий?.набеги.find((н) => т >= н.начало && т < н.конец) ?? null;
  const прошедший = список.filter((и) => т >= и.конец).sort((a, b) => b.конец - a.конец)[0] ?? null;
  return { сейчас: т, текущий, следующий, набег, прошедший };
}

const слушатели = new Set<() => void>();
function уведомить() { слушатели.forEach((f) => f()); }

/** Состояние ивентов, обновляется раз в тикМс (по умолчанию раз в секунду). */
export function useИвенты(тикМс = 1000): СостояниеИвентов {
  const [с, setС] = useState(() => состояние());
  useEffect(() => {
    const обновить = () => setС(состояние());
    слушатели.add(обновить);
    const т = setInterval(обновить, тикМс);
    return () => { слушатели.delete(обновить); clearInterval(т); };
  }, [тикМс]);
  return с;
}

/** Зимний слот на главном (снег, гирлянда, изморозь): включается с началом Ярмарки и остаётся навсегда. */
export function зимнийСлот(): boolean {
  const и = расписаниеСТестом().find((x) => x.id === "fair");
  return !!и && сейчас() >= и.начало;
}

// ---------- Моды ----------
export function идётИвент(id: IdИвента): boolean { return состояние().текущий?.id === id; }
/** Идёт ли событие по расписанию — даже если игрок его уже прошёл (сервер казны смотрит на расписание). */
export function идётПоРасписанию(id: IdИвента): boolean { return состояние(сейчас(), false).текущий?.id === id; }
/** Множитель выплат слота (Золотой слот): отстающим больше, лидерам меньше (сила игрока, lib/economy.ts). */
export function множительСлота(): number {
  return идётИвент("golden-slot") ? Math.round(поСиле(ИВЕНТЫ.золотойСлот.множительВыплат) * 100) / 100 : 1;
}
/** Событие, которое сейчас даёт надбавку в мини-играх (Золотой слот, Ярмарка), или null. */
export function событиеСБонусом(): "golden-slot" | "fair" | null {
  const id = состояние().текущий?.id;
  return id === "golden-slot" || id === "fair" ? id : null;
}
/** Надбавка события к фишкам мини-игр сверху (0.2 = +20%), отстающим больше. Вне события — 0. */
export function бонусСобытияМиниИгр(): number {
  const id = событиеСБонусом();
  if (!id) return 0;
  return Math.round((id === "fair" ? поСилеЯрмарки(ИВЕНТЫ.ярмарка.бонусМиниИгр) : поСиле(ИВЕНТЫ.золотойСлот.бонусМиниИгр)) * 100) / 100;
}
/** Рождественская ярмарка: скидка на прокачку и чёрный рынок, целые %. Вне события — 0. */
export const скидкаЯрмарки = () => (идётИвент("fair") ? Math.round(поСилеЯрмарки(ИВЕНТЫ.ярмарка.скидкаПроц)) : 0);
/** Рождественская ярмарка: на сколько % меньше своя комиссия обмена и её рост. Вне события — 0. */
export const скидкаКомиссииЯрмарки = () => (идётИвент("fair") ? Math.round(поСилеЯрмарки(ИВЕНТЫ.ярмарка.скидкаКомиссииПроц)) : 0);

// ---------- Личное: видел ли окно, итоги ----------
const ключ = (что: string, id: string) => `100hp_event_${что}_${id}`;
function ключТеста(что: string, id: string) { return `100hp_event_test_${что}_${id}`; }
/** Флажки окна и выгода: в тесте админа — свои ключи, чтобы тест не отмечал настоящее событие показанным. */
function ключЛичный(что: string, id: IdИвента) { return прочитатьТест()?.id === id ? ключТеста(что, id) : ключ(что, id); }
export function видел(что: "seen" | "summary", id: IdИвента): boolean {
  try { return localStorage.getItem(ключЛичный(что, id)) === "1"; } catch { return true; }
}
export function отметить(что: "seen" | "summary", id: IdИвента) {
  try { localStorage.setItem(ключЛичный(что, id), "1"); } catch {}
}
export type Выгода = { chips: number; tickets: number; hearts: number };
export function выгода(id: IdИвента): Выгода {
  try { return { chips: 0, tickets: 0, hearts: 0, ...JSON.parse(localStorage.getItem(ключЛичный("gain", id)) || "{}") }; } catch { return { chips: 0, tickets: 0, hearts: 0 }; }
}
export function добавитьВыгоду(id: IdИвента, д: Partial<Выгода>) {
  const в = выгода(id);
  for (const k of ["chips", "tickets", "hearts"] as const) в[k] += д[k] ?? 0;
  try { localStorage.setItem(ключЛичный("gain", id), JSON.stringify(в)); } catch {}
  if (НА_СЕРВЕР.includes(id) && прочитатьТест()?.id !== id && !таймерВыгоды) таймерВыгоды = setTimeout(() => { таймерВыгоды = null; отправитьВыгоду(id); }, 20_000);
}

// ---------- Итоги события на сервере (миграция 031): моя прибавка и сумма по всем игрокам ----------
// В телефоне копится «сколько прибавило событие» и «сколько уже отправлено»; разница уходит пачками.
const НА_СЕРВЕР: IdИвента[] = ["golden-slot"];
let таймерВыгоды: ReturnType<typeof setTimeout> | null = null;
let отправляется = false;
function отправлено(id: IdИвента): Выгода {
  try { return { chips: 0, tickets: 0, hearts: 0, ...JSON.parse(localStorage.getItem(ключ("gainSent", id)) || "{}") }; } catch { return { chips: 0, tickets: 0, hearts: 0 }; }
}
export async function отправитьВыгоду(id: IdИвента) {
  const tg = getTelegramId();
  if (!tg || отправляется || !НА_СЕРВЕР.includes(id) || прочитатьТест()?.id === id) return; // тест на сервер не идёт
  const в = выгода(id), о = отправлено(id);
  const д = { chips: в.chips - о.chips, tickets: в.tickets - о.tickets, hearts: в.hearts - о.hearts };
  if (д.chips <= 0 && д.tickets <= 0 && д.hearts <= 0) return;
  отправляется = true;
  try {
    const { error } = await supabase.rpc("event_gain_add", { p_id: tg, p_event: id, p_chips: д.chips, p_tickets: д.tickets, p_hearts: д.hearts });
    if (!error) try { localStorage.setItem(ключ("gainSent", id), JSON.stringify(в)); } catch {}
  } catch {} finally { отправляется = false; }
}
if (typeof window !== "undefined") {
  setTimeout(() => НА_СЕРВЕР.forEach(отправитьВыгоду), 5000); // то, что накопилось до выкладки или до закрытия игры
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") НА_СЕРВЕР.forEach(отправитьВыгоду); });
}
export type ИтогиВыгоды = { моя: Выгода; все: Выгода & { players: number } | null };
/** Итоги события: моя прибавка (со всех устройств, если сервер ответил) и сумма по всем игрокам. */
export async function итогиВыгоды(id: IdИвента): Promise<ИтогиВыгоды> {
  const локально = выгода(id);
  if (!НА_СЕРВЕР.includes(id)) return { моя: локально, все: null };
  await отправитьВыгоду(id);
  const tg = getTelegramId();
  const [всеО, мояО] = await Promise.all([
    supabase.rpc("event_gain_total", { p_event: id }),
    tg ? supabase.from("event_gains").select("chips,tickets,hearts").eq("telegram_id", tg).eq("event_id", id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const с = мояО.data as Выгода | null;
  const моя = с ? { chips: Math.max(Number(с.chips), локально.chips), tickets: Math.max(Number(с.tickets), локально.tickets), hearts: Math.max(Number(с.hearts), локально.hearts) } : локально;
  const в = всеО.error ? null : (всеО.data as any);
  return { моя, все: в ? { chips: Number(в.chips), tickets: Number(в.tickets), hearts: Number(в.hearts), players: Number(в.players) } : null };
}

// ---------- Бот: сообщения в Telegram о старте и конце ивентов и набегов ----------
// Сервер (api/events-tick.js) шлёт каждое событие ровно один раз; игра лишь «будит» его, когда граница прошла.
const ОКНО_МС = 6 * 3600_000;
function границыЗа(т: number): string[] {
  const к: string[] = [];
  for (const и of РАСПИСАНИЕ) {
    const п = (ключ: string, когда: number) => { if (когда <= т && т - когда < ОКНО_МС) к.push(ключ); };
    п(`${и.id}:start`, и.начало); п(`${и.id}:end`, и.конец);
    for (const н of и.набеги) { п(`${и.id}:${н.id}:start`, н.начало); п(`${и.id}:${н.id}:end`, н.конец); }
  }
  return к;
}
export async function разбудитьБота() {
  const ждут = границыЗа(сейчас()).filter((к) => { try { return localStorage.getItem(ключ("tick", к)) !== "1"; } catch { return true; } });
  if (!ждут.length) return;
  try {
    const r = await fetch("/api/events-tick", { method: "POST" });
    if (!r.ok) return;
    const j = await r.json();
    if (j?.ok) ждут.forEach((к) => { try { localStorage.setItem(ключ("tick", к), "1"); } catch {} });
  } catch {}
}
