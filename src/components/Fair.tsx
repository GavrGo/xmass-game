import { useMemo } from "react";
import { useИвенты, идётИвент, скидкаЯрмарки, скидкаКомиссииЯрмарки, бонусСобытияМиниИгр } from "../lib/events";
import { Т } from "../texts";

// Рождественская ярмарка: лента со скидкой, личные бонусы и фон баннера в окне события, гирлянда на плашке.
// Числа — ИВЕНТЫ.ярмарка в config.ts, тексты — Т.ивенты.ярмарка, стили — «РОЖДЕСТВЕНСКАЯ ЯРМАРКА» в index.css.

const ТЯ = Т.ивенты.ярмарка;

/** Лента «Ярмарка: скидка N%» над товарами. Вне события — ничего. */
export function ЛентаЯрмарки({ className = "" }: { className?: string }) {
  useИвенты();
  const с = скидкаЯрмарки();
  if (!(с > 0)) return null;
  return <div className={`fair-ribbon ${className}`}>{ТЯ.лента(с)}</div>;
}

/** Что ярмарка даёт этому игроку: мини-игры, скидка, комиссия обмена (по силе игрока). */
export function БонусыЯрмарки() {
  useИвенты();
  if (!идётИвент("fair")) return null;
  const к = скидкаКомиссииЯрмарки();
  const плитки = [
    { число: `+${Math.round(бонусСобытияМиниИгр() * 100)}%`, подпись: ТЯ.миниИгры },
    { число: `−${скидкаЯрмарки()}%`, подпись: ТЯ.скидка },
    { число: к >= 100 ? "0%" : `−${к}%`, подпись: к >= 100 ? ТЯ.безКомиссии : ТЯ.комиссияМеньше },
  ];
  return (
    <div className="mt-3">
      <div className="text-[11px] uppercase tracking-wide text-emerald-200/70">{ТЯ.дляВас}</div>
      <div className="mt-1.5 grid grid-cols-3 gap-2">
        {плитки.map((п) => (
          <div key={п.подпись} className="fair-tile">
            <div className="text-xl font-black tabular-nums">{п.число}</div>
            <div className="mt-0.5 text-[10px] leading-tight text-white/65">{п.подпись}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Гирлянда с мигающими лампочками по нижнему краю плашки события. */
export function Гирлянда() {
  return (
    <span className="fair-garland" aria-hidden>
      {Array.from({ length: 13 }, (_, i) => <i key={i} className={`fair-lamp fair-lamp-${i % 4}`} />)}
    </span>
  );
}

/** Фон баннера: зимний вечер — золотой свет за ёлкой, боке, сугробы. Всё градиентами, без картинок. */
export function ФонЯрмарки() {
  const огни = [[9, 24, 34], [20, 58, 20], [4, 70, 26], [27, 14, 14], [91, 20, 30], [80, 52, 22], [97, 64, 34], [73, 12, 16], [14, 42, 10], [87, 38, 10]];
  return (
    <>
      <div className="fair-rays" />
      <div className="fair-halo" />
      {огни.map(([x, y, р], i) => (
        <i key={i} className="fair-bokeh" style={{ left: `${x}%`, top: `${y}%`, width: р, height: р, animationDelay: `${-i * 0.7}s` }} />
      ))}
      <svg className="fair-snowdrift" viewBox="0 0 360 60" preserveAspectRatio="none" aria-hidden>
        <defs>
          <linearGradient id="fair-snow-back" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4f8f7c" /><stop offset="1" stopColor="#0c2a22" /></linearGradient>
          <linearGradient id="fair-snow-front" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eafaf3" /><stop offset=".4" stopColor="#8cc4b2" /><stop offset=".96" stopColor="#0a1c17" /></linearGradient>
        </defs>
        <path d="M0 22 C50 4 95 12 140 20 S250 2 360 24 V60 H0Z" fill="url(#fair-snow-back)" />
        <path d="M0 38 C60 20 110 26 180 24 S300 20 360 36 V60 H0Z" fill="url(#fair-snow-front)" />
      </svg>
      <div className="fair-shadow" />
    </>
  );
}

/** Снег поверх ёлки на баннере. */
export function СнегЯрмарки() {
  const снег = useMemo(() => Array.from({ length: 22 }, () => ({
    left: Math.random() * 100, size: 2 + Math.random() * 3.5, dur: 5 + Math.random() * 6, delay: -Math.random() * 11, sway: (Math.random() * 2 - 1) * 26, o: 0.45 + Math.random() * 0.5,
  })), []);
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {снег.map((ч, i) => (
        <i key={i} className="fair-flake" style={{ left: `${ч.left}%`, width: ч.size, height: ч.size, animationDuration: `${ч.dur}s`, animationDelay: `${ч.delay}s`, ["--sway" as any]: `${ч.sway}px`, ["--o" as any]: ч.o }} />
      ))}
    </div>
  );
}
