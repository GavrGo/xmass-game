// СТЕНД в игре (не для игроков): честные 3D-кости — проба three.js + cannon-es на телефоне (4 кости по очереди).
// Стол — тот же, что в игре костей при включённом 3D (src/lab/diceLab.ts, создатьСтол); выпадение — по весам материала.
// Маршрут /lab/dice3d (кнопка в админке, вкладка «События»), грузится отдельным куском — игре не прибавляет веса.
// Сцена и физика — src/lab/diceLab.ts, тексты — Т.стендКубика.
import { ИконкаЧерепа } from "../components/Skull";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { создатьСтол, МАТЕРИАЛЫ, type Стол, type ТемаСтола } from "../lab/diceLab";
import { бросить, type Материал } from "../game/dice";
import { хаптик } from "../lib/haptic";
import { useNoSwipes } from "../lib/useNoSwipes";
import { Т } from "../texts";

const ТС = Т.стендКубика;

export default function DiceLab() {
  useNoSwipes();
  const navigate = useNavigate();
  const холст = useRef<HTMLCanvasElement>(null);
  const стенд = useRef<Стол | null>(null);
  const [итог, setИтог] = useState<number[] | null>(null);
  const [ход, setХод] = useState(0);
  const [тема, setТема] = useState<ТемаСтола>("удача");
  const знач = useRef<(number | null)[]>([null, null, null, null]);
  const брошено = useRef(0);
  const итогRef = useRef(false);
  const МИКС = ["wood", "gold", "emerald", "obsidian"];
  const матКости = useRef(["wood", "wood", "wood", "wood"]);
  const собрать = () => {
    итогRef.current = false; setИтог(null); брошено.current = 0; setХод(0); знач.current = [null, null, null, null];
    стенд.current?.вЛоток([0, 1, 2, 3]); стенд.current?.броски(true);
  };
  const [бросок, setБросок] = useState("");
  const [fps, setFps] = useState(0);
  const [мат, setМат] = useState("wood");
  const [ошибка, setОшибка] = useState("");

  useEffect(() => {
    try {
      const ст = создатьСтол(холст.current!, { сверху: 165, события: {
        значение: (_i, м) => бросить(м as Материал),
        onБросок: (_i, резко, v) => { брошено.current++; setХод(брошено.current); setБросок(`${резко ? ТС.резко : ТС.медленно} · ${v.toFixed(1)}`); хаптик(резко ? "medium" : "light"); },
        onЛегла: (i, n) => {
          знач.current[i] = n;
          if (брошено.current === 4 && знач.current.every((x) => x !== null) && !итогRef.current) {
            итогRef.current = true; ст.броски(false);
            const v = знач.current as number[]; setИтог([...v]); хаптик(v.filter((x) => x === 1).length >= 3 ? "heavy" : "medium");
          }
        },
        onСдвинулась: (i) => { знач.current[i] = null; },
        onТап: () => { if (итогRef.current) собрать(); },
        onУдар: (сила) => хаптик(сила > 10 ? "medium" : "light"),
        onКадры: setFps,
      } });
      стенд.current = ст;
      [0, 1, 2, 3].forEach((i) => ст.положить(i, "wood"));
      ст.броски(true);
    } catch (e: any) { setОшибка(String(e?.message ?? e)); }
    return () => стенд.current?.уничтожить();
  }, []);

  const выбрать = (к: string) => {
    setМат(к);
    [0, 1, 2, 3].forEach((i) => { матКости.current[i] = к === "mix" ? МИКС[i] : к; стенд.current?.материал(i, матКости.current[i]); });
  };
  const сменитьТему = () => { const т = тема === "удача" ? "торговец" : "удача"; setТема(т); стенд.current?.тема(т); };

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
          <button onClick={сменитьТему} className="rounded-full border border-[rgba(255,90,90,.5)] bg-[rgba(50,14,14,.85)] px-3 py-1.5 text-[12px] font-extrabold text-[#ffb3a3]">{тема === "удача" ? ТС.темаТорговца : ТС.темаОбычная}</button>
        </div>
      </div>
      {ошибка && <div className="absolute inset-x-4 top-1/3 rounded-xl bg-red-900/80 p-3 text-center text-sm">{ТС.ошибка(ошибка)}</div>}
      {итог && (
        <div className="pointer-events-none absolute inset-x-0 text-center" style={{ top: "38%", textShadow: "0 2px 12px #000" }}>
          <div className="text-[44px] font-black leading-none">{итог.reduce((а, б) => а + б, 0)}</div>
          <div className="mt-1 text-[15px] font-bold opacity-85">{итог.map((n, i) => <span key={i}>{i > 0 && " · "}{n === 1 ? <ИконкаЧерепа размер="1em" /> : n}</span>)}</div>
          {итог.filter((n) => n === 1).length >= 3 && <div className="mt-1 text-[14px] font-black text-red-400">{ТС.крах}</div>}
        </div>
      )}
      <div className="pointer-events-none absolute right-3 text-right text-[11px] leading-relaxed opacity-55" style={{ top: "calc(env(safe-area-inset-top) + 172px)" }}>
        <div>{fps} fps</div><div>{бросок}</div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 text-center text-[13px] font-bold" style={{ top: "calc(env(safe-area-inset-top) + 128px)", textShadow: "0 1px 6px #000" }}>
        {итог ? ТС.снова : ход < 4 ? ТС.ход(ход + 1, 4) : ""}
      </div>
    </div>
  );
}
