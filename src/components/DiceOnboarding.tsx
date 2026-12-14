// Кости: обучение в 4 шага (первый вход и кнопка «Как играть?»). Мини-стол с простой физикой:
// показ идёт сам (палец с росчерком свайпа), а игрок может попробовать сам — тапом и свайпом прямо по столу.
// Шаги: 1) собрать кости картами материалов, 2) взять кость снизу и бросить свайпом,
// 3) медленно — мягко на стол, резко — быстро и низко, сбивает и переворачивает кости, 4) 2 переброса.
// Экран — src/screens/Dice.tsx, тексты — Т.кости.обучение, стили — «КОСТИ: ОБУЧЕНИЕ» в src/index.css.
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { Т } from "../texts";
import { поворотГрани, type Материал } from "../game/dice";
import { Кубик, КадрСпрайта, тени, надпись } from "./DiceParts";
import { хаптик } from "../lib/haptic";
import { меньшеДвижения } from "../lib/juice";

const ТО = Т.кости.обучение;
const КЛЮЧ = "100hp_dice_onboarding_v1";
export const обучениеПройдено = () => { try { return localStorage.getItem(КЛЮЧ) === "1"; } catch { return true; } };
const отметить = () => { try { localStorage.setItem(КЛЮЧ, "1"); } catch { /* приватный режим */ } };

// ---------- Сцена ----------
const W = 300, СТОЛ = 176, H = 246, S = 32; // ширина, низ стола, высота сцены, размер кости
const ЛОТОК = (i: number) => ({ x: W / 2 + (i - 1.5) * 44, y: 214 }); // места в «руке» внизу
const G = 1700;
type ДК = {
  м: Материал; x: number; y: number; h: number; vx: number; vy: number; vh: number;
  rx: number; ry: number; rz: number; wx: number; wy: number; wz: number;
  знач: number; летит: boolean; где: "стол" | "рука" | "палец" | "нет"; свет?: boolean;
};
const кость = (м: Материал, x: number, y: number, знач: number, где: ДК["где"] = "стол"): ДК => {
  const [rx, ry] = поворотГрани(место(м, знач));
  return { м, x, y, h: 0, vx: 0, vy: 0, vh: 0, rx, ry, rz: (x * 7) % 30 - 15, wx: 0, wy: 0, wz: 0, знач, летит: false, где };
};
const место = (м: Материал, знач: number) => [1, 2, 3, 4, 5, 6].find((г) => надпись(м, г) === знач) ?? знач;
const случ = (а: number, б: number) => а + Math.random() * (б - а);
const ближе = (от: number, до: number) => до + 360 * Math.round((от - до) / 360);

type Палец = { x: number; y: number; вниз: boolean; виден: boolean; след: [number, number][] };
type Сцена = { кости: ДК[]; палец: Палец; т: number; ярлык: "" | "медленно" | "резко"; карты: number; тапКарты: number; летитИзКарты: { i: number; к: number; т0: number } | null; перебросов: number };

function новаяСцена(шаг: number): Сцена {
  const палец: Палец = { x: 0, y: 0, вниз: false, виден: false, след: [] };
  const база = { палец, т: 0, ярлык: "" as const, карты: 0, тапКарты: -1, летитИзКарты: null, перебросов: 2 };
  if (шаг === 0) return { ...база, кости: [] };
  if (шаг === 1) return { ...база, кости: [кость("wood", ЛОТОК(1).x, ЛОТОК(1).y, 5, "рука"), кость("gold", ЛОТОК(2).x, ЛОТОК(2).y, 3, "рука")] };
  if (шаг === 2) return { ...база, кости: [кость("gold", 118, 74, 4), кость("plastic", 182, 86, 2), кость("wood", ЛОТОК(1).x, ЛОТОК(1).y, 5, "рука")] };
  return { ...база, кости: [кость("wood", 78, 80, 5), кость("plastic", 128, 66, 1), кость("gold", 176, 92, 3), кость("wood", 224, 72, 6)] };
}

