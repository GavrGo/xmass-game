// Кольцо вокруг экрана слота: заполняется по кругу от спинов и выигрышей.
// Заполнилось — вспыхивает, и игрок выбирает карту-усилитель.
import { useLayoutEffect, useRef, useState } from "react";

/** Путь скруглённого прямоугольника, начиная с середины верхней стороны, по часовой стрелке. */
function путь(w: number, h: number, r: number, отступ: number) {
  const x0 = отступ, y0 = отступ, x1 = w - отступ, y1 = h - отступ;
  return [
    `M ${w / 2} ${y0}`, `H ${x1 - r}`, `A ${r} ${r} 0 0 1 ${x1} ${y0 + r}`,
    `V ${y1 - r}`, `A ${r} ${r} 0 0 1 ${x1 - r} ${y1}`,
    `H ${x0 + r}`, `A ${r} ${r} 0 0 1 ${x0} ${y1 - r}`,
    `V ${y0 + r}`, `A ${r} ${r} 0 0 1 ${x0 + r} ${y0}`, `Z`,
  ].join(" ");
}

export default function BoostRing({
  доля, полное, ширина, высота, радиус, толщина, делений,
}: { доля: number; полное: boolean; ширина: number; высота: number; радиус: number; толщина: number; делений: number }) {
  const d = путь(ширина, высота, радиус, толщина / 2 + 1);
  const ref = useRef<SVGPathElement>(null);
  const [голова, setГолова] = useState<{ x: number; y: number } | null>(null);
  const p = Math.max(0, Math.min(1, доля));

  // Искра на конце заполненной части
  useLayoutEffect(() => {
    const эл = ref.current;
    if (!эл || p <= 0 || полное) { setГолова(null); return; }
    try {
      const длина = эл.getTotalLength();
      const т = эл.getPointAtLength(длина * p);
      setГолова({ x: т.x, y: т.y });
    } catch { setГолова(null); }
  }, [p, полное, d]);

  const шаг = 1 / делений;
  const кольцо = (класс: string, копия = false) => (
    <svg width={ширина} height={высота} className={`pointer-events-none absolute left-0 top-0 overflow-visible ${класс}`}>
      <defs>
        <linearGradient id="boost-ring-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffe066" />
          <stop offset="50%" stopColor="#ff9f1c" />
          <stop offset="100%" stopColor="#ff3d6e" />
        </linearGradient>
        <filter id="boost-ring-glow" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={толщина * 0.6} result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
      {/* Дорожка: деления */}
      <path d={d} fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth={толщина} pathLength={1}
        strokeDasharray={`${шаг * 0.78} ${шаг * 0.22}`} strokeLinecap="butt" />
      {/* Заполненная часть */}
      <path ref={копия ? undefined : ref} d={d} fill="none" stroke="url(#boost-ring-grad)" strokeWidth={толщина} pathLength={1}
        strokeDasharray="1 1" strokeDashoffset={1 - p} strokeLinecap="round" filter="url(#boost-ring-glow)" opacity={p > 0 ? 1 : 0}
        style={{ transition: "stroke-dashoffset .55s cubic-bezier(.2,.8,.2,1)" }} />
      {/* Разрезы между делениями поверх заливки — кольцо выглядит «кусочками» */}
      <path d={d} fill="none" stroke="rgba(20,10,10,0.55)" strokeWidth={толщина + 1} pathLength={1}
        strokeDasharray={`0 ${шаг * 0.78} ${шаг * 0.22} 0`} />
      {голова && (
        <circle cx={голова.x} cy={голова.y} r={толщина * 0.9} fill="#fff6c8"
          style={{ filter: "drop-shadow(0 0 4px #ffd34d) drop-shadow(0 0 10px #ff9f1c)", transition: "cx .55s cubic-bezier(.2,.8,.2,1), cy .55s cubic-bezier(.2,.8,.2,1)" }} />
      )}
    </svg>
  );
  // Заполнено — пульсирует: поверх обычного кольца проявляется копия с ярким свечением (меняется только прозрачность — так дёшево для телефона)
  return <>{кольцо(полное ? "ring-base" : "")}{полное && кольцо("ring-full", true)}</>;
}
