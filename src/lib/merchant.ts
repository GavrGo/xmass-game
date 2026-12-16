// Событие «Месть торговца» (id angry-merchant): залог лучшей игры, задания, «Платить процент», выходки торговца.
// Числа — ИВЕНТЫ.торговец в config.ts, тексты — Т.ивенты.торговец, расписание и выходки — src/events.json.
//
// Состояние игрока хранится в users.artifacts (так оно общее для всех устройств и миграция не нужна):
//   seal:angry-merchant:<игра>      — какая игра в залоге (выбирается один раз при первом входе в событие)
//   seal-base:angry-merchant:<json> — {lvl, wl, ds}: уровень игры в залоге, цели «колесо» и «дуэли» (фиксируются один раз)
//   seal-prog:angry-merchant:<json> — {wl, sk, kc}: проиграно фишек на колесе, пропущено карт, бросков на 24 в тренировке костей
//   seal-free:angry-merchant:<как>  — залог снят: tasks (задания) | debt (платит процент)
//   seal-done:angry-merchant:<id>   — задание выполнено и уже записано в ленту админки (чтобы не писать дважды)
import { useEffect, useState } from "react";
import { ИВЕНТЫ, ИГРЫ_МАСТЕРСТВА } from "../config";
import { уровеньМастерства } from "../game/mastery";
import { supabase } from "./supabase";
import { состояние, useИвенты, РАСПИСАНИЕ, type ВидНабега } from "./events";
import { журнал } from "./activity";
import { поСиле, сила, моиДанные, силаГотова, useСила } from "./economy";
import { дневнойДоход, красиво } from "../game/strength";
import { послеНалога } from "./treasury";
import { выходкаКостями } from "./dice";
import type { User } from "../types";

export const ИВЕНТ = "angry-merchant" as const;
const П = ИВЕНТЫ.торговец;
const З = П.задания;

const ПРЕФ_ИГРА = `seal:${ИВЕНТ}:`;
const ПРЕФ_БАЗА = `seal-base:${ИВЕНТ}:`;
const ПРЕФ_СНЯТ = `seal-free:${ИВЕНТ}:`;
const ПРЕФ_ПРОГ = `seal-prog:${ИВЕНТ}:`;
const ПРЕФ_ГОТОВО = `seal-done:${ИВЕНТ}:`;
// В этой сессии уже записано в ленту (useЗалог открыт в двух местах сразу — список игр и окно залога)
const записано = new Set<string>();

export type КакСнят = "tasks" | "debt";
type База = { lvl: number; wl?: number; ds?: number }; // wl — цель «проиграть в колесе», ds — общая ставка дуэлей; фиксируются один раз
type Прогресс = { wl: number; sk: number; kc: number };

export interface Задание {
  id: "wheel" | "skip" | "duel" | "dice" | "mastery";
  цель: number;
  уровень?: number;       // для «докачать игры»: до какого уровня
  дуэлей?: number;        // для «дуэли»: сколько сыграно / сколько нужно
  нужноДуэлей?: number;
}

// ---------- Что сейчас ----------
export const идётМесть = () => состояние().текущий?.id === ИВЕНТ;
// Кости торговца (src/lib/dice.ts): выходку можно снять для себя (успех) или усилить (крах)
const снятаКостями = (id: string | undefined) => !!id && выходкаКостями(текущийИгрок, id) === "снят";
/** Во сколько раз выходка бьёт сильнее (крах в костях торговца) — 1, если не усилена. */
export const усилениеНабега = () => { const н = состояние().набег; return идётМесть() && н && выходкаКостями(текущийИгрок, н.id) === "усилен" ? ИВЕНТЫ.кости.торговец.усилениеКраха : 1; };
/** Выходка снята для игрока костями торговца. */
export const набегСнят = () => идётМесть() && снятаКостями(состояние().набег?.id);
export const текущийНабег = (): ВидНабега | null => {
  if (!идётМесть()) return null;
  const н = состояние().набег;
  return н && !снятаКостями(н.id) ? н.вид : null;
};
export function useНабег(): ВидНабега | null {
  const с = useИвенты();
  return с.текущий?.id === ИВЕНТ && с.набег && !снятаКостями(с.набег.id) ? с.набег.вид : null;
}

