// «Бросок удачи»: объёмный кубик (CSS 3D), свет на гранях и выбор материала картами (как выбор карт-усилителей).
// Экран — src/screens/Dice.tsx, стили — раздел «БРОСОК УДАЧИ» в src/index.css.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Т } from "../texts";
import { МАТЕРИАЛЫ, ОСОБЫЕ, вероятности, поворотГрани, type Материал } from "../game/dice";
import { хаптик } from "../lib/haptic";
import LockIcon from "./LockIcon";
import { getSafeTop } from "../lib/telegram";
import SpeechBubble from "./SpeechBubble";

// ---------- Грани ----------
// Место грани на кубике (1…6) и её нормаль; поворот кости «грань вверх» — поворотГрани (game/dice.ts).
export const ГРАНИ: { n: number; css: string; норм: [number, number, number] }[] = [
  { n: 1, css: "", норм: [0, 0, 1] },
  { n: 6, css: "rotateY(180deg)", норм: [0, 0, -1] },
  { n: 2, css: "rotateY(90deg)", норм: [1, 0, 0] },
  { n: 5, css: "rotateY(-90deg)", норм: [-1, 0, 0] },
  { n: 3, css: "rotateX(90deg)", норм: [0, -1, 0] },
  { n: 4, css: "rotateX(-90deg)", норм: [0, 1, 0] },
];
const ТОЧКИ: Record<number, [number, number][]> = {
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};
// Что нарисовано на гранях: у изумрудной нет черепа и шестёрки, у обсидиановой — шестёрки (вероятности — в config)
const НАДПИСИ: Partial<Record<Материал, Record<number, number>>> = {
  emerald: { 1: 2, 6: 5, 2: 3, 5: 4, 3: 4, 4: 3 },
  obsidian: { 1: 1, 6: 5, 2: 2, 5: 4, 3: 3, 4: 4 },
};
export const надпись = (м: Материал, место: number) => НАДПИСИ[м]?.[место] ?? место;
/** Поворот [rx, ry, место], при котором выпавшее значение смотрит вверх (место — случайное из подходящих). */
export function поворотДля(м: Материал, знач: number): [number, number, number] {
  const места = [1, 2, 3, 4, 5, 6].filter((г) => надпись(м, г) === знач);
  const место = места.length ? места[Math.floor(Math.random() * места.length)] : знач;
  return [...поворотГрани(место), место];
}

export function Череп() {
  return (
    // строгий череп: круглый свод, скулы, челюсть с прорезями зубов; глазницы и нос — скруглённые
    <svg className="die-skull" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet">
      <path className="bone" d="M50 6C27 6 9 23 9 45c0 9 2.5 15 6 19.5-2.6 4.6-1.3 10.6 3.6 12.4 4.4 1.6 9.4 1.4 12.4 3.6V89c0 2.8 2.2 5 5 5h28c2.8 0 5-2.2 5-5v-8.5c3-2.2 8-2 12.4-3.6 4.9-1.8 6.2-7.8 3.6-12.4C88.5 60 91 54 91 45 91 23 73 6 50 6z" />
      <rect x="22" y="49" width="22" height="12.5" rx="6" />
      <rect x="56" y="49" width="22" height="12.5" rx="6" />
      <path d="M50 66.5c1.4 0 2.4.8 3.1 2l3.5 6.4c.9 1.7-.3 3.6-2.2 3.6h-8.8c-1.9 0-3.1-1.9-2.2-3.6l3.5-6.4c.7-1.2 1.7-2 3.1-2z" />
      <path d="M40.5 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2zM48.4 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2zM56.3 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2z" />
    </svg>
  );
}

/** Кубик из 6 граней. Позицию и поворот ставит вызывающий (style.transform). */
export function Кубик({ м, s, refКуба, refГрани, className = "", style, onPointerDown, onClick }: {
  м: Материал; s: number; className?: string; style?: CSSProperties;
  refКуба?: (эл: HTMLDivElement | null) => void; refГрани?: (j: number, эл: HTMLDivElement | null) => void;
  onPointerDown?: (e: React.PointerEvent) => void; onClick?: () => void;
}) {
  return (
    <div ref={refКуба} className={`die ${className}`} style={{ width: s, height: s, ...style }} onPointerDown={onPointerDown} onClick={onClick}>
      {ГРАНИ.map((г, j) => {
        const н = надпись(м, г.n);
        return (
          <div key={г.n} ref={(эл) => refГрани?.(j, эл)} className={`die-face die-${м} ${н === 1 ? "skull-face" : ""}`}
            style={{ transform: `${г.css} translateZ(${s / 2}px)` }}>
            {н === 1 ? <Череп /> : ТОЧКИ[н].map(([x, y], k) => <span key={k} className="die-pip" style={{ left: `${x}%`, top: `${y}%` }} />)}
          </div>
        );
      })}
    </div>
  );
}