// ---------- Физика мини-стола ----------
function шагФизики(с: Сцена, dt: number) {
  const к = с.кости;
  for (const d of к) {
    if (d.где !== "стол") continue;
    if (d.летит) {
      d.vh -= G * dt; d.h += d.vh * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      d.rx += d.wx * dt; d.ry += d.wy * dt; d.rz += d.wz * dt;
      if (d.h <= 0) {
        d.h = 0;
        if (d.vh < -140) { d.vh = -d.vh * 0.32; d.wx *= 0.7; d.wy *= 0.7; } else d.vh = 0;
      }
      if (d.h === 0) { const тр = Math.exp(-3.2 * dt); d.vx *= тр; d.vy *= тр; d.wx *= тр; d.wy *= тр; d.wz *= тр; }
      if (d.x < S / 2 + 6) { d.x = S / 2 + 6; d.vx = Math.abs(d.vx) * 0.5; }
      if (d.x > W - S / 2 - 6) { d.x = W - S / 2 - 6; d.vx = -Math.abs(d.vx) * 0.5; }
      if (d.y < S / 2 + 6) { d.y = S / 2 + 6; d.vy = Math.abs(d.vy) * 0.5; }
      if (d.y > СТОЛ - S / 2 - 6) { d.y = СТОЛ - S / 2 - 6; d.vy = -Math.abs(d.vy) * 0.5; }
      if (d.h === 0 && d.vh === 0 && Math.hypot(d.vx, d.vy) < 22) { d.летит = false; d.vx = d.vy = 0; }
    } else {
      // лежит: поворачивается гранью вверх
      const [tx, ty] = поворотГрани(место(d.м, d.знач));
      const k = Math.min(1, dt * 12);
      d.rx += (ближе(d.rx, tx) - d.rx) * k; d.ry += (ближе(d.ry, ty) - d.ry) * k;
    }
  }
  // столкновения: резкая кость сбивает лежащую — та подлетает и переворачивается
  for (let i = 0; i < к.length; i++) for (let j = i + 1; j < к.length; j++) {
    const a = к[i], b = к[j];
    if (a.где !== "стол" || b.где !== "стол" || a.h > S * 0.9 || b.h > S * 0.9) continue;
    const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 0.01;
    if (dist >= S) continue;
    const nx = dx / dist, ny = dy / dist, сдвиг = (S - dist) / 2;
    a.x -= nx * сдвиг; a.y -= ny * сдвиг; b.x += nx * сдвиг; b.y += ny * сдвиг;
    const отн = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
    if (отн <= 0) continue;
    // сбитая — та, что двигалась медленнее (лежала): она подлетает и переворачивается
    const жертва = Math.hypot(a.vx, a.vy) < Math.hypot(b.vx, b.vy) ? a : b;
    const и = отн * 0.85;
    a.vx -= nx * и; a.vy -= ny * и; b.vx += nx * и; b.vy += ny * и;
    a.летит = b.летит = true;
    {
      const сила = отн;
      if (сила > 320) { // сильный удар — переворот
        жертва.vh = 260 + сила * 0.32; жертва.wx = случ(-900, 900); жертва.wy = случ(-900, 900);
        жертва.знач = [2, 3, 4, 5, 6].filter((v) => v !== жертва.знач)[Math.floor(Math.random() * 4)];
      }
    }
  }
}
/** Бросок из точки отпускания: скорость по росчерку; медленный — дугой, резкий — быстро и низко. */
function бросить(d: ДК, x: number, y: number, vx: number, vy: number) {
  const скорость = Math.hypot(vx, vy), резко = скорость > 900;
  const k = Math.min(1, 1500 / Math.max(1, скорость));
  d.где = "стол"; d.летит = true; d.x = x; d.y = Math.min(y, СТОЛ - S / 2 - 6); d.h = резко ? 14 : 30;
  // резко — почти без дуги и на полной скорости; медленно — высокой дугой и недалеко (мягко ложится)
  if (резко) { d.vx = vx * k; d.vy = Math.min(-120, vy * k); d.vh = 110; }
  else { d.vx = vx * 0.3; d.vy = Math.max(-200, Math.min(-90, vy * 0.4)); d.vh = 480; }
  d.wx = случ(500, 900) * (Math.random() < 0.5 ? -1 : 1); d.wy = случ(500, 900); d.wz = случ(-200, 200);
  d.знач = [3, 4, 5, 6][Math.floor(Math.random() * 4)];
  return резко;
}

