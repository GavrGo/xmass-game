// Вкладка «Рассылка»: одно сообщение (текст, картинка или гифка с подписью, кнопка «Играть») всем игрокам.
// Порядок: «Отправить себе» — сервер загружает файл в Telegram и возвращает file_id — потом «Отправить всем» по file_id.
// С файлом проверка обязательна; поменяли текст или файл — проверить заново (сам файл второй раз не загружается).
import { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "../types";
import { Т } from "../texts";

const ТР = Т.админка.рассылка;
const ПАЧКА = 25;
const ПАУЗА_МС = 1000;
const ФОТО_СТОРОНА = 1280;
const ФАЙЛ_ЛИМИТ = 4.4 * 1024 * 1024; // предел тела запроса Vercel — 4,5 МБ (то же в api/broadcast.js)
const ПОДПИСЬ_ЛИМИТ = 1024;           // подпись к картинке или гифке — предел Telegram
const ТЕКСТ_ЛИМИТ = 4096;

type Вид = "photo" | "gif" | "mp4";
type Медиа = { type: "photo" | "animation" | "video" | "document"; file_id: string };
type Файл = { ключ: number; вид: Вид; данные: Blob; url: string };
type Ход = { ключ: string; ids: number[]; место: number; отправлено: number; нет: { blocked: number; nostart: number; other: number } };

/** Картинку сжимаем в JPEG; GIF и MP4 отдаём как есть — иначе анимация пропадёт. Тип — по содержимому, не по имени. */
async function подготовить(файл: File): Promise<{ вид: Вид; данные: Blob }> {
  const н = String.fromCharCode(...new Uint8Array(await файл.slice(0, 12).arrayBuffer()));
  if (н.startsWith("GIF8")) return { вид: "gif", данные: файл };
  if (н.slice(4, 8) === "ftyp" && !/heic|heif|mif1|avif/.test(н.slice(8, 12))) return { вид: "mp4", данные: файл };
  const img = await createImageBitmap(файл);
  const k = Math.min(1, ФОТО_СТОРОНА / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * k);
  canvas.height = Math.round(img.height * k);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.88));
  if (!blob) throw new Error();
  return { вид: "photo", данные: blob };
}

async function запрос(поля: object, файл?: Blob) {
  let тело: BodyInit = JSON.stringify(поля);
  if (файл) { // [длина JSON][JSON][файл] — без base64: он раздул бы файл на треть
    const j = new TextEncoder().encode(тело), n = new Uint8Array(4);
    new DataView(n.buffer).setUint32(0, j.length, true);
    тело = new Blob([n, j, файл]);
  }
  let r: Response;
  try {
    r = await fetch("/api/broadcast", { method: "POST", headers: { "Content-Type": файл ? "application/octet-stream" : "application/json" }, body: тело });
  } catch { throw new Error(ТР.нетСети); }
  const о = await r.json().catch(() => null);
  if (!r.ok || !о?.ok) throw new Error(о?.error || `HTTP ${r.status}`);
  return о;
}

