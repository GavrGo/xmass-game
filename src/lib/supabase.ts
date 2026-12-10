import { createClient } from "@supabase/supabase-js";
import { Т } from "../texts";
import { токенСессии } from "./session";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

// Если .env не заполнен — показываем понятное сообщение вместо белого экрана
if (!url || !key) {
  document.body.innerHTML =
    '<div style="padding:24px;color:#fff;font-family:sans-serif">' + Т.приложение.нетКлючейSupabase + "</div>";
  throw new Error(Т.приложение.нетКлючейОшибка);
}

// Каждый запрос к базе — с токеном сессии Telegram (антифрод, см. src/lib/session.ts).
// Сам запрос открытия сессии идёт мимо этого клиента.
const сТокеном: typeof fetch = async (input, init) => {
  const токен = await токенСессии();
  if (!токен) return fetch(input, init);
  const headers = new Headers(init?.headers);
  headers.set("x-session", токен);
  return fetch(input, { ...init, headers });
};

export const supabase = createClient(url, key, { global: { fetch: сТокеном } });
