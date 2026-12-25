// Кольцо вокруг экрана слота: заполняется по кругу от спинов и выигрышей.
// Заполнилось — вспыхивает, и игрок выбирает карту-усилитель.
// Рисуется на холсте: свечение размывается один раз (заготовка), а кадры анимации только открывают его вдоль контура.
// Живой SVG-фильтр размытия здесь нельзя: он пересчитывался каждый кадр заполнения, и слот дёргался на каждом спине.
import { useEffect, useRef } from "react";

const ЗАПОЛНЕНИЕ_МС = 550;
/** Плавность cubic-bezier(.2,.8,.2,1). */
function плавно(x: number) {
  let t = x;
  for (let i = 0; i < 6; i++) {
    const f = 0.6 * t * (1 - t) ** 2 + 0.6 * t * t * (1 - t) + t ** 3 - x;
    const п = 0.6 * (1 - t) ** 2 + 2.4 * t * t;
    t = Math.max(0, Math.min(1, t - f / Math.max(0.05, п)));
  }
  return 2.4 * t * (1 - t) ** 2 + 3 * t * t * (1 - t) + t ** 3;
}

/** Контур — скруглённый прямоугольник от середины верхней стороны по часовой: путь, длина и точка с направлением на расстоянии s. */
function контур(w: number, h: number, r: number, отступ: number) {
  const x0 = отступ, y0 = отступ, x1 = w - отступ, y1 = h - отступ;
  const путь = new Path2D([
    `M ${w / 2} ${y0}`, `H ${x1 - r}`, `A ${r} ${r} 0 0 1 ${x1} ${y0 + r}`,
    `V ${y1 - r}`, `A ${r} ${r} 0 0 1 ${x1 - r} ${y1}`,
    `H ${x0 + r}`, `A ${r} ${r} 0 0 1 ${x0} ${y1 - r}`,
    `V ${y0 + r}`, `A ${r} ${r} 0 0 1 ${x0 + r} ${y0}`, `Z`,
  ].join(" "));
  const г = x1 - x0 - 2 * r, в = y1 - y0 - 2 * r, д = (Math.PI / 2) * r;
  // [длина, начало x, y, угол движения, дуга?]
  const куски: [number, number, number, number, boolean][] = [
    [x1 - r - w / 2, w / 2, y0, 0, false], [д, x1 - r, y0 + r, -Math.PI / 2, true],
    [в, x1, y0 + r, Math.PI / 2, false], [д, x1 - r, y1 - r, 0, true],
    [г, x1 - r, y1, Math.PI, false], [д, x0 + r, y1 - r, Math.PI / 2, true],
    [в, x0, y1 - r, -Math.PI / 2, false], [д, x0 + r, y0 + r, Math.PI, true],
    [w / 2 - x0 - r, x0 + r, y0, 0, false],
  ];
  const точка = (s: number) => {
    for (let i = 0; i < куски.length; i++) {
      const [L, x, y, a, дуга] = куски[i];
      if (s > L && i < куски.length - 1) { s -= L; continue; }
      if (!дуга) return { x: x + Math.cos(a) * s, y: y + Math.sin(a) * s, угол: a };
      const у = a + s / r; // у дуги x, y — центр, a — откуда начинается
      return { x: x + Math.cos(у) * r, y: y + Math.sin(у) * r, угол: у + Math.PI / 2 };
    }
    return { x: w / 2, y: y0, угол: 0 };
  };
  return { путь, точка, длина: куски.reduce((с, к) => с + к[0], 0), x0, y0, w: x1 - x0, h: y1 - y0 };
}

const erf = (x: number) => { const t = 1 / (1 + 0.47047 * Math.abs(x)); return Math.sign(x) * (1 - (0.3480242 * t - 0.0958798 * t * t + 0.7478556 * t ** 3) * Math.exp(-x * x)); };

type Размер = { ширина: number; высота: number; радиус: number; толщина: number; делений: number };

