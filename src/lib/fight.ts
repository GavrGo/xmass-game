// Бой с торговцем — состояние игрока и награды (логика боя — src/game/merchantFight.ts).
// users.artifacts: `mfight:<json>` — {s: стадия, k: купленные карты в колоде, b: 1 — идёт бой (ушёл посреди — поражение),
// v: 1 — колода ещё не была в бою (можно вернуть карту с возвратом очков), best: лучшая пройденная стадия};
// рогалик: hp — здоровье между боями (нет — полное), mh/en — сколько раз прокачан максимум HP / энергия (навсегда),
// ba/bd — куплены бусты ярости/закалки на следующий бой, sv/ob — свитки изгнания / обереги (выпадают с торговца),
// rb — сколько копий базовых карт изгнано свитком {id: n};
// `mfight-bonus:<json>` — {t: когда получен бонус, p: доля} — бонус к фишкам мини-игр за каждую 5-ю стадию.
// Очки проклятий — users.mastery `curse:<категория>` (src/lib/curses.ts): покупка карты вычитает их.
import { ПРОКЛЯТЫЕ } from "../config";
import type { User } from "../types";
import { сейчас } from "./events";
import { поСиле } from "./economy";
import { ключОчков } from "./curses";
import { ценаКарты, базовые, type ВходИгрока, type Очки } from "../game/merchantFight";
import { выдатьЖетон, type ВидЖетона } from "../api/duels";

export const ПРЕФ_БОЯ = "mfight:";
export const ПРЕФ_БОНУСА = "mfight-bonus:";
export type СостояниеБоя = {
  s: number; k: string[]; b?: 1; v?: 1; best: number;
  hp?: number; mh?: number; en?: number; ba?: 1; bd?: 1; sv?: number; ob?: number; rb?: Record<string, number>;
};

function прочитать<T>(u: Pick<User, "artifacts"> | null | undefined, преф: string): T | null {
  const a = (u?.artifacts ?? []).find((x) => x.startsWith(преф));
  if (!a) return null;
  try { return JSON.parse(a.slice(преф.length)) as T; } catch { return null; }
}
export function состояниеБоя(u: Pick<User, "artifacts"> | null | undefined): СостояниеБоя {
  const с = прочитать<СостояниеБоя>(u, ПРЕФ_БОЯ);
  if (!с) return { s: 1, k: [], best: 0 };
  return { ...с, s: Math.max(1, с.s ?? 1), k: Array.isArray(с.k) ? с.k : [], best: с.best ?? 0 };
}
/** Базовые карты без изгнанных свитком. */
export function базовыеИгрока(с: СостояниеБоя): string[] {
  const изгнано = { ...(с.rb ?? {}) }, р: string[] = [];
  for (const id of базовые()) { if ((изгнано[id] ?? 0) > 0) изгнано[id]--; else р.push(id); }
  return р;
}
export const колодаИгрока = (с: СостояниеБоя) => [...базовыеИгрока(с), ...с.k];