// ---------- Чтение artifacts ----------
const найти = (u: Pick<User, "artifacts"> | null | undefined, преф: string) => u?.artifacts?.find((a) => a.startsWith(преф))?.slice(преф.length);
export const играВЗалоге = (u: Pick<User, "artifacts"> | null | undefined) => найти(u, ПРЕФ_ИГРА) ?? null;
export const какСнят = (u: Pick<User, "artifacts"> | null | undefined) => (найти(u, ПРЕФ_СНЯТ) as КакСнят | undefined) ?? null;
function читатьJson<T>(u: Pick<User, "artifacts"> | null | undefined, преф: string): T | null {
  const s = найти(u, преф);
  if (!s) return null;
  try { return JSON.parse(s); } catch { return null; }
}
export const базаЗалога = (u: Pick<User, "artifacts"> | null | undefined) => читатьJson<База>(u, ПРЕФ_БАЗА);
export const прогрессЗалога = (u: Pick<User, "artifacts"> | null | undefined): Прогресс => ({ wl: 0, sk: 0, kc: 0, ...читатьJson<Прогресс>(u, ПРЕФ_ПРОГ) });

// Забеги по играм (user_stats.plays_*) — грузятся один раз перед выбором залога
let мойЗабеги: Record<string, number> | null = null;
let грузимЗабеги: Promise<void> | null = null;
function загрузитьЗабеги(telegramId: number): Promise<void> {
  if (мойЗабеги || грузимЗабеги) return грузимЗабеги ?? Promise.resolve();
  const поля = ИГРЫ_МАСТЕРСТВА.map((id) => "plays_" + id).join(", ");
  грузимЗабеги = Promise.resolve(supabase.from("user_stats").select(поля).eq("telegram_id", telegramId).maybeSingle())
    .then(({ data }) => { const р: Record<string, number> = {}; for (const id of ИГРЫ_МАСТЕРСТВА) р[id] = Number((data as any)?.["plays_" + id] ?? 0); мойЗабеги = р; })
    .catch(() => { мойЗабеги = {}; });
  return грузимЗабеги;
}

/**
 * «Любимая» игра (слот не участвует): по трём признакам — сколько забегов, сколько заработал (опыт мастерства копится из фишек этой игры)
 * и уровень мастерства. По каждому — доля от лучшей игры, сумма с весами ИВЕНТЫ.торговец.любимая. При равенстве — та, что раньше в списке.
 */
export function лучшаяИгра(u: Pick<User, "mastery">, забеги: Record<string, number> = мойЗабеги ?? {}): string {
  const В = ИВЕНТЫ.торговец.любимая;
  const xp = (id: string) => u.mastery?.[id]?.xp ?? 0;
  const ур = (id: string) => уровеньМастерства(xp(id)).уровень;
  const макс = (f: (id: string) => number) => Math.max(1, ...ИГРЫ_МАСТЕРСТВА.map(f));
  const мЗ = макс((id) => забеги[id] ?? 0), мX = макс(xp), мУ = макс(ур);
  let лучшая = ИГРЫ_МАСТЕРСТВА[0], счёт = -1;
  for (const id of ИГРЫ_МАСТЕРСТВА) {
    const с = В.забеги * ((забеги[id] ?? 0) / мЗ) + В.заработок * (xp(id) / мX) + В.мастерство * (ур(id) / мУ);
    if (с > счёт) { счёт = с; лучшая = id; }
  }
  return лучшая;
}

/** Заперта ли игра прямо сейчас (событие идёт, игра в залоге, залог не снят). */
export function заперта(u: Pick<User, "artifacts"> | null | undefined, игра: string): boolean {
  return идётМесть() && играВЗалоге(u) === игра && !какСнят(u);
}

/** Игрок платит процент: событие идёт, выбран «Платить процент» и задания ещё не выполнены. */
export function наПроценте(u: Pick<User, "artifacts"> | null | undefined): boolean {
  return идётМесть() && какСнят(u) === "debt";
}

