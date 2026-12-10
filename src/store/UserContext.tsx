// Хранит текущего игрока и раздаёт его всем экранам.
//
// Как устроена синхронизация (телефон, компьютер, дуэли, админка — всё про одного игрока):
//   • «сервер» — последняя версия игрока из базы (ответ на запись, realtime или перезагрузка);
//   • «ожидают» — наши изменения, которые уже показаны на экране, но база их ещё не подтвердила;
//   • на экране всегда «сервер» + «ожидают». Поэтому эхо старой записи не откатывает счётчики,
//     а изменения с другого устройства не теряются.
// Каждое изменение уходит в базу как «прибавить N» (функция user_apply, миграция 020),
// и база сама прибавляет к своему актуальному значению.
import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { getTelegramId } from "../lib/telegram";
import { getUser, createUser, updateUser, applyUser, нетФункцииApply, isAdmin as проверитьАдмина } from "../api/users";
import { supabase } from "../lib/supabase";
import { отправитьУведомленияОРекордах } from "../api/records";
import type { User } from "../types";
import { Т } from "../texts";
import { сброситьЛокальныйСлот } from "../lib/slotStorage";
import { запомнитьИгрока } from "../lib/activity";

/** Числа игрока, которые меняются прибавлением (база прибавляет к своему значению). */
export type ЧисловоеПоле =
  | "chips" | "tickets" | "hearts" | "slot_spins" | "slot_pity" | "free_spins"
  | "free_spin_level" | "salary_level" | "time_level" | "exchange_level" | "trash_level" | "puzzles_solved";

// Изменение: положительное число — прибавить, отрицательное — списать.
export type Изменение = Partial<Record<ЧисловоеПоле, number>>;

interface Операция {
  inc: Изменение;
  set: Partial<User>;
  mastery: Record<string, number>;
}

interface Ctx {
  telegramId: number | null;
  user: User | null;
  loading: boolean;
  error: string | null;
  /** null — ещё проверяем, true — игрок есть в таблице admins, false — не админ */
  isAdmin: boolean | null;
  register: (nickname: string, emoji: string) => Promise<void>;
  patch: (p: Partial<User>) => Promise<void>;
  /** Изменить игрока: delta — прибавить, extra — записать поля, mastery — прибавить опыт мастерства.
   *  Экран обновляется мгновенно, потом изменение сохраняется в Supabase.
   *  Если не хватает средств — бросает ошибку и ничего не меняет. */
  change: (
    delta: Изменение,
    extra?: Partial<User> | ((u: User) => Partial<User>),
    mastery?: Record<string, number>,
  ) => Promise<void>;
}

const UserCtx = createContext<Ctx>(null as unknown as Ctx);
export const useUser = () => useContext(UserCtx);

