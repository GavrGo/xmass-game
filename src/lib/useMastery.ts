import { useEffect, useRef, useState } from "react";
import { useUser } from "../store/UserContext";
import { МАСТЕРСТВО } from "../config";
import { инфоМастерства, ключПрестижа, бонусПрестижа, type Требование, type Престиж } from "../game/mastery";
import { getGlobalRecord, type КолонкаРекорда } from "../api/users";
import { useНабег, делительМастерства, доляБонусаМастерства } from "./merchant";
import { useИвенты, бонусЗолотаМиниИгр, добавитьВыгоду } from "./events";

export interface Мастерство { уровень: number; прогресс: number; процент: number; престижПроц: number; рекордПроц: number; золотоПроц: number; заблокирован: boolean; следующее: Требование; престиж: Престиж | null; игра: string }

export interface Срез {
  от: number;
  до: number;
  перевести: (xp: number) => { уровень: number; прогресс: number; процент: number; заблокирован: boolean; следующее: Требование; престиж: Престиж | null };
}

const КОЛОНКА_РЕКОРДА: Record<string, КолонкаРекорда> = {
  babka: "best_babka_crash",
  drift: "best_drift_boss",
  match3: "best_match3",
  jira: "best_jira_level",
  ksuha: "best_ksuha_run",
  puzzle: "puzzles_solved",
};

export function useRecordHolders(): Set<string> {
  const { telegramId } = useUser();
  const [держатели, setДержатели] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!telegramId) return;
    let живой = true;
    Promise.all(
      Object.entries(КОЛОНКА_РЕКОРДА).map(async ([игра, колонка]) => {
        const рекорд = await getGlobalRecord(колонка);
        return рекорд?.telegram_id === telegramId ? игра : null;
      }),
    )
      .then((список) => { if (живой) setДержатели(new Set(список.filter((x): x is string => !!x))); })
      .catch(() => {});
    return () => { живой = false; };
  }, [telegramId]);
  return держатели;
}

export function сБонусом<T extends object>(награда: T, бонус: number): T {
  const копия = { ...награда } as Record<string, unknown>;
  for (const ключ of ["итог", "итого", "сумма"]) {
    if (typeof копия[ключ] === "number") копия[ключ] = Math.round((копия[ключ] as number) * бонус);
  }
  return копия as T;
}

export function useMastery(игра: string) {
  const { user, change } = useUser();
  const userRef = useRef(user);
  userRef.current = user;
  const очки = useRef(0);
  const очкиП = useRef(0); // опыт престижа (результат в игре), ещё не отправленный
  const забег = useRef({ старт: 0, накоплено: 0, престиж: false, стартП: 0, накопленоП: 0 });
  const держатели = useRecordHolders();

  const инфо = инфоМастерства(игра, user?.mastery);
  // «Месть торговца», выходка «Рекорды не платят»: надбавки за рекорд нет
  const набег = useНабег();
  const рекордЕсть = держатели.has(игра) && набег !== "no-records";
  // выходка «Мастерство» режет и доход: от бонуса мастерства остаётся доля (по силе игрока)
  const бонусМастерства = 1 + (инфо.бонус - 1) * доляБонусаМастерства();
  const престижПроц = инфо.престиж ? Math.round(бонусПрестижа(инфо.престиж.уровень) * доляБонусаМастерства() * 100) : 0;
  useИвенты(30000); // Золотой слот: надбавка появляется и пропадает без перезахода
  const золото = бонусЗолотаМиниИгр();
  const бонус = бонусМастерства + (рекордЕсть ? МАСТЕРСТВО.рекордБонус : 0) + золото;
  const бонусRef = useRef({ бонус, золото });
  бонусRef.current = { бонус, золото };
  const мастерство: Мастерство = {
    уровень: инфо.уровень,
    прогресс: инфо.прогресс,
    // престиж — отдельной строкой в итогах; выходка режет его той же долей, что и мастерство
    процент: Math.round((бонусМастерства - 1) * 100) - престижПроц,
    престижПроц,
    рекордПроц: рекордЕсть ? Math.round(МАСТЕРСТВО.рекордБонус * 100) : 0,
    золотоПроц: Math.round(золото * 100),
    заблокирован: инфо.заблокирован,
    следующее: инфо.следующее,
    престиж: инфо.престиж,
    игра,
  };

  const сохранить = async () => {
    const накоплено = очки.current;
    const п = очкиП.current;
    const текущий = userRef.current;
    if ((накоплено === 0 && п === 0) || !текущий) return;
    очки.current = 0;
    очкиП.current = 0;

    // База сама прибавит опыт к своему значению — игра на двух устройствах не затирает опыт
    const m: Record<string, number> = {};
    if (накоплено) m[игра] = накоплено;
    if (п) m[ключПрестижа(игра)] = п;
    await change({}, {}, m);
  };

  useEffect(() => {
    const сброс = setInterval(сохранить, 30_000);
    return () => {
      clearInterval(сброс);
      сохранить();
    };
  }, [игра]);

  return {
    бонус,
    мастерство,
    начатьЗабег: () => {
      const м = userRef.current?.mastery;
      забег.current = {
        старт: (м?.[игра]?.xp ?? 0) + очки.current, накоплено: 0,
        престиж: !!инфоМастерства(игра, м).престиж,
        стартП: (м?.[ключПрестижа(игра)]?.xp ?? 0) + очкиП.current, накопленоП: 0,
      };
    },
    /** Результат в игре (препятствия, этапы, дороги…) — опыт престижа. Идёт только после 150-го уровня. */
    результат: (n: number) => {
      if (!(n > 0) || !инфоМастерства(игра, userRef.current?.mastery).престиж) return;
      const x = Math.round((n / делительМастерства()) * 100) / 100; // выходка «Мастерство медленнее» режет и престиж
      очкиП.current += x;
      забег.current.накопленоП += x;
    },
    начислить: (фишки: number) => {
      // выходка «Мастерство втрое медленнее» делит опыт
      const n = Math.floor(фишки / МАСТЕРСТВО.фишекНаОчко / делительМастерства());
      // Золотой слот: в итоги события — часть фишек, пришедшая от надбавки
      const { бонус: б, золото: з } = бонусRef.current;
      if (з > 0 && фишки > 0) добавитьВыгоду("golden-slot", { chips: Math.round((фишки * з) / б) });
      очки.current += n;
      забег.current.накоплено += n;
    },
    шкала: (): Срез => {
      const { старт, накоплено, престиж, стартП, накопленоП } = забег.current;
      if (престиж) {
        // после 150-го: шкала престижа, «опыт» — результат в игре
        return {
          от: стартП,
          до: стартП + накопленоП,
          перевести: (p: number) => {
            const i = инфоМастерства(игра, userRef.current?.mastery, p);
            return { уровень: i.уровень, прогресс: i.престиж?.прогресс ?? 1, процент: Math.round((i.бонус - 1) * 100), заблокирован: false, следующее: i.следующее, престиж: i.престиж };
          },
        };
      }
      return {
        от: старт,
        до: старт + накоплено,
        перевести: (xp: number) => {
          const i = инфоМастерства(игра, { ...(userRef.current?.mastery ?? {}), [игра]: { xp } });
          return { уровень: i.уровень, прогресс: i.прогресс, процент: Math.round((i.бонус - 1) * 100), заблокирован: i.заблокирован, следующее: i.следующее, престиж: i.престиж };
        },
      };
    },
  };
}