// ---------- Числа по силе игрока: лидерам жёстче, отстающим мягче (lib/economy.ts) ----------
/** Цель задания «проиграть на колесе»: дни своего среднего дохода (по силе), две значащие цифры. */
export function цельКолеса(): number {
  const К = З.проигратьВКолесе;
  const д = моиДанные();
  if (!д) return К.безДанных;
  return Math.min(К.максимум, Math.max(К.минимум, красиво(дневнойДоход(д) * поСиле(К.днейДохода))));
}
/** Цель задания «дуэли»: общая ставка — доля своих ❤️ (по силе), две значащие цифры. */
export function цельДуэлей(хэпэшки: number): number {
  const Д = З.дуэли;
  return Math.max(Д.минимум, красиво(Math.max(0, хэпэшки) * поСиле(Д.доляХэпэшек)));
}
/** % «Платить процент». */
export const процентДолга = () => Math.round(поСиле(П.процентДолга));
/** Отстающих торговец щадит от выходок «Обменник закрыт» и «Рекорды не платят». */
export const пощажён = () => усилениеНабега() === 1 && сила() * 100 < П.пощадаСлабееПроц; // усиленная костями выходка не щадит
/** Личные числа выходки — для подписи «для вас: …». */
export function числоНабега(вид: ВидНабега): string {
  switch (вид) {
    case "commission": return `${комиссияНабега()}%`;
    case "markup": return `+${наценкаНабега()}%`;
    case "mastery-nerf": return `÷${делительНабега()}, −${100 - Math.round(остатокБонуса() * 100)}% дохода`;
    case "wheel-skulls": return `×${черепаНабега()}`;
    default: return "";
  }
}
// Личные числа выходок; крах в костях торговца умножает их на усилениеНабега()
const комиссияНабега = () => Math.min(95, Math.round(поСиле(П.комиссияНабега) * усилениеНабега()));
const наценкаНабега = () => Math.round(поСиле(П.наценкаПроц) * усилениеНабега());
const делительНабега = () => Math.round(поСиле(П.делительМастерства) * усилениеНабега() * 10) / 10;
const остатокБонуса = () => Math.round((поСиле(П.доляБонусаМастерства) / усилениеНабега()) * 100) / 100;
const черепаНабега = () => Math.round(поСиле(П.черепаНабегаМножитель) * усилениеНабега() * 100) / 100;

// ---------- Задания (цели по колесу и дуэлям — личные, по силе) ----------
export function заданияИгрока(u: Pick<User, "artifacts" | "mastery" | "hearts">): Задание[] {
  const б = базаЗалога(u);
  return [
    { id: "wheel", цель: Math.min(З.проигратьВКолесе.максимум, б?.wl ?? цельКолеса()) },
    { id: "skip", цель: З.пропуститьКарт },
    { id: "duel", цель: б?.ds ?? цельДуэлей(u.hearts ?? 0), нужноДуэлей: З.дуэли.штук },
    { id: "dice", цель: З.кости.раз },
    { id: "mastery", цель: З.игрДокачать, уровень: З.уровеньДокачать },
  ];
}
/** Сколько игр (любых, с игрой в залоге) на нужном уровне мастерства или выше. */
export function игрДокачано(u: Pick<User, "mastery">): number {
  return ИГРЫ_МАСТЕРСТВА.filter((g) => уровеньМастерства(u.mastery?.[g]?.xp ?? 0).уровень >= З.уровеньДокачать).length;
}

/** Доигранные дуэли игрока (вызвал он или его) после начала события: сколько их и сумма ставок самых крупных. */
export async function дуэлиСНачала(id: number, начало: number): Promise<{ штук: number; сумма: number }> {
  const { data, error } = await supabase.from("duels").select("bet")
    .or(`challenger_id.eq.${id},target_id.eq.${id}`).eq("status", "finished")
    .gte("created_at", new Date(начало).toISOString()).order("bet", { ascending: false }).limit(З.дуэли.штук);
  if (error) throw error;
  const ставки = (data ?? []).map((d: any) => Number(d.bet) || 0);
  return { штук: ставки.length, сумма: ставки.reduce((a, b) => a + b, 0) };
}

/** Считать ли сейчас прогресс заданий (событие идёт, залог есть и не отработан). */
function считаем(u: Pick<User, "artifacts"> | null | undefined) {
  return идётМесть() && !!играВЗалоге(u) && какСнят(u) !== "tasks";
}
/**
 * Добавка к прогрессу заданий для второго аргумента change (функция от игрока): wl — проиграно фишек на колесе,
 * sk — пропущено карт. Если считать не нужно — undefined (change вызывается как обычно).
 */
export function добавитьПрогресс(u: Pick<User, "artifacts"> | null | undefined, поле: keyof Прогресс, n: number) {
  if (n <= 0 || !считаем(u)) return undefined;
  return (x: User) => {
    const п = прогрессЗалога(x);
    п[поле] += n;
    return { artifacts: [...(x.artifacts ?? []).filter((a) => !a.startsWith(ПРЕФ_ПРОГ)), ПРЕФ_ПРОГ + JSON.stringify(п)] };
  };
}