/** Готовит заготовки и возвращает функцию «нарисовать кольцо, заполненное на p». */
function художник(c: HTMLCanvasElement, { ширина, высота, радиус, толщина: т, делений }: Размер, поле: number) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const W = Math.round((ширина + поле * 2) * dpr), H = Math.round((высота + поле * 2) * dpr);
  c.width = W; c.height = H;
  const x = c.getContext("2d")!;
  const к = контур(ширина, высота, радиус, т / 2 + 1), L = к.длина, σ = т * 0.6, край = т / 2 + σ * 3;
  const начать = (к2: CanvasRenderingContext2D) => к2.setTransform(dpr, 0, 0, dpr, поле * dpr, поле * dpr);

  // Заготовка 1: размытый контур. Рисуем тень от линии, а саму линию уводим за край холста
  const свет = document.createElement("canvas");
  свет.width = W; свет.height = H;
  const с = свет.getContext("2d")!;
  начать(с);
  const сдвиг = ширина + поле * 4;
  с.translate(-сдвиг, 0);
  с.shadowColor = "#fff"; с.shadowBlur = σ * 2 * dpr; с.shadowOffsetX = сдвиг * dpr;
  с.lineWidth = т; с.strokeStyle = "#fff";
  с.stroke(к.путь);


  const шаг = L / делений;
  // Свечение за концами линии: тот же спад, что и вбок от неё
  const конец = x.createRadialGradient(0, 0, 0, 0, 0, край);
  for (let i = 0; i <= 10; i++) {
    const r = (край * i) / 10, а = i === 10 ? 0 : 0.5 * (erf((r + т / 2) / (σ * Math.SQRT2)) - erf((r - т / 2) / (σ * Math.SQRT2)));
    конец.addColorStop(i / 10, `rgba(255,255,255,${Math.max(0, а)})`);
  }

  /** было — сколько заполнено на холсте сейчас: перерисовываем только отрезок между «было» и p, остальное не трогаем. */
  const рисовать = (p: number, было?: number) => {
    x.save();
    начать(x);
    if (было !== undefined) {
      const запас = край + т, a = Math.min(p, было) * L - запас, b = Math.max(p, было) * L + запас;
      let лево = Infinity, верх = Infinity, право = -Infinity, низ = -Infinity;
      for (let s = a; ; s += 6) {
        const т1 = к.точка((Math.min(s, b) + L) % L);
        лево = Math.min(лево, т1.x); право = Math.max(право, т1.x); верх = Math.min(верх, т1.y); низ = Math.max(низ, т1.y);
        if (s >= b) break;
      }
      // границы — по целым пикселям, иначе на стыке остаётся полупрозрачная линия
      const пкс = (v: number, к2: (n: number) => number) => к2((v + поле) * dpr) / dpr - поле;
      const л = пкс(лево - запас, Math.floor), в = пкс(верх - запас, Math.floor);
      x.beginPath(); x.rect(л, в, пкс(право + запас, Math.ceil) - л, пкс(низ + запас, Math.ceil) - в); x.clip();
    }
    x.clearRect(-поле, -поле, ширина + поле * 2, высота + поле * 2);
    if (p > 0) {
      const s = L * p;
      // свечение: открываем заготовку вдоль заполненной части
      x.strokeStyle = "#fff"; x.lineCap = "butt"; x.lineWidth = край * 2;
      x.setLineDash([s, L * 2]); x.stroke(к.путь);
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.globalCompositeOperation = "source-in";
      x.drawImage(свет, 0, 0);
      x.globalCompositeOperation = "source-over";
      if (p < 1) for (const [где, вперёд] of [[0, -1], [s, 1]] as const) {
        const { x: px, y: py, угол } = к.точка(где);
        начать(x); x.translate(px, py); x.rotate(угол);
        x.fillStyle = конец; x.fillRect(вперёд > 0 ? 0 : -край, -край, край, край * 2);
      }
      // сама линия и цвет: градиент наискосок через всё кольцо
      начать(x);
      x.lineCap = "round"; x.lineWidth = т; x.stroke(к.путь);
      x.setLineDash([]);
      x.globalCompositeOperation = "source-in";
      x.translate(к.x0, к.y0); x.scale(к.w, к.h);
      const цвет = x.createLinearGradient(0, 0, 1, 1);
      цвет.addColorStop(0, "#ffe066"); цвет.addColorStop(0.5, "#ff9f1c"); цвет.addColorStop(1, "#ff3d6e");
      x.fillStyle = цвет; x.fillRect(-1, -1, 3, 3);
      начать(x);
    }
    // дорожка — под заливкой, разрезы — поверх: кольцо выглядит «кусочками»
    x.lineCap = "butt";
    x.globalCompositeOperation = "destination-over";
    x.strokeStyle = "rgba(255,255,255,0.13)"; x.lineWidth = т; x.setLineDash([шаг * 0.78, шаг * 0.22]); x.stroke(к.путь);
    x.globalCompositeOperation = "source-over";
    x.strokeStyle = "rgba(20,10,10,0.55)"; x.lineWidth = т + 1; x.setLineDash([0, шаг * 0.78, шаг * 0.22, 0]); x.stroke(к.путь);
    x.restore();
  };
  return { рисовать, точка: (p: number) => к.точка(L * p) };
}