// ---------- Рогалик: здоровье, прокачка, бусты ----------
const Б = () => ПРОКЛЯТЫЕ.бой;
export const максHP = (с: СостояниеБоя) => Б().игрокHP + (с.mh ?? 0) * Б().зелья.здоровье.hp;
export const текущееHP = (с: СостояниеБоя) => Math.max(1, Math.min(максHP(с), с.hp ?? максHP(с)));
export const энергияИгрока = (с: СостояниеБоя) => Б().энергия + (с.en ?? 0);
/** С чем игрок входит в бой. */
export const входВБой = (с: СостояниеБоя): ВходИгрока => ({
  hp: текущееHP(с), max: максHP(с), энергия: энергияИгрока(с),
  сила: с.ba ? Б().зелья.ярость.сила : 0, броняХода: с.bd ? Б().зелья.закалка.броня : 0,
});
export type Зелье = "лечение" | "ярость" | "закалка" | "здоровье" | "ход";
export const ЗЕЛЬЯ: Зелье[] = ["лечение", "ярость", "закалка", "здоровье", "ход"];
/** Цена зелья по категориям; null — купить нельзя (уже куплено, полное здоровье, предел прокачки). */
export function ценаЗелья(с: СостояниеБоя, з: Зелье): Partial<Очки> | null {
  const З = Б().зелья;
  if (з === "лечение") { const нет = максHP(с) - текущееHP(с); return нет > 0 ? { life: нет * З.лечение.заHP } : null; }
  if (з === "ярость") return с.ba ? null : { rage: З.ярость.цена };
  if (з === "закалка") return с.bd ? null : { shadow: З.закалка.цена };
  if (з === "здоровье") { const n = с.mh ?? 0; return n >= З.здоровье.макс ? null : { life: Math.round(З.здоровье.цена * (1 + З.здоровье.рост * n)) }; }
  const n = с.en ?? 0; if (n >= З.ход.макс) return null;
  const ц = Math.round(З.ход.цена * Math.pow(1 + З.ход.рост, n));
  return { rage: ц, shadow: ц, life: ц };
}
export const хватаетНа = (очки: Очки, ц: Partial<Очки> | null) => !!ц && Object.entries(ц).every(([к, n]) => очки[к as keyof Очки] >= (n ?? 0));
const списать = (ц: Partial<Очки>) => Object.fromEntries(Object.entries(ц).map(([кт, n]) => [ключОчков(кт as "rage"), -(n ?? 0)]));
/** Купить зелье: очки списываются, эффект записывается в состояние. */
export function купитьЗелье(change: Change, с: СостояниеБоя, з: Зелье) {
  const ц = ценаЗелья(с, з);
  if (!ц) return Promise.resolve();
  const н: СостояниеБоя = { ...с };
  if (з === "лечение") н.hp = undefined;
  if (з === "ярость") н.ba = 1;
  if (з === "закалка") н.bd = 1;
  if (з === "здоровье") { н.mh = (с.mh ?? 0) + 1; н.hp = Math.min(максHP(н), текущееHP(с) + Б().зелья.здоровье.hp); }
  if (з === "ход") н.en = (с.en ?? 0) + 1;
  return change({}, сЗаписью(н), списать(ц));
}
/** Бусты — на один бой: после боя (любого исхода) сгорают. */
const безБустов = (с: СостояниеБоя): СостояниеБоя => ({ ...с, ba: undefined, bd: undefined, b: undefined, v: undefined });

// ---------- Предметы с торговца ----------
/** Что выпало за победу на стадии s (случайно; каждая N-я — оба). */
export function выпалоПредметов(s: number): { свиток: number; оберег: number } {
  const П = Б().предметы, оба = s % П.обаКаждая === 0;
  return { свиток: оба || Math.random() < П.свиток ? 1 : 0, оберег: оба || Math.random() < П.оберег ? 1 : 0 };
}
/** Свиток изгнания: убрать карту из колоды (базовую или купленную, без возврата очков). */
export function изгнатьКарту(change: Change, с: СостояниеБоя, что: { база: string } | { купленная: number }) {
  if (!(с.sv ?? 0) || колодаИгрока(с).length <= Б().минКолода) return Promise.resolve();
  const н: СостояниеБоя = { ...с, sv: (с.sv ?? 0) - 1 };
  if ("база" in что) н.rb = { ...(с.rb ?? {}), [что.база]: (с.rb?.[что.база] ?? 0) + 1 };
  else н.k = с.k.filter((_, j) => j !== что.купленная);
  return change({}, сЗаписью(н));
}
/** Цена откупа хэпэшками: по силе игрока (не по балансу), растёт со стадией. */
export const ценаОткупа = (s: number) => Math.round((поСиле(Б().откуп.хэпэшки) * (1 + Б().откуп.ростЗаСтадию * (s - 1))) / 10) * 10;
/** Откуп при поражении: колода остаётся, 1 HP, стадия та же. Платит хэпэшками или оберегом. */
export function откупиться(change: Change, с: СостояниеБоя, чем: "хэпэшки" | "оберег") {
  const н: СостояниеБоя = { ...безБустов(с), hp: 1 };
  if (чем === "оберег") { if (!(с.ob ?? 0)) return Promise.resolve(); н.ob = (с.ob ?? 0) - 1; return change({}, сЗаписью(н)); }
  return change({ hearts: -ценаОткупа(с.s) }, сЗаписью(н));
}

type Change = (d: any, e?: any, m?: Record<string, number>) => Promise<void>;
const сЗаписью = (с: СостояниеБоя) => (u: User) => ({
  artifacts: [...(u.artifacts ?? []).filter((a) => !a.startsWith(ПРЕФ_БОЯ)), ПРЕФ_БОЯ + JSON.stringify(с)],
});
const минусОчки = (id: string, знак = -1) => Object.fromEntries(Object.entries(ценаКарты(id)).map(([кт, n]) => [ключОчков(кт as "rage"), знак * (n ?? 0)]));