// ---------- Процент торговцу ----------
type Доход = { chips?: number; tickets?: number; hearts?: number };
const КЛЮЧ_ОТДАНО = `100hp_event_debt_${ИВЕНТ}`;
let текущийИгрок: Pick<User, "artifacts"> | null = null;
/** UserContext сообщает, кто сейчас играет (чтобы доля бралась без передачи игрока в каждую игру). */
export function запомнитьИгрокаДляДоли(u: Pick<User, "artifacts"> | null) { текущийИгрок = u; }

export function отданоТорговцу(): Required<Доход> {
  try { return { chips: 0, tickets: 0, hearts: 0, ...JSON.parse(localStorage.getItem(КЛЮЧ_ОТДАНО) || "{}") }; } catch { return { chips: 0, tickets: 0, hearts: 0 }; }
}

/**
 * Выигрыш с учётом «долговой расписки»: если игрок сидит на проценте, торговец забирает свою долю
 * (процентДолга из config) от каждого положительного начисления. Возвращает то, что достанется игроку.
 * Вызывать там, где игра начисляет выигрыш (слот, колесо, мини-игры). Заодно берётся налог в казну (если идёт).
 */
export function послеДолга<T extends Доход>(доход: T): T {
  // Рождественская казна: налог с фишек (lib/treasury.ts) — здесь, потому что послеДолга зовут везде, где игра платит
  return послеНалога(долгТорговцу(доход));
}
function долгТорговцу<T extends Доход>(доход: T): T {
  if (!наПроценте(текущийИгрок)) return доход;
  const р = { ...доход };
  const взято: Required<Доход> = { chips: 0, tickets: 0, hearts: 0 };
  for (const к of ["chips", "tickets", "hearts"] as const) {
    const x = доход[к] ?? 0;
    if (x <= 0) continue;
    // дробь — случайным округлением, чтобы с мелких выигрышей торговец тоже брал (в среднем ровно процентДолга)
    const доля = Math.floor((x * процентДолга()) / 100 + Math.random());
    if (доля > 0) { (р as any)[к] = x - доля; взято[к] = доля; }
  }
  if (взято.chips || взято.tickets || взято.hearts) {
    const всего = отданоТорговцу();
    for (const к of ["chips", "tickets", "hearts"] as const) всего[к] += взято[к];
    try { localStorage.setItem(КЛЮЧ_ОТДАНО, JSON.stringify(всего)); } catch {}
    window.dispatchEvent(new CustomEvent("merchant-cut", { detail: взято }));
  }
  return р;
}

// ---------- Выходки торговца (в коде и events.json — «набеги») ----------
/** Комиссия обмена с учётом выходки «Комиссия 50%»: не ниже комиссияНабега. */
export function комиссияСНабегом(база: number): number {
  return текущийНабег() === "commission" ? Math.max(база, комиссияНабега()) : база;
}
/** Выходка «Комиссия 50%»: блэкджек не может снизить комиссию. */
export const комиссияЗаперта = () => текущийНабег() === "commission";
/** Выходка «Рекорды не платят»: надбавки за глобальный рекорд нет. */
export const рекордыОтменены = () => текущийНабег() === "no-records" && !пощажён();
/** Выходка «Обменник закрыт» (отстающих щадит). */
export const обменЗакрыт = () => текущийНабег() === "exchange-closed" && !пощажён();
/** Делитель опыта мастерства (выходка «Мастерство втрое медленнее»). */
export const делительМастерства = () => (текущийНабег() === "mastery-nerf" ? делительНабега() : 1);
/** Какая доля бонуса мастерства к фишкам остаётся (та же выходка режет и доход от мастерства). */
export const доляБонусаМастерства = () => (текущийНабег() === "mastery-nerf" ? остатокБонуса() : 1);
/** Цена прокачки и чёрного рынка с учётом выходки «Наценка 15%». */
export const сНаценкой = (цена: number) => (текущийНабег() === "markup" ? Math.ceil((цена * (100 + наценкаНабега())) / 100) : цена);
/** Множитель веса черепов на колесе (выходка «черепа на колесе»). */
export const множительЧерепов = () => (текущийНабег() === "wheel-skulls" ? черепаНабега() : 1);