/** Время из базы → миллисекунды (realtime иногда присылает время без часового пояса). */
const мс = (t?: string) => {
  if (!t) return 0;
  const сПоясом = /[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t + "Z";
  return Date.parse(сПоясом) || 0;
};
const неСтарее = (новый: User, старый: User | null) => !старый || мс(новый.updated_at) >= мс(старый.updated_at);

/** Применить операцию к игроку так же, как это сделает база: сначала set, потом inc и мастерство. */
function применить(u: User, оп: Операция): User {
  const r: any = { ...u, ...оп.set };
  for (const [k, n] of Object.entries(оп.inc)) if (n) r[k] = (Number(r[k]) || 0) + n;
  const игры = Object.entries(оп.mastery).filter(([, n]) => n);
  if (игры.length) {
    r.mastery = { ...(r.mastery ?? {}) };
    for (const [игра, n] of игры) r.mastery[игра] = { ...(r.mastery[игра] ?? {}), xp: (r.mastery[игра]?.xp ?? 0) + n };
  }
  return r as User;
}

const нехватает = (u: User) =>
  u.chips < 0 || u.tickets < 0 || u.hearts < 0 || (typeof u.free_spins === "number" && u.free_spins < 0);

export function UserProvider({ children }: { children: ReactNode }) {
  const telegramId = getTelegramId();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  // То, что сейчас на экране (всегда свежее — для быстрых подряд изменений)
  const userRef = useRef<User | null>(null);
  const сервер = useRef<User | null>(null);
  const ожидают = useRef<Операция[]>([]);
  // Версия из базы, пришедшая, пока наши записи ещё в пути: применим, когда они подтвердятся
  const отложенный = useRef<User | null>(null);
  const безФункции = useRef(false); // миграция 020 не выполнена — пишем по-старому

  const показать = (u: User | null) => {
    userRef.current = u; setUser(u);
    // имя и эмодзи нужны ленте событий — запоминаем при каждом обновлении игрока
    if (u) запомнитьИгрока(u.nickname, u.emoji);
  };
  const пересчитать = () => {
    const s = сервер.current;
    показать(s ? ожидают.current.reduce(применить, s) : null);
  };
  /** Новая версия из базы. Пока наши записи в пути — откладываем, чтобы экран не прыгал. */
  const изБазы = (row: User | null) => {
    if (!row) { сервер.current = null; ожидают.current = []; отложенный.current = null; показать(null); return; }
    if (ожидают.current.length > 0) {
      if (!отложенный.current || неСтарее(row, отложенный.current)) отложенный.current = row;
      return;
    }
    if (неСтарее(row, сервер.current)) { сервер.current = row; пересчитать(); }
  };

  // Загружаем игрока при старте
  useEffect(() => {
    if (!telegramId) { setLoading(false); return; }
    getUser(telegramId)
      .then((u) => { сервер.current = u; пересчитать(); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [telegramId]);

  // Проверяем, есть ли telegram_id игрока в таблице admins
  useEffect(() => {
    if (!telegramId) { setIsAdmin(false); return; }
    проверитьАдмина(telegramId).then(setIsAdmin).catch(() => setIsAdmin(false));
  }, [telegramId]);

  // Realtime: изменения в базе (другое устройство, дуэли, админка) сразу видны на всех экранах
  useEffect(() => {
    if (!telegramId) return;
    const ch = supabase
      .channel("user-" + telegramId)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "users", filter: `telegram_id=eq.${telegramId}` },
        (payload) => {
          if (payload.eventType === "DELETE") { изБазы(null); return; }
          изБазы(payload.new as User);
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [telegramId]);

  // Вернулись в игру (свернули Telegram, переключили вкладку) — перечитываем игрока из базы:
  // пока приложение было в фоне, realtime мог пропустить изменения с другого устройства.
  useEffect(() => {
    if (!telegramId) return;
    const h = () => {
      if (document.visibilityState !== "visible") return;
      getUser(telegramId).then((u) => { if (u || сервер.current) изБазы(u); }).catch(() => {});
    };
    document.addEventListener("visibilitychange", h);
    return () => document.removeEventListener("visibilitychange", h);
  }, [telegramId]);

  const register = async (nickname: string, emoji: string) => {
    if (!telegramId) return;
    const новый = await createUser(telegramId, nickname, emoji);
    сброситьЛокальныйСлот(telegramId); // фриспины/блокировка/опыт старого профиля не переносятся
    сервер.current = новый; ожидают.current = []; отложенный.current = null;
    пересчитать();
  };

  // Очередь сохранений: записи уходят в базу строго по одной.
  const очередь = useRef<Promise<unknown>>(Promise.resolve());
  const вОчередь = <T,>(дело: () => Promise<T>): Promise<T> => {
    const следующий = очередь.current.then(дело, дело);
    очередь.current = следующий.catch(() => undefined);
    return следующий;
  };

  /** Записать операцию в базу. Без миграции 020 — по-старому: готовые числа от последней версии из базы. */
  const вБазу = async (id: number, оп: Операция): Promise<User> => {
    if (!безФункции.current) {
      try {
        return await applyUser(id, оп.inc, оп.set, оп.mastery);
      } catch (e: any) {
        if (!нетФункцииApply(e)) {
          if (/not_enough/.test(String(e?.message))) throw new Error(Т.ошибки.нехватаетСредств);
          if (/not_your_profile/.test(String(e?.message))) throw new Error(Т.ошибки.нетСессии);
          throw e;
        }
        безФункции.current = true;
        console.warn("user_apply нет в базе — выполните migrations/020_user_apply.sql");
      }
    }
    const s = сервер.current!;
    const итог = применить(s, оп);
    const p: any = { ...оп.set };
    // прибавляемые поля пишем, только если такая колонка есть в базе
    for (const k of Object.keys(оп.inc)) if (typeof (s as any)[k] === "number") p[k] = (итог as any)[k];
    if (Object.keys(оп.mastery).length) p.mastery = итог.mastery;
    return updateUser(id, p);
  };

  const change: Ctx["change"] = async (delta, extra = {}, mastery = {}) => {
    const сейчас = userRef.current;
    if (!сейчас || !сервер.current) throw new Error(Т.ошибки.игрокНеЗагружен);
    // extra можно передать функцией — тогда поле считается от того, что сейчас на экране
    const set = typeof extra === "function" ? extra(сейчас) : extra;
    const оп: Операция = { inc: delta, set, mastery };
    if (нехватает(применить(сейчас, оп))) throw new Error(Т.ошибки.нехватаетСредств);

    ожидают.current.push(оп);
    пересчитать(); // 1) сразу показываем на экране
    const id = сейчас.telegram_id;
    return вОчередь(async () => {
      try {
        // 2) сохраняем в Supabase; ответ базы — новая точка отсчёта
        const row = await вБазу(id, оп);
        ожидают.current = ожидают.current.filter((x) => x !== оп);
        if (row) сервер.current = row;
        if (Object.keys(set).some((k) => k.startsWith("best_"))) {
          отправитьУведомленияОРекордах(id).catch((e) => console.warn("record notify:", e));
        }
      } catch (e) {
        ожидают.current = ожидают.current.filter((x) => x !== оп); // не сохранилось — убираем с экрана
        throw e;
      } finally {
        // Всё подтверждено — применяем то, что пришло из базы, пока мы писали (если оно новее)
        if (ожидают.current.length === 0 && отложенный.current) {
          if (неСтарее(отложенный.current, сервер.current)) сервер.current = отложенный.current;
          отложенный.current = null;
        }
        пересчитать();
      }
    });
  };

  const patch = (p: Partial<User>) => change({}, p);

  if (user?.banned) {
    return <div className="flex h-screen items-center justify-center p-6 text-center text-lg font-bold">Аккаунт заблокирован. Если это ошибка, напишите администратору.</div>;
  }

  return (
    <UserCtx.Provider value={{ telegramId, user, loading, error, isAdmin, register, patch, change }}>
      {children}
    </UserCtx.Provider>
  );
}
