import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useИвенты, бонусСобытияМиниИгр, событиеСБонусом } from "../lib/events";
import { Т } from "../texts";

// Эффекты ивента «Золотой слот».

/** Число выигрыша: сначала обычное «+20», потом золотая вспышка и «+30». */
export function ЗолотоеЧисло({ база, итог }: { база: number; итог: number }) {
  const [золото, setЗолото] = useState(false);
  useEffect(() => { const т = setTimeout(() => setЗолото(true), 420); return () => clearTimeout(т); }, []);
  return (
    <span className="relative inline-flex items-center">
      {золото ? <span key="g" className="golden-num">{Т.общее.плюс(итог)}</span> : <span key="b">{Т.общее.плюс(база)}</span>}
    </span>
  );
}

/** Монеты и искры, разлетающиеся из центра экрана автомата. сила 2 — для тройки. */
export function ЗолотойВзрыв({ сила, размер }: { сила: number; размер: number }) {
  const монеты = useMemo(() => { const n = сила > 1 ? 16 : 9; return Array.from({ length: n }, (_, i) => {
    const угол = -Math.PI / 2 + ((i / n) - 0.5) * Math.PI * 1.6 + (Math.random() - 0.5) * 0.3;
    const р = размер * (2.2 + Math.random() * 2.2) * (сила > 1 ? 1.3 : 1);
    return { dx: Math.cos(угол) * р, dy: Math.sin(угол) * р, rot: (Math.random() * 2 - 1) * 540, d: Math.random() * 0.12, s: 0.6 + Math.random() * 0.5 };
  }); }, []);
  return (
    <div className="absolute left-0 top-0">
      <span className="golden-ring" style={{ width: размер * 2, height: размер * 2 }} />
      {монеты.map((м, i) => (
        <span key={i} className="golden-coin" style={{ width: размер * м.s, height: размер * м.s, ["--dx" as any]: `${м.dx}px`, ["--dy" as any]: `${м.dy}px`, ["--rot" as any]: `${м.rot}deg`, ["--d" as any]: `${м.d}s` }} />
      ))}
    </div>
  );
}

/**
 * Плашка надбавки события в мини-играх: «✨ +N%» Золотого слота или «🎄 +N%» Ярмарки: как плашка рекорда, но ярче — сияет и переливается.
 * Сама прячется вне события. className — положение и шрифт.
 */
export function ПлашкаЗолота({ className = "", style }: { className?: string; style?: CSSProperties }) {
  useИвенты(1000); // золото включается и гаснет налету, в ту же секунду
  const б = бонусСобытияМиниИгр();
  const id = событиеСБонусом();
  if (!id || !(б > 0)) return null;
  return <span className={`${id === "fair" ? "fair-plate" : "golden-plate"} ${className}`} style={style}>{Т.ивенты.бонусИгр[id].плашка(Math.round(б * 100))}</span>;
}

/** Строка «Золотой слот: +N% к фишкам сверху» (или Ярмарка) для окна мастерства. Вне события — ничего. */
export function СтрокаЗолота({ className = "" }: { className?: string }) {
  useИвенты(1000); // золото включается и гаснет налету, в ту же секунду
  const б = бонусСобытияМиниИгр();
  const id = событиеСБонусом();
  if (!id || !(б > 0)) return null;
  return <p className={`${id === "fair" ? "fair-line" : "golden-line"} ${className}`}>{Т.ивенты.бонусИгр[id].меню(Math.round(б * 100))}</p>;
}
