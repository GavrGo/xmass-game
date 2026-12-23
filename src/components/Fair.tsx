import { useИвенты, идётИвент, скидкаЯрмарки, скидкаКомиссииЯрмарки, бонусСобытияМиниИгр } from "../lib/events";
import { Т } from "../texts";

// Рождественская ярмарка: лента со скидкой, личные бонусы в окне события, гирлянда на плашке.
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
