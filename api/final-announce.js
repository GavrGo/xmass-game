// Серверная функция Vercel: разовая рассылка итогов ивента всем игрокам.
// Идемпотентна: право на отправку получает только первый успешный вызов (SQL final_announce_claim).
// ВАЖНО: ФИНАЛ_МС должен совпадать с ЛИДЕРБОРД.финал в src/config.ts (МСК = UTC+3).

export const maxDuration = 60;

const ФИНАЛ_МС = Date.UTC(2026, 10, 29, 20, 20) - 3 * 3600_000; // 29.11.2026 20:20 МСК

const токен = () => (process.env.BOT_TOKEN || process.env.VITE_BOT_TOKEN || "").trim().replace(/^["']|["']$/g, "");
const адресБазы = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const ключБазы = () => process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
const заголовкиБазы = () => ({ apikey: ключБазы(), Authorization: `Bearer ${ключБазы()}` });

export function текстИтогов(top) {
  const по = (место) => top.find((x) => x.place === место);
  const п1 = по(1);
  const п2 = по(2);
  const п3 = по(3);
  const строки = ["По итогам ивента побеждает...", ""];
  if (п1) строки.push(`👑👑👑 ${п1.nickname}! 👑👑👑`, "");
  if (п2) строки.push(`🥈 ${п2.nickname}`, "");
  if (п3) строки.push(`🥉 ${п3.nickname}`, "");
  строки.push("Всем большое спасибо, новогодний ивент официально закрыт!", "С наступающим вас Новым Годом! 🎉");
  return строки.join("\n");
}

async function всеTelegramId() {
  const ids = [];
  const шаг = 1000;
  for (let offset = 0; ; offset += шаг) {
    const r = await fetch(
      `${адресБазы()}/rest/v1/users?select=telegram_id&banned=eq.false&telegram_id=not.is.null&order=telegram_id.asc&limit=${шаг}&offset=${offset}`,
      { headers: заголовкиБазы() }
    );
    const rows = await r.json();
    if (!Array.isArray(rows)) throw new Error("users read failed");
    ids.push(...rows.map((x) => Number(x.telegram_id)).filter(Boolean));
    if (rows.length < шаг) break;
  }
  return ids;
}

async function забратьПобедителей(финалISO) {
  const r = await fetch(`${адресБазы()}/rest/v1/rpc/final_announce_claim`, {
    method: "POST",
    headers: { ...заголовкиБазы(), "Content-Type": "application/json" },
    body: JSON.stringify({ p_final: финалISO }),
  });
  if (!r.ok) throw new Error(`claim HTTP ${r.status}`);
  return r.json(); // массив призёров или null — если уже отправляли или ещё рано
}

async function отправить(бот, chatId, текст) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${бот}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: текст }),
    });
    const j = await r.json();
    return j.ok === true;
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const бот = токен();
  if (!бот || !адресБазы() || !ключБазы()) {
    return res.status(500).json({ ok: false, error: "Не заданы BOT_TOKEN, SUPABASE_URL или SUPABASE_ANON_KEY" });
  }
  if (Date.now() < ФИНАЛ_МС) return res.status(200).json({ ok: true, status: "not_yet" });

  try {
    // сначала список получателей, и только потом «захват» рассылки — чтобы сбой чтения не сжёг право на отправку
    const ids = await всеTelegramId();
    const top = await забратьПобедителей(new Date(ФИНАЛ_МС).toISOString());
    if (!Array.isArray(top) || top.length === 0) {
      return res.status(200).json({ ok: true, status: "already" });
    }

    const текст = текстИтогов(top);
    let sent = 0;
    let failed = 0;
    const пачка = 25;
    for (let i = 0; i < ids.length; i += пачка) {
      const результаты = await Promise.all(ids.slice(i, i + пачка).map((id) => отправить(бот, id, текст)));
      for (const ok of результаты) { if (ok) sent++; else failed++; }
      if (i + пачка < ids.length) await new Promise((r) => setTimeout(r, 1000)); // лимит Telegram ~30 msg/s
    }
    return res.status(200).json({ ok: true, status: "sent", sent, failed, total: ids.length });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
}