// ---------- Свет: поворот → яркость каждой грани (CSS: rotateZ · rotateX · rotateY) ----------
const рад = (г: number) => (г * Math.PI) / 180;
const СВЕТ = (() => { const v = [-0.25, 0.6, 1]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
export function тени(rx: number, ry: number, rz: number): number[] {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(рад(rx)), Math.sin(рад(rx)), Math.cos(рад(ry)), Math.sin(рад(ry)), Math.cos(рад(rz)), Math.sin(рад(rz))];
  return ГРАНИ.map(({ норм: [x, y, z] }) => {
    const x1 = cy * x + sy * z, y1 = y, z1 = -sy * x + cy * z;
    const x2 = x1, y2 = cx * y1 - sx * z1, z2 = sx * y1 + cx * z1;
    const x3 = cz * x2 - sz * y2, y3 = sz * x2 + cz * y2, z3 = z2;
    const свет = Math.max(0, x3 * СВЕТ[0] + y3 * СВЕТ[1] + z3 * СВЕТ[2]);
    return Math.max(0.02, Math.min(0.8, 0.6 - свет * 0.62));
  });
}

// ---------- Выбор материала картами ----------
// Кадры 3D-кости: сетка 12×8 = 96 кадров (src/lab/diceLab.ts → спрайтыКубиков), листаются 30 раз в секунду
const СПРАЙТ = { кол: 12, ряд: 8, fps: 30 };
function Спрайт3D({ src, s }: { src: string; s: number }) {
  const эл = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id = 0; const t0 = performance.now() - Math.random() * 3000;
    const кадр = (t: number) => {
      const n = Math.floor(((t - t0) / 1000) * СПРАЙТ.fps) % (СПРАЙТ.кол * СПРАЙТ.ряд);
      if (эл.current) эл.current.style.backgroundPosition = `${-(n % СПРАЙТ.кол) * s}px ${-Math.floor(n / СПРАЙТ.кол) * s}px`;
      id = requestAnimationFrame(кадр);
    };
    id = requestAnimationFrame(кадр);
    return () => cancelAnimationFrame(id);
  }, [s]);
  return <div ref={эл} className="dcard-sprite" style={{ width: s, height: s, backgroundImage: `url(${src})`, backgroundSize: `${s * СПРАЙТ.кол}px ${s * СПРАЙТ.ряд}px` }} />;
}

/** Один кадр 3D-кости из сетки спрайтов (без своей анимации — кадр задаёт родитель). */
export function КадрСпрайта({ src, s, кадр, className = "", style }: { src: string; s: number; кадр: number; className?: string; style?: CSSProperties }) {
  const n = ((Math.floor(кадр) % (СПРАЙТ.кол * СПРАЙТ.ряд)) + СПРАЙТ.кол * СПРАЙТ.ряд) % (СПРАЙТ.кол * СПРАЙТ.ряд);
  return <div className={`dcard-sprite ${className}`} style={{ width: s, height: s, backgroundImage: `url(${src})`, backgroundSize: `${s * СПРАЙТ.кол}px ${s * СПРАЙТ.ряд}px`,
    backgroundPosition: `${-(n % СПРАЙТ.кол) * s}px ${-Math.floor(n / СПРАЙТ.кол) * s}px`, ...style }} />;
}

function Карта({ м, w, выбрана, спрайт, закрыта = false, взято = 0 }: { м: Материал; w: number; выбрана: boolean; спрайт?: string; закрыта?: boolean; взято?: number }) {
  const в = вероятности(м), макс = Math.max(...в);
  const т = Т.кости.материалы[м];
  if (закрыта) return (
    // не куплена: ни названия, ни свойств — только большой знак вопроса (прочитать можно на чёрном рынке)
    <div className="dcard locked" style={{ width: w, height: w * 1.72 }}>
      <div className="dcard-mystery">?</div>
      <div className="dcard-lock-mini"><LockIcon className="h-4 w-4" /></div>
    </div>
  );
  return (
    <div className={`dcard dcard-${м} ${выбрана ? "on" : ""} ${закрыта ? "locked" : ""} ${взято ? "taken" : ""}`} style={{ width: w, height: w * 1.72 }}>
      {ОСОБЫЕ.includes(м) && <div className="dcard-foil" /> /* перелив — на всю карту, по её скруглённым краям */}
      <div className="dcard-stage" style={{ height: w * 0.55 }}>
        {спрайт ? <Спрайт3D src={спрайт} s={Math.round(w * 0.58)} /> : <div className="dcard-wait" style={{ width: w * 0.4, height: w * 0.4 }} />}
        {закрыта && <div className="dcard-lock"><LockIcon className="h-7 w-7" /></div>}
      </div>
      {взято > 0 && <div key={взято} className="dcard-sticker">✓{взято > 1 ? <small>×{взято}</small> : null}</div>}
      <div className="dcard-name">{т.название}</div>
      {закрыта ? <>
        <div className="dcard-short">{Т.кости.закрытаКоротко}</div>
        <div className="dcard-desc">???</div>
      </> : <>
      <div className="dcard-short">{т.коротко}</div>
      <div className="dcard-desc">{Т.кости.свойства[м]}</div>
      <div className="dcard-bars">
        {в.map((p, i) => (
          <div key={i} className="dcard-bar">
            <i style={{ height: `${(p / макс) * 100}%`, opacity: p ? 1 : 0 }} className={i === 0 ? "skull" : ""} />
            <span>{i === 0 ? "☠" : i + 1}</span>
          </div>
        ))}
      </div>
      </>}
    </div>
  );
}

