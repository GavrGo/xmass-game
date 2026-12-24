// Серверная функция Vercel: рассылка от бота. Доступна только админам (проверка подписи Telegram initData).
// Картинка или гифка и текст — всегда ОДНО сообщение (текст — подпись, до 1024 символов: предел Telegram).
//   1) проверка: сообщение уходит самому админу; файл загружается в Telegram один раз, в ответ — его file_id.
//      Тело с файлом — application/octet-stream: [4 байта длины JSON][JSON][байты файла] (base64 не влез бы в предел Vercel 4,5 МБ);
//      без файла (или файл уже загружен) — обычный JSON с mode: "test".
//   2) рассылка: JSON со списком ids (до 25) и media {type, file_id} — файл заново не загружается.
import crypto from "node:crypto";

export const config = { maxDuration: 60 };

const токен = () => (process.env.BOT_TOKEN || process.env.VITE_BOT_TOKEN || "").trim().replace(/^["']|["']$/g, "");
const адресБазы = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const ключБазы = () => process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;

function проверитьInitData(initData, бот) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const строка = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const секрет = crypto.createHmac("sha256", "WebAppData").update(бот).digest();
  const подпись = crypto.createHmac("sha256", секрет).update(строка).digest("hex");
  const совпало = подпись.length === hash.length && crypto.timingSafeEqual(Buffer.from(подпись), Buffer.from(hash));
  if (!совпало) return null;
  if (Date.now() / 1000 - Number(params.get("auth_date")) > 86400) return null;
  return JSON.parse(params.get("user") || "null");
}

async function этоАдмин(telegramId) {
  const r = await fetch(`${адресБазы()}/rest/v1/admins?telegram_id=eq.${Number(telegramId)}&select=telegram_id`, {
    headers: { apikey: ключБазы(), Authorization: `Bearer ${ключБазы()}` },
  });
  const rows = await r.json();
  return Array.isArray(rows) && rows.length > 0;
}

const ФАЙЛ_ЛИМИТ = 4.4 * 1024 * 1024;
const ТЕКСТ_ЛИМИТ = 4096;
const ПОДПИСЬ_ЛИМИТ = 1024;
// чем отправлять: animation — гифка или MP4 без звука (сама играет по кругу), photo — картинка
const ВИДЫ = {
  photo: { метод: "sendPhoto", поле: "photo", файл: { "image/jpeg": "photo.jpg" } },
  animation: { метод: "sendAnimation", поле: "animation", файл: { "image/gif": "animation.gif", "video/mp4": "animation.mp4" } },
  video: { метод: "sendVideo", поле: "video", файл: {} }, // MP4 со звуком: так его определил сам Telegram при проверке
  document: { метод: "sendDocument", поле: "document", файл: {} },
};
const пауза = (мс) => new Promise((r) => setTimeout(r, мс));

/** Настоящий тип файла — по первым байтам, а не по имени. */
function типФайла(б) {
  if (б.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (б.subarray(4, 8).toString("latin1") === "ftyp") return "video/mp4";
  if (б[0] === 0xff && б[1] === 0xd8) return "image/jpeg";
  return null;
}

async function прочитатьТело(req) {
  if (!String(req.headers["content-type"] || "").startsWith("application/octet-stream")) return { д: req.body || {}, файл: null };
  let б = req.body;
  if (!Buffer.isBuffer(б)) { const ч = []; for await (const x of req) ч.push(x); б = Buffer.concat(ч); }
  const n = б.length > 4 ? б.readUInt32LE(0) : 0;
  if (!n || 4 + n > б.length) throw new Error("Файл не дошёл целиком");
  return { д: JSON.parse(б.subarray(4, 4 + n).toString("utf8")), файл: б.subarray(4 + n) };
}

/** Запрос к Telegram; «слишком часто» (429) — подождать, сколько просят, и повторить. */
async function вызов(бот, метод, тело) {
  for (let попытка = 0; ; попытка++) {
    const r = await fetch(`https://api.telegram.org/bot${бот}/${метод}`, тело instanceof FormData
      ? { method: "POST", body: тело }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(тело) });
    const j = await r.json();
    const ждать = j.parameters?.retry_after;
    if (j.ok || !ждать || ждать > 15 || попытка >= 2) return j;
    await пауза(ждать * 1000 + 200);
  }
}

/** Одно сообщение: текст или медиа с подписью. медиа — {type, file_id} (уже в Telegram) или {type, файл, mime} (первая загрузка). */
function отправитьСообщение(бот, chatId, текст, медиа, кнопка) {
  if (!медиа) return вызов(бот, "sendMessage", { chat_id: chatId, text: текст, ...(кнопка ? { reply_markup: кнопка } : {}) });
  const В = ВИДЫ[медиа.type];
  if (медиа.file_id) return вызов(бот, В.метод, { chat_id: chatId, [В.поле]: медиа.file_id, ...(текст ? { caption: текст } : {}), ...(кнопка ? { reply_markup: кнопка } : {}) });
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append(В.поле, new Blob([медиа.файл], { type: медиа.mime }), В.файл[медиа.mime]);
  if (текст) form.append("caption", текст);
  if (кнопка) form.append("reply_markup", JSON.stringify(кнопка));
  return вызов(бот, В.метод, form);
}

/** Чем Telegram посчитал отправленный файл — так его и рассылать. */
function медиаИзОтвета(m) {
  if (m?.animation) return { type: "animation", file_id: m.animation.file_id };
  if (m?.video) return { type: "video", file_id: m.video.file_id };
  if (m?.photo?.length) return { type: "photo", file_id: m.photo[m.photo.length - 1].file_id };
  if (m?.document) return { type: "document", file_id: m.document.file_id };
  return null;
}

const причина = (j) => {
  const т = String(j?.description || "");
  return /blocked|deactivated/i.test(т) ? "blocked" : /chat not found|can't initiate/i.test(т) ? "nostart" : "other";
};

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ ok: false });
  const бот = токен();
  if (!бот || !адресБазы() || !ключБазы()) {
    return res.status(500).json({ ok: false, error: "Не заданы BOT_TOKEN, SUPABASE_URL или SUPABASE_ANON_KEY" });
  }
  const нет = (error, код = 400) => res.status(код).json({ ok: false, error });

  let д, файл;
  try { ({ д, файл } = await прочитатьТело(req)); } catch (e) { return нет(e.message); }
  const юзер = проверитьInitData(String(д.initData || ""), бот);
  if (!юзер || !(await этоАдмин(юзер.id))) return нет("Нет доступа — откройте админку заново из бота", 403);

  const текст = String(д.text || "").trim();
  let медиа = null;
  if (файл) {
    const mime = типФайла(файл);
    if (!mime) return нет("Подходят картинка, GIF или MP4");
    if (файл.length > ФАЙЛ_ЛИМИТ) return нет("Файл тяжелее 4,4 МБ");
    медиа = { type: mime === "image/jpeg" ? "photo" : "animation", файл, mime };
  } else if (д.media) {
    if (!Object.hasOwn(ВИДЫ, д.media.type) || typeof д.media.file_id !== "string") return нет("Файл не распознан — отправьте проверку ещё раз");
    медиа = { type: д.media.type, file_id: д.media.file_id };
  }
  if (!текст && !медиа) return нет("Пустое сообщение");
  // на два сообщения не делим никогда: лучше отказать, чем отправить картинку отдельно от текста
  if (медиа && текст.length > ПОДПИСЬ_ЛИМИТ) return нет(`С картинкой или гифкой — не больше ${ПОДПИСЬ_ЛИМИТ} символов, сейчас ${текст.length}`);
  if (текст.length > ТЕКСТ_ЛИМИТ) return нет(`Не больше ${ТЕКСТ_ЛИМИТ} символов, сейчас ${текст.length}`);
  const адрес = process.env.APP_URL || `https://${req.headers.host}`;
  const кнопка = д.button ? { inline_keyboard: [[{ text: "Играть", web_app: { url: адрес } }]] } : null;

  if (файл || д.mode === "test") {
    const j = await отправитьСообщение(бот, юзер.id, текст, медиа, кнопка).catch((e) => ({ ok: false, description: e.message }));
    if (!j.ok) return нет(причина(j) === "other" ? `Telegram: ${j.description}` : "Бот не может вам написать — откройте его и нажмите /start", 502);
    return res.status(200).json({ ok: true, media: медиа ? медиаИзОтвета(j.result) : null });
  }

  const список = (Array.isArray(д.ids) ? д.ids : []).slice(0, 25).map(Number).filter(Boolean);
  if (!список.length) return нет("Пустой список получателей");
  let sent = 0;
  const reasons = { blocked: 0, nostart: 0, other: 0 };
  await Promise.all(список.map(async (chatId) => {
    const j = await отправитьСообщение(бот, chatId, текст, медиа, кнопка).catch(() => null);
    if (j?.ok) sent++; else reasons[причина(j)]++;
  }));
  return res.status(200).json({ ok: true, sent, failed: список.length - sent, reasons });
}
