// Сессия игрока по подписи Telegram (антифрод, migrations/026_anti_fraud.sql).
// При запуске отправляем initData в базу; база проверяет подпись токеном бота и выдаёт токен сессии.
// Дальше каждый запрос к базе идёт с заголовком x-session (см. src/lib/supabase.ts).
// Нет миграции, нет Telegram или подпись не сошлась — просто без заголовка: игра работает как раньше,
// пока админ не включил защиту записи.
import { tg } from "./telegram";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
const ХРАНИЛИЩЕ = "xmass_session";
const ЖДАТЬ_МС = 4000; // дольше не держим первые запросы

export type СостояниеСессии = "ждём" | "есть" | "нет";
let состояние: СостояниеСессии = "ждём";
let причина = "";
let токен: string | null = null;

function открыть(): Promise<string | null> {
  const initData: string = tg?.initData ?? "";
  if (!initData || !url || !key) { состояние = "нет"; причина = "no_telegram"; return Promise.resolve(null); }

  // Та же подпись Telegram — та же сессия (перезагрузка страницы внутри Telegram)
  try {
    const сохранено = JSON.parse(sessionStorage.getItem(ХРАНИЛИЩЕ) ?? "null");
    if (сохранено?.initData === initData && сохранено.token) {
      токен = сохранено.token; состояние = "есть";
      return Promise.resolve(токен);
    }
  } catch {}

  return fetch(`${url}/rest/v1/rpc/session_open`, {
    method: "POST",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_init_data: initData }),
  })
    .then((r) => r.json())
    .then((j) => {
      if (j?.ok && j.token) {
        токен = j.token; состояние = "есть";
        try { sessionStorage.setItem(ХРАНИЛИЩЕ, JSON.stringify({ initData, token: j.token })); } catch {}
        return токен;
      }
      состояние = "нет"; причина = j?.reason ?? j?.message ?? "error";
      if (причина !== "no_bot_token") console.warn("session:", причина);
      return null;
    })
    .catch((e) => { состояние = "нет"; причина = String(e?.message ?? e); return null; });
}

const готово = открыть();

/** Токен сессии; первые запросы ждут его не дольше ЖДАТЬ_МС. */
export function токенСессии(): Promise<string | null> {
  if (состояние !== "ждём") return Promise.resolve(токен);
  return Promise.race([готово, new Promise<null>((r) => setTimeout(() => r(null), ЖДАТЬ_МС))]);
}

export const сессия = () => ({ состояние, причина });