/** Купить карту в колоду: очки списываются сразу. */
export function купитьКарту(change: Change, с: СостояниеБоя, id: string) {
  return change({}, сЗаписью({ ...с, k: [...с.k, id], v: 1 }), минусОчки(id));
}
/** Вернуть карту из колоды, которая ещё не была в бою: очки возвращаются. */
export function вернутьКарту(change: Change, с: СостояниеБоя, i: number) {
  const id = с.k[i];
  if (!id || !с.v) return Promise.resolve();
  return change({}, сЗаписью({ ...с, k: с.k.filter((_, j) => j !== i) }), минусОчки(id, 1));
}
/** Бой начался: если игрок уйдёт посреди, при следующем входе это поражение. */
export const боемНачат = (change: Change, с: СостояниеБоя) => change({}, сЗаписью({ ...с, b: 1, v: undefined }));
/** Поражение: купленные карты сгорают, стадия та же. */
export const записатьПоражение = (change: Change, с: СостояниеБоя) => change({}, сЗаписью({ ...безБустов(с), k: [], hp: undefined })); // здоровье снова полное; прокачка и предметы остаются

/** Награда за стадию: фишки по силе игрока, растут со стадией; каждая 5-я — больше и бонус к мини-играм. */
export function наградаСтадии(s: number) {
  const Н = ПРОКЛЯТЫЕ.бой.награда, пятая = s % 5 === 0;
  const фишки = Math.round((поСиле(Н.фишки) * (1 + Н.рост * (s - 1)) * (пятая ? Н.каждаяПятая : 1)) / 100) * 100;
  const к = ПРОКЛЯТЫЕ.бой.жетоны.каждые;
  const жетон: ВидЖетона | null = s % к === 0 ? ((s / к) % 2 === 1 ? "safe" : "force") : null;
  return { фишки, бонус: пятая ? Н.бонусМиниИгр : 0, минут: Н.бонусМинут, жетон };
}
/** Победа: следующая стадия, колода остаётся, фишки — сразу; на каждой 3-й стадии — жетон дуэли (миграция 033). */
export function записатьПобеду(change: Change, с: СостояниеБоя, н: ReturnType<typeof наградаСтадии>, я?: number | null, жетонНеВыдан?: (причина: string) => void,
  hpПосле?: number, выпало?: { свиток: number; оберег: number }) {
  // жетон: сервер может отказать (нет миграции 033, чаще раза в 20 минут) — тогда игроку говорим честно, а не «+ жетон»
  if (н.жетон && я) выдатьЖетон(я, н.жетон).catch((e) => { console.warn("жетон дуэли:", e?.message); жетонНеВыдан?.(String(e?.message ?? e)); });
  return change({ chips: н.фишки }, (u: User) => {
    // рогалик: восстанавливается только доля потерянного здоровья; бусты сгорают; выпавшие предметы — в запас
    const max = максHP(с), было = Math.max(1, hpПосле ?? max);
    const hp = Math.min(max, было + Math.ceil((max - было) * Б().восстановление));
    const a = сЗаписью({ ...безБустов(с), s: с.s + 1, best: Math.max(с.best, с.s), hp: hp >= max ? undefined : hp,
      sv: (с.sv ?? 0) + (выпало?.свиток ?? 0), ob: (с.ob ?? 0) + (выпало?.оберег ?? 0) })(u).artifacts;
    return { artifacts: н.бонус ? [...a.filter((x) => !x.startsWith(ПРЕФ_БОНУСА)), ПРЕФ_БОНУСА + JSON.stringify({ t: Math.round(сейчас()), p: н.бонус })] : a };
  });
}

/** Бонус к фишкам мини-игр за 5-ю стадию (0.25 = +25%), пока не кончилось время. */
export function бонусБоя(u: Pick<User, "artifacts"> | null | undefined): number {
  const б = прочитать<{ t: number; p: number }>(u, ПРЕФ_БОНУСА);
  if (!б) return 0;
  return сейчас() < б.t + ПРОКЛЯТЫЕ.бой.награда.бонусМинут * 60_000 ? б.p : 0;
}
export function осталосьБонусаБоя(u: Pick<User, "artifacts"> | null | undefined): number {
  const б = прочитать<{ t: number; p: number }>(u, ПРЕФ_БОНУСА);
  return б ? Math.max(0, б.t + ПРОКЛЯТЫЕ.бой.награда.бонусМинут * 60_000 - сейчас()) : 0;
}