// ---------- Показ (палец) по шагам: f(т) двигает палец и запускает действия ----------
const лерп = (а: number, б: number, t: number) => а + (б - а) * Math.max(0, Math.min(1, t));
const плавно = (t: number) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
const ПЕРИОД = [2600, 3000, 6400, 3600];

function показ(шаг: number, с: Сцена, t: number, прошлое: number) {
  const п = с.палец;
  const было = (мс: number) => прошлое < мс && t >= мс;
  п.виден = true;
  if (шаг === 0) {
    // палец тапает карту — кость улетает в руку
    const i = с.карты % 3, кx = W / 2 + (i - 1) * 84, кy = 70;
    п.x = лерп(W / 2 + 40, кx, плавно(t / 600)); п.y = лерп(150, кy + 14, плавно(t / 600));
    п.вниз = t > 650 && t < 850; п.след = [];
    if (было(700)) тапКарты(с, i);
    if (t > 1600) п.виден = false;
    return;
  }
  if (шаг === 1 || шаг === 2) {
    const d = с.кости.find((к) => к.где === "рука" || к.где === "палец");
    // шаг 3: сначала медленно, потом резко
    const половина = шаг === 2 ? ПЕРИОД[2] / 2 : ПЕРИОД[1];
    const т = t % половина, резко = шаг === 2 && t >= половина;
    if (шаг === 2 && было(половина)) Object.assign(с, { кости: новаяСцена(2).кости, ярлык: "" });
    const старт = ЛОТОК(1), свайп = резко ? 160 : 700, конец = резко ? { x: старт.x + 10, y: 120 } : { x: старт.x - 6, y: 132 };
    if (т < 500) { п.x = лерп(старт.x + 50, старт.x, плавно(т / 500)); п.y = лерп(старт.y + 30, старт.y, плавно(т / 500)); п.вниз = false; п.след = []; }
    else if (т < 600 + свайп) {
      const k = резко ? (т - 600) / свайп : плавно((т - 600) / свайп);
      п.вниз = т >= 600; п.x = лерп(старт.x, конец.x, k); п.y = лерп(старт.y, конец.y, k);
      if (т >= 600) { п.след.push([п.x, п.y]); if (п.след.length > 14) п.след.shift(); }
      if (d && т >= 600) { d.где = "палец"; d.x = п.x; d.y = п.y; }
    } else {
      if (d && d.где === "палец") {
        const v = резко ? { x: 60, y: -1700 } : { x: -40, y: -320 };
        с.ярлык = бросить(d, п.x, п.y, v.x, v.y) ? "резко" : "медленно";
      }
      п.вниз = false; п.след = п.след.slice(1);
      if (т > 600 + свайп + 500) п.виден = false;
    }
    return;
  }
  // шаг 4: тап по черепу — кость в руку, бросок заново
  const череп = с.кости[1];
  п.x = лерп(W / 2 + 60, череп.x, плавно(t / 700)); п.y = лерп(СТОЛ + 20, череп.y + 6, плавно(t / 700)); п.след = [];
  п.вниз = t > 750 && t < 950;
  if (было(800)) перебросить(с, 1);
  if (t > 1300) п.виден = false;
  if (было(1700)) { const d = с.кости[1]; бросить(d, ЛОТОК(1).x, СТОЛ - 20, 20, -330); d.знач = 6; }
}
function тапКарты(с: Сцена, i: number) {
  if (с.летитИзКарты) return;
  с.тапКарты = i;
  с.летитИзКарты = { i, к: с.кости.length % 4, т0: с.т };
}
function перебросить(с: Сцена, i: number) {
  const d = с.кости[i];
  if (!d || d.где !== "стол" || d.летит || с.перебросов <= 0) return;
  с.перебросов--; d.свет = true;
  setTimeout(() => { d.где = "рука"; d.свет = false; const м = ЛОТОК(1); d.x = м.x; d.y = м.y; d.h = 0; }, 350);
}

