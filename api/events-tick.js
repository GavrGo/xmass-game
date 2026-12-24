// Серверная функция Vercel: сообщения бота всем игрокам о старте и конце событий и выходок торговца (в коде — «набеги»).
// Расписание — src/events.json (то же, что у игры). Каждое событие уходит ровно один раз:
// перед рассылкой ключ события вставляется в таблицу event_notices (миграция 025); если ключ уже есть — пропуск.
// Будят функцию сами игроки (игра при открытии и раз в 2 минуты) и, по желанию, внешний будильник (GET каждые 5 минут).
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const расписание = require("../src/events.json");

export const config = { maxDuration: 60 };

const токен = () => (process.env.BOT_TOKEN || process.env.VITE_BOT_TOKEN || "").trim().replace(/^["']|["']$/g, "");
const адресБазы = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const ключБазы = () => process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const заголовки = () => ({ apikey: ключБазы(), Authorization: `Bearer ${ключБазы()}`, "Content-Type": "application/json" });

// Событие старше этого окна уже не рассылаем (чтобы после долгой тишины не прилетели старые новости).
const ОКНО_МС = 6 * 3600_000;
// Сообщения о каждой выходке торговца (каждые 3 часа) выключены — слишком часто, игроки заблокируют бота.
// Про выходки игрок узнаёт в самой игре (плашка события). Вернуть — true.
const СЛАТЬ_НАБЕГИ = false;

const НАБЕГИ = {
  "exchange-closed": "обменник закрыт",
  "wheel-skulls": "на колесе Фортуны больше черепов",
  commission: "грабительская комиссия обмена (богатые платят больше), блэкджеком не снизить",
  "no-records": "рекорды не дают надбавку",
  "mastery-nerf": "мастерство в мини-играх качается медленнее и приносит меньше фишек (богатым — сильнее)",
  markup: "прокачка и чёрный рынок дороже (богатые платят больше)",
};
const ТЕКСТЫ = {
  "golden-slot:start": "✨ Событие началось: ЗОЛОТОЙ СЛОТ!\nСутки автомат платит больше фишек и хэпэшек, а мини-игры дают надбавку к фишкам. Чем скромнее кошелёк, тем щедрее золото. Торговец отвернулся — крутите и играйте!",
  "golden-slot:end": "✨ Золотой слот закончился: торговец вернулся и закончил этот балаган. Загляните, сколько золото принесло вам и всем игрокам.",
  "tax:start": "🏦 Внезапно: НАЛОГ НА РОСКОШЬ!\nВас разбаловали. Торговец позвонил куда надо и вас всех проверят. Налог прогрессивный: сутки часть каждого выигрыша фишек уходит в общую казну. Завтра казна, собранная со всех игроков, высыплется с неба — и у каждого будет шанс забрать её себе.",
  // "tax:end" не шлём: в ту же минуту начинается розыгрыш казны (treasury:start)
  "treasury:start": "💰 Событие началось: РОЗЫГРЫШ КАЗНЫ!\nУ каждого на кону вся собранная казна. Ловите фишки и коробки фишек в «Луте казны» — 3 попытки, чем дольше продержитесь, тем больше заберёте!",
  "treasury:end": "💰 Лут казны собран. Загляните, сколько вы забрали из казны.",
  "angry-merchant:start": "😠 Событие началось: МЕСТЬ ТОРГОВЦА!\n«Вы слишком хорошо играете. Мне это не нравится». Торговец взял в залог вашу лучшую игру. Отработайте залог заданиями или платите процент с выигрышей до конца события.\nИ берегитесь: всё событие торговец вытворяет пакости, каждые 3 часа — новую. Богатые платят больше.",
  "angry-merchant:end": "😮‍💨 Событие «Месть торговца» закончилось. Залог снят, расписки порваны… пока что.",
  "fair:start": "🎄 Событие началось: РОЖДЕСТВЕНСКАЯ ЯРМАРКА!\nТорговец подобрел к тем, кто отстал: больше фишек в мини-играх, скидка на прокачку и чёрный рынок, обмен почти без комиссии. Чем скромнее кошелёк, тем щедрее подарки. До полуночи с воскресенья на понедельник!",
  "fair:end": "🎄 Ярмарка закрылась. Торговец снова считает каждую фишку.",
  "bounty:start": "🎯 Событие началось: ОХОТА ЗА ГОЛОВАМИ!\nТорговец платит за головы лидеров. Обыграйте игрока из топ-3 в дуэли — получите награду.",
  "bounty:end": "🎯 Охота окончена. Финал игры уже совсем скоро!",
};
const текстНабега = (н, конец) => конец
  ? `🛡 Проклятье торговца снято: ${НАБЕГИ[н.вид] ?? "всё вернулось"} — больше нет.`
  : `😈 Новое проклятье торговца!\nСледующие 3 часа: ${НАБЕГИ[н.вид] ?? "торговец лютует"}.`;

function наступившие(сейчас) {
  const список = [];
  for (const и of расписание.ивенты) {
    const п = (ключ, когда, текст) => { const t = Date.parse(когда); if (t <= сейчас && сейчас - t < ОКНО_МС && текст) список.push({ ключ, t, текст }); };
    п(`${и.id}:start`, и.начало, ТЕКСТЫ[`${и.id}:start`]);
    п(`${и.id}:end`, и.конец, ТЕКСТЫ[`${и.id}:end`]);
    for (const н of СЛАТЬ_НАБЕГИ ? и.набеги ?? [] : []) {
      // конец выходки не пишем, если в ту же минуту закончилось событие или началась следующая выходка
      п(`${и.id}:${н.id}:start`, н.начало, текстНабега(н, false));
      const сменилась = (и.набеги ?? []).some((д) => д.начало === н.конец);
      if (н.конец !== и.конец && !сменилась) п(`${и.id}:${н.id}:end`, н.конец, текстНабега(н, true));
    }
  }
  return список.sort((a, b) => a.t - b.t);
}

/** true — ключ застолбили мы (рассылаем), false — уже был. */
async function застолбить(ключ) {
  const r = await fetch(`${адресБазы()}/rest/v1/event_notices`, {
    method: "POST", headers: { ...заголовки(), Prefer: "return=minimal" }, body: JSON.stringify({ key: ключ }),
  });
  if (r.status === 409) return false;
  if (!r.ok) throw new Error(`event_notices: ${r.status} ${await r.text()}`);
  return true;
}

async function всеИгроки() {
  const ids = [];
  for (let с = 0; ; с += 1000) {
    const r = await fetch(`${адресБазы()}/rest/v1/users?select=telegram_id&order=telegram_id`, { headers: { ...заголовки(), Range: `${с}-${с + 999}` } });
    const rows = await r.json();
    if (!Array.isArray(rows) || rows.length === 0) break;
    ids.push(...rows.map((x) => Number(x.telegram_id)).filter(Boolean));
    if (rows.length < 1000) break;
  }
  return ids;
}

async function разослать(бот, ids, текст) {
  const кнопка = process.env.APP_URL ? { reply_markup: { inline_keyboard: [[{ text: "Играть", web_app: { url: process.env.APP_URL } }]] } } : {};
  let sent = 0, failed = 0;
  // Telegram пускает ~30 сообщений в секунду — шлём пачками по 25 с паузой
  for (let i = 0; i < ids.length; i += 25) {
    await Promise.all(ids.slice(i, i + 25).map(async (chat_id) => {
      try {
        const r = await fetch(`https://api.telegram.org/bot${бот}/sendMessage`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id, text: текст, ...кнопка }),
        });
        const j = await r.json();
        if (j.ok) sent++; else failed++;
      } catch { failed++; }
    }));
    if (i + 25 < ids.length) await new Promise((r) => setTimeout(r, 1100));
  }
  return { sent, failed };
}

export default async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET") return res.status(405).json({ ok: false });
  const бот = токен();
  if (!бот || !адресБазы() || !ключБазы()) return res.status(500).json({ ok: false, error: "Не заданы BOT_TOKEN, SUPABASE_URL или SUPABASE_ANON_KEY" });

  const итог = [];
  try {
    for (const с of наступившие(Date.now())) {
      if (!(await застолбить(с.ключ))) continue;
      const ids = await всеИгроки();
      const { sent, failed } = await разослать(бот, ids, с.текст);
      await fetch(`${адресБазы()}/rest/v1/event_notices?key=eq.${encodeURIComponent(с.ключ)}`, {
        method: "PATCH", headers: { ...заголовки(), Prefer: "return=minimal" }, body: JSON.stringify({ sent, failed }),
      }).catch(() => {});
      итог.push({ key: с.ключ, sent, failed });
    }
  } catch (e) {
    console.error("events-tick:", String(e));
    return res.status(500).json({ ok: false, error: String(e), done: итог });
  }
  return res.status(200).json({ ok: true, done: итог });
}