/**
 * Окно выбора материала: 5 карт, тап по карте — сразу выбор (без подтверждения).
 * остаётся — окно не закрывается после выбора (сбор 4 костей подряд: кость улетает в руку, карты остаются).
 */
export function ВыборМатериала({ заголовок, текущий, остаётся = false, спокойно = false, спрайты, особые = false, закрыты = [], выбраны = [], onВыбор, onОтмена }: {
  заголовок: string; текущий?: Материал | null; остаётся?: boolean; спокойно?: boolean;
  закрыты?: Материал[];                      // особые кости, которых нет у игрока: замок, тап — пузырь про торговца
  выбраны?: (Материал | null)[];             // уже собранные кости — на картах стикер «✓» (×2, если несколько)
  спрайты?: Record<string, string> | null; // 3D-стол: крутящиеся кадры настоящих 3D-костей вместо CSS-кубика
  особые?: boolean;                          // 3D-стол: показать и особые кости (взрывная, дубликат…)
  onВыбор: (м: Материал, откуда: DOMRect | null) => void; onОтмена?: () => void;
}) {
  const [выбрана, setВыбрана] = useState<Материал | null>(текущий ?? null);
  const [вспышка, setВспышка] = useState<{ м: Материал; k: number } | null>(null);
  const [уход, setУход] = useState(false);
  const [пузырь, setПузырь] = useState<{ м: Материал; k: number } | null>(null);
  const w = Math.min(112, Math.floor((Math.min(window.innerWidth, 420) - 32 - 26) / 3)); // 3 карты в ряд
  useEffect(() => { хаптик("light"); }, []);
  const взять = (м: Материал, эл: HTMLElement) => {
    if (уход) return;
    if (закрыты.includes(м)) { setПузырь({ м, k: Date.now() }); хаптик("light"); return; }
    const откуда = эл.querySelector(".dcard-cube, .dcard-sprite")?.getBoundingClientRect() ?? null;
    хаптик("medium");
    if (остаётся) { setВспышка({ м, k: Date.now() }); onВыбор(м, откуда); return; }
    setВыбрана(м); setУход(true);
    setTimeout(() => onВыбор(м, откуда), 320);
  };
  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center px-4" onClick={(e) => { if (e.target === e.currentTarget && onОтмена) onОтмена(); }}>
      <div className="boost-backdrop boost-fade-in overflow-hidden pointer-events-none"><div className={`boost-swirl ${спокойно ? "dice-calm-swirl" : "cursed"}`} /></div>
      {onОтмена && !уход && <button onClick={onОтмена} aria-label="Закрыть" className="dpick-close" style={{ top: getSafeTop() + 12 }}>✕</button>}
      <div className={`relative text-center transition-opacity ${уход ? "opacity-0" : ""}`}>
        <div className="dice-title">{заголовок}</div>
        <div className="mt-1 text-sm font-semibold text-white/60">{Т.кости.выберитеМатериал}</div>
      </div>
      <div className="relative mt-6 flex flex-wrap justify-center gap-3" style={{ maxWidth: w * 3 + 24 + 1 }}>
        {(особые ? [...МАТЕРИАЛЫ, ...ОСОБЫЕ] : МАТЕРИАЛЫ).map((м, i) => {
          const это = выбрана === м;
          const сдвиг = i - 2;
          return (
            <div key={м} className={`relative ${уход ? (это ? "bcard-pick" : "bcard-away") : "bcard-deal"}`}
              style={{ ["--dx" as string]: `${-сдвиг * 50}px`, ["--r0" as string]: `${сдвиг * 14 - 8}deg`, ["--ax" as string]: `${сдвиг * 60}vw`, ["--ay" as string]: "40vh", ["--ar" as string]: `${сдвиг * 40 + 20}deg`, animationDelay: уход ? undefined : `${80 + i * 90}ms` }}>
              <button onClick={(e) => взять(м, e.currentTarget)} className="active:scale-95" style={{ transition: "transform .12s" }}>
                <div key={вспышка?.м === м ? вспышка.k : 0} className={вспышка?.м === м ? "bcard-pick" : !уход ? "bcard-float" : ""} style={{ ["--tilt" as string]: `${сдвиг * 1.2}deg`, animationDelay: `${i * 0.3}s` }}>
                  <Карта м={м} w={w} выбрана={это && !остаётся} спрайт={спрайты?.[м]} закрыта={закрыты.includes(м)} взято={выбраны.filter((x) => x === м).length} />
                </div>
              </button>
              {пузырь?.м === м && (
                <div className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1 w-[210px] max-w-[80vw] -translate-x-1/2">
                  <div key={пузырь.k} className="wheel-bubble"><SpeechBubble text={Т.кости.замок} /></div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className={`relative mt-5 text-center text-[12px] font-semibold text-white/45 transition-opacity ${уход ? "opacity-0" : ""}`}>{Т.кости.вРуку}</div>
    </div>
  );
}