function Кольцо({ p, искра, класс, ...р }: Размер & { p: number; искра: boolean; класс: string }) {
  const холст = useRef<HTMLCanvasElement>(null);
  const голова = useRef<HTMLDivElement>(null);
  const кисть = useRef<ReturnType<typeof художник>>();
  const сейчас = useRef(p);
  const { ширина, высота, радиус, толщина, делений } = р;
  const поле = Math.ceil(толщина * 2.5) + 2;
  const вКадре = (v: number, целиком = false) => {
    кисть.current?.рисовать(v, целиком ? undefined : сейчас.current);
    сейчас.current = v;
    const т = кисть.current?.точка(v);
    if (т && голова.current) голова.current.style.transform = `translate(${т.x}px, ${т.y}px)`;
  };
  useEffect(() => {
    if (!холст.current) return;
    кисть.current = художник(холст.current, { ширина, высота, радиус, толщина, делений }, поле);
    вКадре(сейчас.current, true);
  }, [ширина, высота, радиус, толщина, делений]);
  useEffect(() => {
    const от = сейчас.current;
    if (от === p) return;
    if (p <= 0) { вКадре(0, true); return; }
    let raf = 0, старт = 0;
    const кадр = (t: number) => {
      старт ||= t;
      const д = Math.min(1, (t - старт) / ЗАПОЛНЕНИЕ_МС);
      вКадре(от + (p - от) * плавно(д));
      if (д < 1) raf = requestAnimationFrame(кадр);
    };
    raf = requestAnimationFrame(кадр);
    return () => cancelAnimationFrame(raf);
  }, [p]);
  const d = толщина * 1.8;
  return (
    <>
      <canvas ref={холст} aria-hidden className={`pointer-events-none absolute max-w-none ${класс}`}
        style={{ left: -поле, top: -поле, width: ширина + поле * 2, height: высота + поле * 2 }} />
      {/* Искра на конце заполненной части */}
      <div ref={голова} aria-hidden className="ring-head pointer-events-none absolute left-0 top-0"
        style={{ width: d, height: d, margin: -d / 2, opacity: искра ? 1 : 0 }} />
    </>
  );
}

export default function BoostRing({ доля, полное, ...размер }: Размер & { доля: number; полное: boolean }) {
  const p = Math.max(0, Math.min(1, доля));
  // Заполнено — пульсирует: поверх обычного кольца проявляется копия с ярким свечением (меняется только прозрачность)
  return (
    <>
      <Кольцо p={p} искра={p > 0 && !полное} класс={полное ? "ring-base" : ""} {...размер} />
      {полное && <Кольцо p={p} искра={false} класс="ring-full" {...размер} />}
    </>
  );
}
