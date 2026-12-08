// Игральная карта-усилитель слота. Редкие переливаются, легендарные блестят, проклятые дымятся.
import { useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { ИдБуста, РедкостьБуста } from "../config";
import { редкость } from "../game/boosts";
import { Т } from "../texts";

// Масть в углу карты и цвет надписей для каждой редкости
export const ВИД_РЕДКОСТИ: Record<РедкостьБуста, { масть: string; цвет: string }> = {
  обычный: { масть: "♣", цвет: "#b8c7e6" },
  редкий: { масть: "♦", цвет: "#8ff0ff" },
  легендарный: { масть: "★", цвет: "#ffd34d" },
  проклятый: { масть: "☠", цвет: "#ff4d6d" },
};

const ИСКРЫ = [
  { x: 14, y: 18, d: 0 }, { x: 80, y: 12, d: 0.6 }, { x: 86, y: 62, d: 1.1 },
  { x: 10, y: 70, d: 0.3 }, { x: 52, y: 6, d: 1.4 }, { x: 60, y: 88, d: 0.9 },
];

/**
 * ширина — в пикселях, высота = ширина × 1.4.
 * мини — только значок (для тултипа), без текста.
 * наклон — карта поворачивается за пальцем (3D).
 */
export default function BoostCard({
  id, ширина, мини = false, наклон = false, низ, className = "", style, onClick,
}: {
  id: ИдБуста; ширина: number; мини?: boolean; наклон?: boolean; низ?: ReactNode;
  className?: string; style?: CSSProperties; onClick?: () => void;
}) {
  const р = редкость(id);
  const вид = ВИД_РЕДКОСТИ[р];
  const текст = Т.бусты.карты[id];
  const ref = useRef<HTMLDivElement>(null);
  const w = ширина;

  const двигать = (e: React.PointerEvent) => {
    if (!наклон || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * 2 - 1;
    const my = ((e.clientY - r.top) / r.height) * 2 - 1;
    ref.current.style.setProperty("--ry", `${mx * 14}deg`);
    ref.current.style.setProperty("--rx", `${-my * 14}deg`);
    ref.current.style.setProperty("--mx", String(mx));
    ref.current.style.setProperty("--my", String(my));
  };
  const сброс = () => {
    if (!ref.current) return;
    ["--rx", "--ry", "--mx", "--my"].forEach((k) => ref.current!.style.removeProperty(k));
  };

  return (
    <div
      ref={ref}
      className={`bcard bcard-${р} ${className}`}
      style={{ ["--w" as string]: `${w}px`, width: w, height: w * 1.4, ...style }}
      onPointerMove={двигать}
      onPointerLeave={сброс}
      onPointerUp={сброс}
      onClick={onClick}
    >
      <div className="bcard-pattern" />
      {р === "проклятый" && <><div className="bcard-smoke" /><div className="bcard-eye" /></>}
      {р === "редкий" && <><div className="bcard-holo" /><div className="bcard-holo2" /></>}
      {р === "легендарный" && <div className="bcard-foil" />}
      <div className="bcard-frame" style={{ borderColor: р === "легендарный" ? "rgba(255,220,120,.6)" : undefined }} />

      {мини ? (
        <div className="absolute inset-0 flex items-center justify-center" style={{ fontSize: w * 0.52 }}>
          <span style={{ filter: "drop-shadow(0 2px 2px rgba(0,0,0,.6))" }}>{текст.значок}</span>
        </div>
      ) : (
        <>
          {/* Индексы в углах, как у игральной карты */}
          <div className="bcard-corner" style={{ left: w * 0.07, top: w * 0.06, color: вид.цвет, fontSize: w * 0.12 }}>
            <span>{вид.масть}</span>
          </div>
          <div className="bcard-corner" style={{ right: w * 0.07, bottom: w * 0.06, color: вид.цвет, fontSize: w * 0.12, transform: "rotate(180deg)" }}>
            <span>{вид.масть}</span>
          </div>
          <div className="absolute inset-0 flex flex-col items-center" style={{ padding: `${w * 0.13}px ${w * 0.09}px ${w * 0.1}px` }}>
            <div className="bcard-medal" style={{ width: w * 0.5, height: w * 0.5, fontSize: w * 0.3 }}>
              <span style={{ filter: "drop-shadow(0 3px 3px rgba(0,0,0,.6))" }}>{текст.значок}</span>
            </div>
            <div className="bcard-name mt-1 text-center" style={{ fontSize: w * 0.105, color: "#fff" }}>{текст.название}</div>
            <div className="mt-1 text-center font-semibold leading-tight text-white/80" style={{ fontSize: w * 0.078 }}>{текст.описание}</div>
            <div className="mt-auto">{низ}</div>
          </div>
        </>
      )}

      {р === "легендарный" && (
        <>
          <div className="bcard-shine" />
          {ИСКРЫ.map((и, i) => (
            <span key={i} className="bcard-twinkle" style={{ left: `${и.x}%`, top: `${и.y}%`, fontSize: Math.max(6, w * (мини ? 0.18 : 0.09)), animationDelay: `${и.d}s` }}>✦</span>
          ))}
        </>
      )}
      {р === "редкий" && <div className="bcard-shine" style={{ opacity: 0.6 }} />}
    </div>
  );
}
