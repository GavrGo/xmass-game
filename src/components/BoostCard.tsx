// Игральная карта-усилитель слота. Редкие переливаются, легендарные блестят, проклятые дымятся.
//
// Слои карты:
//   1) арт — картинка public/assets/boosts/card-<id>.png или .jpg (600×840, без текста);
//      нет картинки — рисуется кодом (рамка, узор, масти в углах, медальон со значком);
//   2) текст — название и описание внизу карты (нижняя треть), бейджи «низ» — в правом верхнем углу;
//   3) эффекты редкости — перелив, фольга, дым (поверх всего, анимированные).
import { ИконкаЧерепа } from "./Skull";
import { useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { АССЕТЫ, type ИдБуста, type РедкостьБуста } from "../config";
import { редкость, описание } from "../game/boosts";
import { Т } from "../texts";
import { естьФайл, useАссеты } from "../lib/assets";

// Масть в углу карты и цвет надписей для каждой редкости
export const ВИД_РЕДКОСТИ: Record<РедкостьБуста, { масть: string; цвет: string }> = {
  обычный: { масть: "♣", цвет: "#b8c7e6" },
  редкий: { масть: "♦", цвет: "#8ff0ff" },
  легендарный: { масть: "★", цвет: "#ffd34d" },
  проклятый: { масть: "☠", цвет: "#ff4d6d" },
};

const РАСШИРЕНИЯ_АРТА = ["png", "jpg", "webp"];
/** Путь к арту карты, если файл лежит в public/assets/boosts/ (png важнее jpg). */
export function путьАртаКарты(id: ИдБуста): string | null {
  for (const р of РАСШИРЕНИЯ_АРТА) {
    const путь = `${АССЕТЫ.папки.бусты}card-${id}.${р}`;
    if (естьФайл(путь) === true) return путь;
  }
  return null;
}

/** Заранее загрузить и распаковать арт карт, чтобы раздача не дёргалась. */
export function подготовитьАрт(ids: ИдБуста[]) {
  for (const id of ids) {
    const путь = путьАртаКарты(id);
    if (!путь) continue;
    const img = new Image();
    img.src = "/" + путь;
    img.decode?.().catch(() => {});
  }
}

const ИСКРЫ = [
  { x: 14, y: 18, d: 0 }, { x: 80, y: 12, d: 0.6 }, { x: 86, y: 62, d: 1.1 },
  { x: 10, y: 70, d: 0.3 }, { x: 52, y: 6, d: 1.4 }, { x: 60, y: 88, d: 0.9 },
];

/** Арт карты, нарисованный кодом (он же — шаблон для PNG). */
export function АртКарты({ id, w, мини = false }: { id: ИдБуста; w: number; мини?: boolean }) {
  const р = редкость(id);
  const вид = ВИД_РЕДКОСТИ[р];
  const текст = Т.бусты.карты[id];
  return (
    <>
      <div className="bcard-pattern" />
      <div className="bcard-frame" style={{ borderColor: р === "легендарный" ? "rgba(255,220,120,.6)" : undefined }} />
      {мини ? (
        <div className="absolute inset-0 flex items-center justify-center" style={{ fontSize: w * 0.52 }}>
          <span style={{ filter: "drop-shadow(0 2px 2px rgba(0,0,0,.6))" }}>{текст.значок}</span>
        </div>
      ) : (
        <>
          <div className="bcard-corner" style={{ left: w * 0.07, top: w * 0.06, color: вид.цвет, fontSize: w * 0.12 }}>{вид.масть === "☠" ? <ИконкаЧерепа размер="0.9em" кость={вид.цвет} дыры="#1a0408" /> : вид.масть}</div>
          <div className="bcard-corner" style={{ right: w * 0.07, bottom: w * 0.06, color: вид.цвет, fontSize: w * 0.12, transform: "rotate(180deg)" }}>{вид.масть === "☠" ? <ИконкаЧерепа размер="0.9em" кость={вид.цвет} дыры="#1a0408" /> : вид.масть}</div>
          <div className="absolute left-1/2 -translate-x-1/2" style={{ top: w * 0.13 }}>
            <div className="bcard-medal" style={{ width: w * 0.5, height: w * 0.5, fontSize: w * 0.3 }}>
              <span style={{ filter: "drop-shadow(0 3px 3px rgba(0,0,0,.6))" }}>{текст.значок}</span>
            </div>
          </div>
        </>
      )}
    </>
  );
}

/**
 * ширина — в пикселях, высота = ширина × 1.4.
 * мини — без текста (для карт за краем экрана и списка замены).
 * наклон — карта поворачивается за пальцем (3D).
 */
// Красные угольки, поднимающиеся над проклятой картой
const УГЛИ = [{ x: 18, d: 0, t: 2.6 }, { x: 42, d: 1.1, t: 3.2 }, { x: 63, d: 0.5, t: 2.4 }, { x: 82, d: 1.8, t: 3 }, { x: 30, d: 2.3, t: 2.8 }];

export default function BoostCard({
  id, ширина, мини = false, наклон = false, низ, className = "", style, onClick,
}: {
  id: ИдБуста; ширина: number; мини?: boolean; наклон?: boolean; низ?: ReactNode;
  className?: string; style?: CSSProperties; onClick?: () => void;
}) {
  useАссеты();
  const р = редкость(id);
  const текст = Т.бусты.карты[id];
  const ref = useRef<HTMLDivElement>(null);
  const w = ширина;
  const арт = путьАртаКарты(id);
  const естьАрт = арт !== null;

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
      <div className="bcard-in">
      {/* 1) Арт */}
      {естьАрт ? (
        <img src={"/" + арт} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <АртКарты id={id} w={w} мини={мини} />
      )}
      {р === "проклятый" && (
        <>
          <div className="bcard-smoke" style={естьАрт ? { opacity: 0.4 } : undefined} />
          {!естьАрт && <div className="bcard-eye" />}
          {/* Глитч: куски арта дёргаются в стороны красным и тёмным слоем */}
          {естьАрт && <>
            <div className="bcard-glitch g1" style={{ backgroundImage: `url(/${арт})` }} />
            <div className="bcard-glitch g2" style={{ backgroundImage: `url(/${арт})` }} />
          </>}
          <div className="bcard-aura" />
          <div className="bcard-scan" />
          {УГЛИ.map((и, i) => (
            <span key={i} className="bcard-ember" style={{ left: `${и.x}%`, width: Math.max(2, w * 0.025), height: Math.max(2, w * 0.025), animationDelay: `${и.d}s`, animationDuration: `${и.t}s` }} />
          ))}
        </>
      )}

      {/* 2) Текст: компактно в нижней трети, арт остаётся открытым */}
      {!мини && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center" style={{ padding: `${w * 0.14}px ${w * 0.08}px ${w * 0.08}px`, zIndex: 1 }}>
          <div className="absolute inset-0 -z-10" style={{ background: "linear-gradient(transparent, rgba(0,0,0,.6) 40%)" }} />
          <div className="bcard-name text-center" style={{ fontSize: w * 0.092, color: "#fff" }}>{текст.название}</div>
          <div className="mt-0.5 text-center font-semibold leading-tight text-white/80" style={{ fontSize: w * 0.066 }}>{описание(id)}</div>
        </div>
      )}
      {!мини && низ && (
        <div className="absolute flex flex-col items-end" style={{ top: w * 0.05, right: w * 0.05, zIndex: 1 }}>{низ}</div>
      )}

      {/* 3) Эффекты редкости */}
      {р === "редкий" && <><div className="bcard-holo" /><div className="bcard-holo2" /><div className="bcard-shine" style={{ opacity: 0.6 }} /></>}
      {р === "легендарный" && (
        <>
          <div className="bcard-foil" />
          <div className="bcard-shine" />
          {ИСКРЫ.map((и, i) => (
            <span key={i} className="bcard-twinkle" style={{ left: `${и.x}%`, top: `${и.y}%`, fontSize: Math.max(6, w * (мини ? 0.18 : 0.09)), animationDelay: `${и.d}s` }}>✦</span>
          ))}
        </>
      )}
      </div>
    </div>
  );
}