export default function РассылкаАдмина({ игроки }: { игроки: User[] }) {
  const [текст, setТекст] = useState("");
  const [файл, setФайл] = useState<Файл | null>(null);
  const [кнопка, setКнопка] = useState(false);
  const [статус, setСтатус] = useState<{ т: string; плохо?: boolean } | null>(null);
  const [занято, setЗанято] = useState<"" | "себе" | "всем">("");
  const [загружен, setЗагружен] = useState<{ ключ: number; медиа: Медиа } | null>(null); // файл уже в Telegram
  const [проверено, setПроверено] = useState("");   // какую версию сообщения админ отправил себе
  const [разослано, setРазослано] = useState("");   // какая версия уже ушла всем
  const [ход, setХод] = useState<Ход | null>(null); // прерванная рассылка — можно продолжить
  const ввод = useRef<HTMLInputElement>(null);
  const счёт = useRef(0);
  useEffect(() => () => { if (файл) URL.revokeObjectURL(файл.url); }, [файл]);

  const получатели = useMemo(() => игроки.filter((u) => !u.banned).map((u) => u.telegram_id), [игроки]);
  const т = текст.trim();
  const лимит = файл ? ПОДПИСЬ_ЛИМИТ : ТЕКСТ_ЛИМИТ;
  const лишних = Math.max(0, т.length - лимит);
  const версия = JSON.stringify([т, файл?.ключ ?? 0, кнопка]);
  const готово = (!!т || !!файл) && !лишних && !занято;
  const можноВсем = готово && получатели.length > 0 && (!файл || (проверено === версия && загружен?.ключ === файл.ключ));
  const продолжаем = ход?.ключ === версия ? ход : null;

  const выбрать = async (ф?: File) => {
    if (ввод.current) ввод.current.value = ""; // чтобы можно было выбрать тот же файл ещё раз
    if (!ф) return;
    setСтатус(null);
    try {
      const { вид, данные } = await подготовить(ф);
      if (данные.size > ФАЙЛ_ЛИМИТ) { setСтатус({ т: ТР.тяжёлый(ТР.размер(данные.size)), плохо: true }); return; }
      setФайл({ ключ: ++счёт.current, вид, данные, url: URL.createObjectURL(данные) });
    } catch { setСтатус({ т: ТР.неТотФайл, плохо: true }); }
  };

  const initData = () => {
    const д = window.Telegram?.WebApp?.initData;
    if (!д) setСтатус({ т: ТР.внеТелеграма, плохо: true });
    return д;
  };

  const себе = async () => {
    const д = initData();
    if (!д || !готово) return;
    setЗанято("себе"); setСтатус(null);
    try {
      const есть = файл && загружен?.ключ === файл.ключ ? загружен.медиа : null;
      const о = await запрос({ initData: д, mode: "test", text: т, button: кнопка, media: есть }, файл && !есть ? файл.данные : undefined);
      const медиа: Медиа | null = о.media;
      if (файл && медиа) setЗагружен({ ключ: файл.ключ, медиа });
      setПроверено(версия);
      setСтатус({ т: ТР.пришло[медиа?.type ?? "текст"], плохо: медиа?.type === "document" || медиа?.type === "video" });
    } catch (e: any) { setСтатус({ т: ТР.ошибка(e.message), плохо: true }); }
    setЗанято("");
  };

  const всем = async () => {
    const д = initData();
    if (!д || !можноВсем) return;
    const х: Ход = продолжаем ?? { ключ: версия, ids: получатели, место: 0, отправлено: 0, нет: { blocked: 0, nostart: 0, other: 0 } };
    const осталось = х.ids.length - х.место;
    if (!confirm(разослано === версия ? ТР.ужеОтправлено(осталось) : ТР.подтвердить(осталось))) return;
    setЗанято("всем");
    const медиа = файл ? загружен!.медиа : null;
    while (х.место < х.ids.length) {
      setСтатус({ т: ТР.ход(Math.min(х.место + ПАЧКА, х.ids.length), х.ids.length) });
      try {
        const о = await запрос({ initData: д, text: т, button: кнопка, media: медиа, ids: х.ids.slice(х.место, х.место + ПАЧКА) });
        х.отправлено += о.sent;
        for (const к of ["blocked", "nostart", "other"] as const) х.нет[к] += о.reasons?.[к] ?? 0;
        х.место += ПАЧКА;
      } catch (e: any) {
        setХод({ ...х }); setЗанято("");
        setСтатус({ т: `${ТР.ошибка(e.message)}. ${ТР.прервано(х.отправлено)}`, плохо: true });
        return;
      }
      if (х.место < х.ids.length) await new Promise((r) => setTimeout(r, ПАУЗА_МС));
    }
    const нет = ТР.неДошло(х.нет.blocked, х.нет.nostart, х.нет.other);
    setХод(null); setРазослано(версия); setЗанято("");
    setСтатус({ т: ТР.готово(х.отправлено) + (нет ? ` · ${нет}` : "") });
  };

  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="font-bold">{ТР.заголовок}</div>

      <div>
        <textarea value={текст} onChange={(e) => setТекст(e.target.value)} rows={6} disabled={!!занято} placeholder={ТР.текст}
          className={`w-full rounded-xl bg-surface2 px-3 py-2 text-white outline-none ${лишних ? "ring-2 ring-red-400/70" : ""}`} />
        <div className={`text-right text-xs tabular-nums ${лишних ? "font-bold text-red-300" : "text-white/40"}`}>{ТР.счётчик(т.length, лимит)}</div>
        {лишних > 0 && <p className="text-xs text-red-300">{файл ? ТР.длинно(лишних) : ТР.длинноТекст(лишних)}</p>}
      </div>

      <input ref={ввод} type="file" accept="image/*,video/mp4" onChange={(e) => выбрать(e.target.files?.[0])} className="hidden" />
      {файл ? (
        <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">
            {ТР.виды[файл.вид]} <span className="whitespace-nowrap text-white/45">· {ТР.размер(файл.данные.size)}</span>
          </span>
          <button type="button" disabled={!!занято} onClick={() => ввод.current?.click()} className="text-white/70 underline">{ТР.заменить}</button>
          <button type="button" disabled={!!занято} onClick={() => { setФайл(null); setСтатус(null); }} className="text-white/70 underline">{ТР.убрать}</button>
        </div>
      ) : (
        <button type="button" disabled={!!занято} onClick={() => ввод.current?.click()} className="rounded-xl border border-dashed border-white/25 py-3 text-sm font-semibold text-white/75 active:bg-white/5">📎 {ТР.прикрепить}</button>
      )}

      <label className="flex items-center gap-2 text-sm text-white/80">
        <input type="checkbox" checked={кнопка} disabled={!!занято} onChange={(e) => setКнопка(e.target.checked)} className="h-4 w-4" />
        {ТР.кнопка}
      </label>

      {/* сообщение так, как его покажет Telegram: файл сверху, текст под ним, в одном пузыре */}
      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{ТР.превью}</div>
        <div className="rounded-2xl bg-[#0e1621] p-3">
          {!т && !файл ? <p className="py-4 text-center text-xs text-white/35">{ТР.пусто}</p> : (
            <div className={файл ? "w-[260px] max-w-full" : "w-fit max-w-full"}>
              <div className="overflow-hidden rounded-2xl rounded-bl-md bg-[#182533]">
                {файл && (файл.вид === "mp4"
                  ? <video src={файл.url} autoPlay loop muted playsInline className="block max-h-[320px] w-full object-cover" />
                  : <img src={файл.url} alt="" className="block max-h-[320px] w-full object-cover" />)}
                {т && <p className="max-h-[240px] overflow-y-auto whitespace-pre-wrap break-words px-3 py-2 text-[14px] leading-snug text-white">{т}</p>}
              </div>
              {кнопка && <div className="mt-1 min-w-[140px] rounded-lg bg-[#22364a] py-2 text-center text-sm font-semibold text-white">{ТР.играть}</div>}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button onClick={себе} disabled={!готово} className="btn btn-secondary !px-2 !py-2.5 text-sm disabled:opacity-40">
          {занято === "себе" ? ТР.себеИдёт : проверено === версия ? ТР.себеЕщё : ТР.себе}
        </button>
        <button onClick={всем} disabled={!можноВсем} className="btn btn-primary !px-2 !py-2.5 text-sm disabled:opacity-40">
          {занято === "всем" ? ТР.отправка : продолжаем ? ТР.продолжить(продолжаем.ids.length - продолжаем.место) : ТР.всем(получатели.length)}
        </button>
      </div>
      {готово && файл && !можноВсем && <p className="text-xs text-white/55">{ТР.сначалаСебе}</p>}
      {статус && <p className={`text-sm ${статус.плохо ? "text-orange-300" : "text-brand-yellow"}`}>{статус.т}</p>}
      <p className="text-xs text-white/40">{ТР.сноска}</p>
    </div>
  );
}
