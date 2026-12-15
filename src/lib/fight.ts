// Бой с торговцем — состояние игрока и награды (логика боя — src/game/merchantFight.ts).
// users.artifacts: `mfight:<json>` — {s: стадия, k: купленные карты в колоде, b: 1 — идёт бой (ушёл посреди — поражение),
// v: 1 — колода ещё не была в бою (можно вернуть карту с возвратом очков), best: лучшая пройденная стадия};
// `mfight-bonus:<json>` — {t: когда получен бонус, p: доля} — бонус к фишкам мини-игр за каждую 5-ю стадию.
// Очки проклятий — users.mastery `curse:<категория>` (src/lib/curses.ts): покупка карты вычитает их.
import { ПРОКЛЯТЫЕ } from "../config";
import type { User } from "../types";
import { сейчас } from "./events";
import { поСиле } from "./economy";
import { ключОчков } from "./curses";
import { ценаКарты, базовые } from "../game/merchantFight";
import { выдатьЖетон, type ВидЖетона } from "../api/duels";

export const ПРЕФ_БОЯ = "mfight:";
export const ПРЕФ_БОНУСА = "mfight-bonus:";
export type СостояниеБоя = { s: number; k: string[]; b?: 1; v?: 1; best: number };

function прочитать<T>(u: Pick<User, "artifacts"> | null | undefined, преф: string): T | null {
  const a = (u?.artifacts ?? []).find((x) => x.startsWith(преф));
  if (!a) return null;
  try { return JSON.parse(a.slice(преф.length)) as T; } catch { return null; }
}
export function состояниеБоя(u: Pick<User, "artifacts"> | null | undefined): СостояниеБоя {
  const с = прочитать<СостояниеБоя>(u, ПРЕФ_БОЯ);
  return { s: Math.max(1, с?.s ?? 1), k: Array.isArray(с?.k) ? с!.k : [], b: с?.b, v: с?.v, best: с?.best ?? 0 };
}
export const колодаИгрока = (с: СостояниеБоя) => [...базовые(), ...с.k];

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
export const записатьПоражение = (change: Change, с: СостояниеБоя) => change({}, сЗаписью({ s: с.s, k: [], best: с.best }));

/** Награда за стадию: фишки по силе игрока, растут со стадией; каждая 5-я — больше и бонус к мини-играм. */
export function наградаСтадии(s: number) {
  const Н = ПРОКЛЯТЫЕ.бой.награда, пятая = s % 5 === 0;
  const фишки = Math.round((поСиле(Н.фишки) * (1 + Н.рост * (s - 1)) * (пятая ? Н.каждаяПятая : 1)) / 100) * 100;
  const к = ПРОКЛЯТЫЕ.бой.жетоны.каждые;
  const жетон: ВидЖетона | null = s % к === 0 ? ((s / к) % 2 === 1 ? "safe" : "force") : null;
  return { фишки, бонус: пятая ? Н.бонусМиниИгр : 0, минут: Н.бонусМинут, жетон };
}
/** Победа: следующая стадия, колода остаётся, фишки — сразу; на каждой 3-й стадии — жетон дуэли (миграция 033). */
export function записатьПобеду(change: Change, с: СостояниеБоя, н: ReturnType<typeof наградаСтадии>, я?: number | null, жетонНеВыдан?: (причина: string) => void) {
  // жетон: сервер может отказать (нет миграции 033, чаще раза в 20 минут) — тогда игроку говорим честно, а не «+ жетон»
  if (н.жетон && я) выдатьЖетон(я, н.жетон).catch((e) => { console.warn("жетон дуэли:", e?.message); жетонНеВыдан?.(String(e?.message ?? e)); });
  return change({ chips: н.фишки }, (u: User) => {
    const a = сЗаписью({ s: с.s + 1, k: с.k, best: Math.max(с.best, с.s) })(u).artifacts;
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