// ---------- Хук залога для окна и списка игр ----------
export interface СостояниеЗалога {
  игра: string | null;
  снят: КакСнят | null;
  задания: (Задание & { сделано: number })[];
  всеСделаны: boolean;
  загрузка: boolean;
  обновить: () => void;
}

/**
 * Следит за залогом: при первом входе в событие выбирает игру и запоминает её уровень,
 * считает прогресс заданий, а когда все задания выполнены — снимает залог (и рвёт расписку).
 * change — из useUser.
 */
export function useЗалог(user: User | null, change: (d: any, e?: any) => Promise<void>, активен = true): СостояниеЗалога {
  const { текущий } = useИвенты(5000);
  const идёт = текущий?.id === ИВЕНТ;
  const игра = играВЗалоге(user);
  const снят = какСнят(user);
  const база = базаЗалога(user);
  const [дуэли, setДуэли] = useState<{ штук: number; сумма: number } | null>(null);
  const [метка, setМетка] = useState(0);
  useСила(); // цель по колесу фиксируется, когда сила и доход игрока уже загружены
  const готово = силаГотова();

  // 1) Первый вход в событие: выбрать игру и запомнить её уровень
  const [забегиЕсть, setЗабегиЕсть] = useState(мойЗабеги !== null);
  useEffect(() => {
    if (!идёт || !user || забегиЕсть) return;
    загрузитьЗабеги(user.telegram_id).then(() => setЗабегиЕсть(true));
  }, [идёт, user?.telegram_id, забегиЕсть]);
  useEffect(() => {
    if (!идёт || !user || !активен || (игра && база) || !готово || !забегиЕсть) return;
    change({}, (u: User) => {
      const a = (u.artifacts ?? []).filter((x) => !x.startsWith(ПРЕФ_ИГРА) && !x.startsWith(ПРЕФ_БАЗА) && !x.startsWith(ПРЕФ_ПРОГ));
      const и = играВЗалоге(u) ?? лучшаяИгра(u);
      const б: База = базаЗалога(u) ?? { lvl: уровеньМастерства(u.mastery?.[и]?.xp ?? 0).уровень, wl: цельКолеса(), ds: цельДуэлей(u.hearts ?? 0) };
      return { artifacts: [...a, ПРЕФ_ИГРА + и, ПРЕФ_БАЗА + JSON.stringify(б), ПРЕФ_ПРОГ + JSON.stringify(прогрессЗалога(u))] };
    }).catch(() => {});
  }, [идёт, user?.telegram_id, !!игра, !!база, активен, готово, забегиЕсть]);

  // 1б) Залог взят до появления цели по дуэлям — зафиксировать её сейчас (по текущим ❤️ и силе)
  useEffect(() => {
    if (!идёт || !user || !активен || !база || база.ds != null || !готово) return;
    change({}, (u: User) => {
      const б = базаЗалога(u);
      if (!б || б.ds != null) return {};
      return { artifacts: [...(u.artifacts ?? []).filter((x) => !x.startsWith(ПРЕФ_БАЗА)), ПРЕФ_БАЗА + JSON.stringify({ ...б, ds: цельДуэлей(u.hearts ?? 0) })] };
    }).catch(() => {});
  }, [идёт, user?.telegram_id, !!база, база?.ds, активен, готово]);

  // 2) Дуэли считаются по таблице duels (раз в 20 секунд, пока открыто)
  useEffect(() => {
    if (!идёт || !user || !активен || !база || !текущий) return;
    let отменено = false;
    const загрузить = () => дуэлиСНачала(user.telegram_id, текущий.начало).catch(() => ({ штук: 0, сумма: 0 })).then((n) => { if (!отменено) setДуэли(n); });
    загрузить();
    const т = setInterval(загрузить, 20_000);
    return () => { отменено = true; clearInterval(т); };
  }, [идёт, user?.telegram_id, !!база, активен, метка]);

  const п = прогрессЗалога(user);
  const задания = user && игра ? заданияИгрока(user).map((з) => {
    if (з.id === "duel") {
      // засчитано, только когда сыграно нужное число дуэлей и их общая ставка набрана
      const д = дуэли ?? { штук: 0, сумма: 0 };
      const готово = д.штук >= (з.нужноДуэлей ?? 1) && д.сумма >= з.цель;
      return { ...з, дуэлей: д.штук, сделано: готово ? з.цель : Math.min(з.цель - 1, д.сумма) };
    }
    const сделано = з.id === "wheel" ? п.wl : з.id === "skip" ? п.sk : з.id === "dice" ? п.kc : игрДокачано(user);
    return { ...з, сделано: Math.min(з.цель, сделано) };
  }) : [];
  const всеСделаны = задания.length > 0 && дуэли !== null && задания.every((з) => з.сделано >= з.цель);

  // 2б) Лента админки: каждое выполненное задание — один раз (метка seal-done в artifacts)
  const готовые = задания.filter((з) => з.сделано >= з.цель).map((з) => з.id).join(",");
  useEffect(() => {
    if (!идёт || !user || !игра || дуэли === null) return;
    for (const з of задания) {
      if (з.сделано < з.цель || user.artifacts?.includes(ПРЕФ_ГОТОВО + з.id) || записано.has(з.id)) continue;
      записано.add(з.id);
      change({}, (u: User) => (u.artifacts?.includes(ПРЕФ_ГОТОВО + з.id) ? {} : { artifacts: [...(u.artifacts ?? []), ПРЕФ_ГОТОВО + з.id] }))
        .then(() => журнал({ вид: "залог", игра, текст: з.id, очки: з.цель }), () => записано.delete(з.id));
    }
  }, [идёт, user?.telegram_id, игра, готовые, дуэли === null]);

  // 3) Все задания выполнены — залог снят «заданиями» (расписка рвётся)
  useEffect(() => {
    if (!идёт || !всеСделаны || снят === "tasks" || !user || записано.has("tasks")) return;
    записано.add("tasks");
    change({}, (u: User) => ({ artifacts: [...(u.artifacts ?? []).filter((x) => !x.startsWith(ПРЕФ_СНЯТ)), ПРЕФ_СНЯТ + "tasks"] }))
      .then(() => журнал({ вид: "залог", игра: игра ?? "", текст: "tasks", результат: "win" }), () => записано.delete("tasks"));
  }, [идёт, всеСделаны, снят]);

  return { игра, снят, задания, всеСделаны, загрузка: дуэли === null && !!база, обновить: () => setМетка((м) => м + 1) };
}

