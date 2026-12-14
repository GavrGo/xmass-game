// СТЕНД в игре (не для игроков): честные 3D-кости — проба three.js + cannon-es на телефоне (4 кости по очереди).
// Маршрут /lab/dice3d (кнопка в админке, вкладка «События»), грузится отдельным куском — игре не прибавляет веса.
// Сцена и физика — src/lab/diceLab.ts, тексты — Т.стендКубика.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { создатьСтенд, МАТЕРИАЛЫ, type Стенд } from "../lab/diceLab";
import { хаптик } from "../lib/haptic";
import { useNoSwipes } from "../lib/useNoSwipes";
import { Т } from "../texts";

const ТС = Т.стендКубика;

export default function DiceLab() {
  useNoSwipes();
  const navigate = useNavigate();
  const холст = useRef<HTMLCanvasElement>(null);
  const стенд = useRef<Стенд | null>(null);
  const [итог, setИтог] = useState<number[] | null>(null);
  const [ход, setХод] = useState(0);
  const [бросок, setБросок] = useState("");
  const [fps, setFps] = useState(0);
  const [мат, setМат] = useState("wood");
  const [ошибка, setОшибка] = useState("");

  useEffect(() => {
    try {
      стенд.current = создатьСтенд(холст.current!, {
        onИтог: (n) => { setИтог(n); if (n) хаптик(n.filter((x) => x === 1).length >= 3 ? "heavy" : "medium"); },
        onХод: (n) => setХод(n),
        onБросок: (резко, v) => { setБросок(`${резко ? ТС.резко : ТС.медленно} · ${v.toFixed(1)}`); хаптик(резко ? "medium" : "light"); },
        onУдар: (сила) => хаптик(сила > 10 ? "medium" : "light"),
        onКадры: setFps,
      });
    } catch (e: any) { setОшибка(String(e?.message ?? e)); }
    return () => стенд.current?.уничтожить();
  }, []);

  const выбрать = (к: string) => { setМат(к); стенд.current?.материал(к); };

  return (
    <div className="fixed inset-0 select-none bg-[#120d09] text-[#f6eedd]" style={{ touchAction: "none", overscrollBehavior: "none" }}>
      <canvas ref={холст} className="absolute inset-0 block h-full w-full" style={{ touchAction: "none" }} />
      <div className="pointer-events-none absolute inset-x-0 top-0 px-3 pb-2" style={{ paddingTop: "calc(env(safe-area-inset-top) + 10px)" }}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[14px] font-black tracking-wide">{ТС.заголовок}</div>
            <div className="text-[11px] opacity-55">{ТС.подзаголовок}</div>
          </div>
          <button onClick={() => navigate(-1)} className="pointer-events-auto rounded-full border border-[rgba(230,180,100,.45)] bg-[rgba(40,28,14,.85)] px-3 py-1.5 text-[12px] font-extrabold text-[#ffe3a3]">{ТС.выйти}</button>
        </div>
        <div className="pointer-events-auto mt-2 flex flex-wrap gap-1.5">
          {[...Object.entries(МАТЕРИАЛЫ).map(([к, м]) => [к, м.имя] as const), ["mix", ТС.микс] as const].map(([к, имя]) => (
            <button key={к} onClick={() => выбрать(к)}
              className={`rounded-full border px-3 py-1.5 text-[12px] font-extrabold ${мат === к ? "border-[#ffe0a0] bg-[#f0b43c] text-[#2b1700]" : "border-[rgba(230,180,100,.45)] bg-[rgba(40,28,14,.85)] text-[#ffe3a3]"}`}>{имя}</button>
          ))}
        </div>
      </div>
      {ошибка && <div className="absolute inset-x-4 top-1/3 rounded-xl bg-red-900/80 p-3 text-center text-sm">{ТС.ошибка(ошибка)}</div>}
      {итог && (
        <div className="pointer-events-none absolute inset-x-0 text-center" style={{ bottom: "calc(env(safe-area-inset-bottom) + 64px)", textShadow: "0 2px 12px #000" }}>
          <div className="text-[44px] font-black leading-none">{итог.reduce((а, б) => а + б, 0)}</div>
          <div className="mt-1 text-[15px] font-bold opacity-85">{итог.map((n) => (n === 1 ? "💀" : n)).join(" · ")}</div>
          {итог.filter((n) => n === 1).length >= 3 && <div className="mt-1 text-[14px] font-black text-red-400">{ТС.крах}</div>}
        </div>
      )}
      <div className="pointer-events-none absolute right-3 text-right text-[11px] leading-relaxed opacity-55" style={{ top: "calc(env(safe-area-inset-top) + 92px)" }}>
        <div>{fps} fps</div><div>{бросок}</div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 text-center text-[13px] font-bold" style={{ bottom: "calc(env(safe-area-inset-bottom) + 22px)" }}>
        {итог ? ТС.снова : ТС.ход(Math.min(ход + 1, 4), 4)}
      </div>
    </div>
  );
}