// ---------- Отрисовка кости ----------
// 3D-стол: кость — кадры настоящей 3D-кости (спрайт), без CSS-кубика из 6 граней (тот тормозит)
let спрайтыОбучения: Record<string, string> | null = null;
function Кость({ d }: { d: ДК }) {
  const грани = useRef<(HTMLDivElement | null)[]>([]);
  const спрайт = спрайтыОбучения?.[d.м];
  useLayoutEffect(() => {
    if (спрайт) return;
    тени(d.rx, d.ry, d.rz).forEach((т, j) => грани.current[j]?.style.setProperty("--shade", т.toFixed(2)));
  });
  const подъём = d.где === "палец" ? 14 : d.h, масштаб = 1 + подъём / 220;
  const тень = <div className="dob-shadow" style={{ transform: `translate(${d.x - S / 2}px, ${d.y - S / 2 + 4}px) scale(${1 - Math.min(0.5, подъём / 160)})`, opacity: d.где === "палец" ? 0.25 : 0.5 }} />;
  if (спрайт) {
    const s = S * 1.5;
    return <>{тень}<КадрСпрайта src={спрайт} s={s} кадр={d.летит || d.где === "палец" ? ((d.rx + d.ry * 0.6) / 360) * 96 : 0 /* лежит или ждёт — кадр, где кость стоит ровно */} className={d.свет ? "dob-glow" : ""}
      style={{ position: "absolute", left: 0, top: 0, transform: `translate3d(${d.x - s / 2}px, ${d.y - s / 2 - подъём * 0.7}px, 0) scale(${масштаб})${d.летит ? ` rotateZ(${d.rz * 0.3}deg)` : ""}` }} /></>;
  }
  return (
    <>
      {тень}
      <Кубик м={d.м} s={S} className={d.свет ? "dob-glow" : ""} refГрани={(j, эл) => { грани.current[j] = эл; }}
        style={{ transform: `translate3d(${d.x - S / 2}px, ${d.y - S / 2 - подъём * 0.7}px, 0) scale(${масштаб}) rotateZ(${d.rz}deg) rotateX(${d.rx}deg) rotateY(${d.ry}deg)` }} />
    </>
  );
}
const КАРТЫ: Материал[] = ["wood", "gold", "emerald"];

/** Физика мелкими шагами — быстрая кость не проскакивает сквозь другую. */
function шагиФизики(с: Сцена, dt: number) {
  const n = Math.max(1, Math.ceil(dt / 0.006));
  for (let i = 0; i < n; i++) шагФизики(с, dt / n);
}