/** «Платить процент»: игра открывается сразу, торговец берёт долю выигрышей до конца события. */
export async function платитьПроцент(change: (d: any, e?: any) => Promise<void>, игра?: string | null) {
  await change({}, (u: User) => ({
    artifacts: [...(u.artifacts ?? []).filter((x) => !x.startsWith(ПРЕФ_СНЯТ)), ПРЕФ_СНЯТ + "debt"],
  }));
  журнал({ вид: "залог", игра: игра ?? "", текст: "debt", ставка: процентДолга(), результат: "lose" });
}

// ---------- Статистика админки: сколько игроков выполнили задания, сколько сдались ----------
const начало = () => РАСПИСАНИЕ.find((и) => и.id === ИВЕНТ)?.начало ?? 0;
type ДуэльАдмина = { challenger_id: number; target_id: number; bet: number; status: string; created_at: string };
/** Дуэли игрока для задания (как дуэлиСНачала, но по уже загруженному списку админки). */
function дуэлиИзСписка(id: number, дуэли: ДуэльАдмина[]) {
  const ставки = дуэли.filter((д) => д.status === "finished" && (д.challenger_id === id || д.target_id === id) && new Date(д.created_at).getTime() >= начало())
    .map((д) => д.bet).sort((а, б) => б - а).slice(0, З.дуэли.штук);
  return { штук: ставки.length, сумма: ставки.reduce((а, б) => а + б, 0) };
}
/** Состояние залога игрока для админки: игра, как снят, какие задания выполнены. Без залога — null. */
export function залогИгрока(u: User, дуэли: ДуэльАдмина[]) {
  const игра = играВЗалоге(u);
  if (!игра) return null;
  const п = прогрессЗалога(u);
  const д = дуэлиИзСписка(u.telegram_id, дуэли);
  const выполнены = заданияИгрока(u).filter((з) => {
    if (u.artifacts?.includes(ПРЕФ_ГОТОВО + з.id)) return true;
    const сделано = з.id === "wheel" ? п.wl : з.id === "skip" ? п.sk : з.id === "dice" ? п.kc : з.id === "mastery" ? игрДокачано(u) : д.штук >= З.дуэли.штук ? д.сумма : 0;
    return сделано >= з.цель;
  }).map((з) => з.id);
  return { игра, снят: какСнят(u), выполнены };
}
