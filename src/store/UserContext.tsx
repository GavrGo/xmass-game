// Хранит текущего игрока и раздаёт его всем экранам.
import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { getTelegramId } from "../lib/telegram";
import { getUser, createUser, updateUser, isAdmin as проверитьАдмина } from "../api/users";
import { supabase } from "../lib/supabase";
import { отправитьУведомленияОРекордах } from "../api/records";
import type { User } from "../types";
import { Т } from "../texts";
import { запомнитьИгрока } from "../lib/activity";

// Изменение баланса: положительное число — прибавить, отрицательное — списать.
export interface Изменение { chips?: number; tickets?: number; hearts?: number }

interface Ctx {
  telegramId: number | null;
  user: User | null;
  loading: boolean;
  error: string | null;
  /** null — ещё проверяем, true — игрок есть в таблице admins, false — не админ */
  isAdmin: boolean | null;
  register: (nickname: string, emoji: string) => Promise<void>;
  patch: (p: Partial<User>) => Promise<void>;
  /** Изменить баланс (и, при желании, другие поля, например уровень прокачки).
   *  Экран обновляется мгновенно, потом данные сохраняются в Supabase.
   *  Если не хватает средств — бросает ошибку и ничего не меняет. */
  change: (delta: Изменение, extra?: Partial<User> | ((u: User) => Partial<User>)) => Promise<void>;
}

const UserCtx = createContext<Ctx>(null as unknown as Ctx);
export const useUser = () => useContext(UserCtx);

export function UserProvider({ children }: { children: ReactNode }) {
  const telegramId = getTelegramId();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  // Всегда актуальная копия игрока (чтобы быстрые подряд изменения считались верно)
  const userRef = useRef<User | null>(null);
  const записать = (u: User | null) => {
    userRef.current = u; setUser(u);
    // имя и эмодзи нужны ленте событий — запоминаем при каждом обновлении игрока
    if (u) запомнитьИгрока(u.nickname, u.emoji);
  };

  // Загружаем игрока при старте
  useEffect(() => {
    if (!telegramId) { setLoading(false); return; }
    getUser(telegramId)
      .then(записать)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [telegramId]);

  // Проверяем, есть ли telegram_id игрока в таблице admins
  useEffect(() => {
    if (!telegramId) { setIsAdmin(false); return; }
    проверитьАдмина(telegramId).then(setIsAdmin).catch(() => setIsAdmin(false));
  }, [telegramId]);

  // Realtime: любые изменения в базе (в т.ч. от админа) сразу видны на всех экранах
  useEffect(() => {
    if (!telegramId) return;
    const ch = supabase
      .channel("user-" + telegramId)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "users", filter: `telegram_id=eq.${telegramId}` },
        (payload) => {
          if (payload.eventType === "DELETE") { записать(null); return; }
          const svezhij = payload.new as User;
          const sejchas = userRef.current;
          // Приходит эхо и наших собственных записей. Если оно старше того, что уже на экране,
          // его нельзя применять — иначе счётчики откатывались бы к прошлым значениям.
          if (sejchas && svezhij.updated_at && sejchas.updated_at && svezhij.updated_at < sejchas.updated_at) return;
          записать(svezhij);
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [telegramId]);

  const register = async (nickname: string, emoji: string) => {
    if (!telegramId) return;
    записать(await createUser(telegramId, nickname, emoji));
  };

  const patch = async (p: Partial<User>) => {
    if (!telegramId) return;
    записать(await updateUser(telegramId, p));
  };

  // Очередь сохранений: любые изменения баланса идут строго по одному.
  // Без этого при быстром автоспине два сохранения могли уйти одновременно, и второе
  // записывало числа, посчитанные от устаревшего баланса, — счётчики «жили своей жизнью».
  const очередь = useRef<Promise<unknown>>(Promise.resolve());
  const вОчередь = <T,>(дело: () => Promise<T>): Promise<T> => {
    const следующий = очередь.current.then(дело, дело);
    очередь.current = следующий.catch(() => undefined);
    return следующий;
  };

  const change = async (delta: Изменение, extra: Partial<User> | ((u: User) => Partial<User>) = {}) =>
    // Все сохранения идут по очереди: следующее считается от баланса, который уже учёл предыдущее.
    // Иначе при быстром автоспине два сохранения могли уйти одновременно и «вернуть» старые числа.
    вОчередь(async () => {
      const tekuschij = userRef.current;
      if (!tekuschij) throw new Error(Т.ошибки.игрокНеЗагружен);

      // extra можно передать функцией — тогда поле считается от САМОГО СВЕЖЕГО игрока.
      // Это защищает счётчики (опыт слота, гарантия сердечек) от потери при автоспине.
      const tochechno = typeof extra === "function" ? extra(tekuschij) : extra;

      const novyj: User = {
        ...tekuschij,
        ...tochechno,
        chips: tekuschij.chips + (delta.chips ?? 0),
        tickets: tekuschij.tickets + (delta.tickets ?? 0),
        hearts: tekuschij.hearts + (delta.hearts ?? 0),
      };
      if (novyj.chips < 0 || novyj.tickets < 0 || novyj.hearts < 0) {
        throw new Error(Т.ошибки.нехватаетСредств);
      }

      записать(novyj); // 1) сразу показываем на экране
      try {
        // 2) сохраняем в Supabase
        await updateUser(tekuschij.telegram_id, {
          chips: novyj.chips, tickets: novyj.tickets, hearts: novyj.hearts, ...tochechno,
        });
        if (Object.keys(tochechno).some((k) => k.startsWith("best_"))) {
          отправитьУведомленияОРекордах(tekuschij.telegram_id).catch((e) => console.warn("record notify:", e));
        }
      } catch (e) {
        записать(tekuschij); // не сохранилось — откатываем
        throw e;
      }
    });

  if (user?.banned) {
    return <div className="flex h-screen items-center justify-center p-6 text-center text-lg font-bold">Аккаунт заблокирован. Если это ошибка, напишите администратору.</div>;
  }

  return (
    <UserCtx.Provider value={{ telegramId, user, loading, error, isAdmin, register, patch, change }}>
      {children}
    </UserCtx.Provider>
  );
}