export default function ОбучениеКостей({ спокойно, спрайты = null, onГотово, onПравила }: { спокойно: boolean; спрайты?: Record<string, string> | null; onГотово: () => void; onПравила: () => void }) {
  спрайтыОбучения = спрайты;
  const [шаг, setШаг] = useState(0);
  const сц = useRef<Сцена>(новаяСцена(0));
  const [, обновить] = useReducer((x: number) => x + 1, 0);
  const сам = useRef(0); // пока игрок пробует сам — показ на паузе (до этого времени сцены)
  const указ = useRef<{ id: number; d: ДК; точки: { x: number; y: number; t: number }[] } | null>(null);
  const сцена = useRef<HTMLDivElement>(null);
  const масштаб = Math.min(1, (Math.min(window.innerWidth, 420) - 40) / W);

  useEffect(() => {
    сц.current = новаяСцена(шаг); сам.current = 0;
    let кадр = 0, прошлый = performance.now(), начало = прошлый, прошлоеT = -1;
    const тихо = меньшеДвижения();
    const цикл = (тек: number) => {
      const dt = Math.min(0.033, (тек - прошлый) / 1000); прошлый = тек;
      const с = сц.current; с.т = тек;
      if (сам.current < тек) {
        const t = (тек - начало) % ПЕРИОД[шаг];
        if (t < прошлоеT) { // новый круг показа
          if (шаг === 0) { с.карты++; if (с.кости.length >= 4) с.кости = []; }
          if (шаг === 1) Object.assign(с, { кости: новаяСцена(1).кости, ярлык: "" });
          if (шаг === 3) Object.assign(с, новаяСцена(3));
        }
        if (!тихо || t < 50) показ(шаг, с, t, прошлоеT);
        прошлоеT = t;
      } else { с.палец.виден = false; начало = тек; прошлоеT = -1; }
      // полёт кости из карты в руку
      const л = с.летитИзКарты;
      if (л && тек - л.т0 > 520) {
        const м = ЛОТОК(л.к); с.кости.push(кость(КАРТЫ[л.i], м.x, м.y, [2, 3, 4, 5, 6][л.к], "рука")); с.летитИзКарты = null; с.тапКарты = -1;
      }
      шагиФизики(с, dt);
      обновить();
      кадр = requestAnimationFrame(цикл);
    };
    кадр = requestAnimationFrame(цикл);
    return () => cancelAnimationFrame(кадр);
  }, [шаг]);

  // ---------- Игрок пробует сам ----------
  const точка = (e: { clientX: number; clientY: number }) => {
    const r = сцена.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / масштаб, y: (e.clientY - r.top) / масштаб };
  };
  const вниз = (e: React.PointerEvent) => {
    const с = сц.current, p = точка(e);
    сам.current = performance.now() + 2600;
    if (шаг === 0) { // тап по карте
      const i = КАРТЫ.findIndex((_, k) => Math.abs(p.x - (W / 2 + (k - 1) * 84)) < 36 && Math.abs(p.y - 70) < 46);
      if (i >= 0) { if (с.кости.length >= 4) с.кости = []; тапКарты(с, i); хаптик("medium"); }
      return;
    }
    if (шаг === 3) { // тап по кости на столе — переброс
      const i = с.кости.findIndex((d) => d.где === "стол" && Math.hypot(d.x - p.x, d.y - p.y) < S * 0.9);
      if (i >= 0) { перебросить(с, i); хаптик("medium"); setTimeout(() => { const d = с.кости[i]; if (d.где === "рука") { бросить(d, ЛОТОК(1).x, СТОЛ - 20, 10, -330); } }, 900); }
      return;
    }
    // шаги 2–3: взять кость снизу (ближайшую в руке)
    if (p.y < СТОЛ - 10) return;
    let d = с.кости.find((к) => к.где === "рука");
    if (!d) { // всё брошено — новая кость в руку
      Object.assign(с, { кости: новаяСцена(шаг).кости, ярлык: "" }); d = с.кости.find((к) => к.где === "рука");
    }
    if (!d) return;
    d.где = "палец"; d.x = p.x; d.y = p.y; хаптик("light");
    указ.current = { id: e.pointerId, d, точки: [{ ...p, t: performance.now() }] };
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* синтетическое касание */ }
  };
  const двиг = (e: React.PointerEvent) => {
    const у = указ.current; if (!у || у.id !== e.pointerId) return;
    const p = точка(e); у.d.x = p.x; у.d.y = Math.max(20, p.y);
    у.точки.push({ ...p, t: performance.now() }); if (у.точки.length > 8) у.точки.shift();
    сам.current = performance.now() + 2600;
  };
  const вверх = (e: React.PointerEvent) => {
    const у = указ.current; if (!у || у.id !== e.pointerId) return;
    указ.current = null;
    const тек = performance.now(), свежие = у.точки.filter((т) => тек - т.t < 120), а = свежие[0] ?? у.точки[0], б = у.точки[у.точки.length - 1];
    const dt = Math.max(0.016, (б.t - а.t) / 1000), vx = (б.x - а.x) / dt, vy = (б.y - а.y) / dt;
    if (vy > -60 || (б.y > СТОЛ + 10 && vy > -300)) { // не бросили — кость обратно в руку
      const м = ЛОТОК(1); у.d.где = "рука"; у.d.x = м.x; у.d.y = м.y; return;
    }
    const резко = бросить(у.d, б.x, б.y, vx, vy);
    сц.current.ярлык = резко ? "резко" : "медленно"; хаптик(резко ? "heavy" : "light");
    сам.current = тек + 2600;
  };

  const готово = () => { отметить(); onГотово(); };
  const с = сц.current, п = с.палец, т = ТО.шаги[шаг];
  const л = с.летитИзКарты, лк = л ? Math.min(1, (с.т - л.т0) / 520) : 0;

  return (
    <div className={`dob fixed inset-0 z-[90] flex flex-col items-center justify-center px-5 ${спокойно ? "dob-calm" : ""}`}>
      <div className="dob-card w-full max-w-sm">
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5">{ТО.шаги.map((_, i) => <i key={i} className={`dob-dot ${i === шаг ? "on" : i < шаг ? "done" : ""}`} />)}</div>
          <button onClick={готово} className="dob-skip">{ТО.пропустить}</button>
        </div>
        <div className="mt-3 text-[11px] font-black uppercase tracking-[.14em] opacity-60">{ТО.шагИз(шаг + 1, ТО.шаги.length)}</div>
        <div className="mt-0.5 text-xl font-black leading-tight">{т.заголовок}</div>
        <p className="mt-1.5 min-h-[54px] text-[13px] leading-snug opacity-80">{т.текст}</p>

        <div className="dob-stage-wrap mt-3" style={{ height: H * масштаб }}>
          <div ref={сцена} className="dob-stage" style={{ width: W, height: H, transform: `scale(${масштаб})` }}
            onPointerDown={вниз} onPointerMove={двиг} onPointerUp={вверх} onPointerCancel={вверх}>
            <div className="dob-table" style={{ height: СТОЛ }} />
            <div className="dob-tray" style={{ top: СТОЛ + 10 }}>{шаг > 0 && шаг < 3 && <span>{ТО.рука}</span>}</div>
            {шаг === 0 && КАРТЫ.map((м, i) => (
              <div key={м} className={`dob-mcard dob-mcard-${м} ${с.тапКарты === i ? "tap" : ""}`} style={{ left: W / 2 + (i - 1) * 84 - 34, top: 70 - 44 }}>
                {спрайты?.[м] ? <КадрСпрайта src={спрайты[м]} s={34} кадр={0} /> : <Кубик м={м} s={26} className="dob-mcube" />}
                <span>{Т.кости.материалы[м].название}</span>
              </div>
            ))}
            {шаг === 0 && Array.from({ length: 4 }, (_, i) => <i key={i} className="dob-slot" style={{ left: ЛОТОК(i).x - S / 2, top: ЛОТОК(i).y - S / 2 }} />)}
            {с.кости.map((d, i) => <Кость key={i} d={d} />)}
            {л && (() => { // кость летит из карты в руку дугой
              const из = { x: W / 2 + (л.i - 1) * 84, y: 64 }, в = ЛОТОК(л.к), k = плавно(лк);
              const d = кость(КАРТЫ[л.i], лерп(из.x, в.x, k), лерп(из.y, в.y, k), 5, "стол");
              d.h = Math.sin(Math.PI * k) * 50; d.rx = k * 540; d.ry = k * 360; d.летит = k < 1;
              return <Кость d={d} />;
            })()}
            {шаг === 3 && <div className="dob-sum">{ТО.перебросов(с.перебросов)}</div>}
            {с.ярлык && шаг === 2 && <div key={с.ярлык + с.кости.length} className={`dob-label ${с.ярлык === "резко" ? "fast" : ""}`}>{с.ярлык === "резко" ? ТО.резко : ТО.медленно}</div>}
            {п.след.length > 1 && (
              <svg className="dob-trail" width={W} height={H}><polyline points={п.след.map(([x, y]) => `${x},${y}`).join(" ")} /></svg>
            )}
            {п.виден && <div className={`dob-finger ${п.вниз ? "down" : ""}`} style={{ transform: `translate(${п.x - 18}px, ${п.y - 18}px)` }}><i /></div>}
          </div>
        </div>
        <div className="mt-1.5 text-center text-[11px] font-semibold opacity-50">👆 {т.попробуйте}</div>

        <div className="mt-4 flex gap-2">
          {шаг > 0 && <button onClick={() => setШаг(шаг - 1)} className="dob-back">{ТО.назад}</button>}
          {шаг < ТО.шаги.length - 1
            ? <button onClick={() => setШаг(шаг + 1)} className="dob-next flex-1">{ТО.далее}</button>
            : <button onClick={готово} className="dob-next flex-1">{ТО.начать}</button>}
        </div>
        {шаг === ТО.шаги.length - 1 && <button onClick={onПравила} className="mt-2 w-full text-center text-[12px] font-bold underline opacity-60">{ТО.правила}</button>}
      </div>
    </div>
  );
}
