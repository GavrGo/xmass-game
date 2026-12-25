import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { АВТОМАТ, СЛОТ, СНЕГ_СЛОТА } from "../config";
import { меньшеДвижения } from "../lib/juice";
import type { СнегКнопки } from "./SpinButton";

// Зимний слот на главном экране (с начала Рождественской ярмарки и навсегда — зимнийСлот в lib/events.ts): снег падает, копится на крышке автомата, на столе вокруг кнопки, на её ободке и на самой кнопке;
// нажатие Spin сдувает снег с кнопки. В автоспине кнопка зажата — сдувает один раз, дальше снег на ней копится снова.
// Кнопка светит красным: чистая — мягким ореолом, засыпанная — лучами из проталин. Плюс изморозь на стекле и гирлянда по корпусу. Числа — СНЕГ_СЛОТА в config.ts.
//
// Чтобы не грузить телефон: никаких отдельных элементов на снежинку. Холсты:
//   живой   — летящие снежинки и мерцание лампочек, СНЕГ_СЛОТА.кадров кадров в секунду (вихрь от кнопки — без ограничения);
//   корпус  — провод, лампочки и лежащий снег: перерисовывается, только когда снега прибавилось, не чаще 4 раз в секунду;
//   кнопка  — снег на кнопке (лежит внутри красной части и едет вместе с ней), ободок (сзади и спереди красной части);
//   свет    — ореол и лучи: маленький холст, пересчитывается вместе со снегом на кнопке, дышит через CSS (.spin-light);
//   стекло  — изморозь, рисуется один раз.
// Все координаты — в «единицах рисунка» автомата (АВТОМАТ), e — сколько пикселей в единице.

type Снежинка = { x: number; y: number; y0: number; снос: number; фаза: number; мах: number; v: number; р: number; вид: number; куда: "крышка" | "стол" | "кнопка" | "ободок" | null; tx: number; ty: number };
type Искра = { x: number; y: number; vx: number; vy: number; р: number; ж: number; срок: number };

const сл = (а: number, б: number) => а + Math.random() * (б - а);
const смесь = (а: number, б: number, t: number) => а + (б - а) * t;
const ЛАМПЫ = ["#ff4b3e", "#ffc83d", "#3ddc84", "#4aa8ff"];
const КНОПКА = { x: АВТОМАТ.кнопка.x + АВТОМАТ.кнопка.красная.x, y: АВТОМАТ.кнопка.y + АВТОМАТ.кнопка.красная.y };
const РАМКА = { x: АВТОМАТ.кнопка.x, y: АВТОМАТ.кнопка.y, поле: 12, перед: АВТОМАТ.кнопка.рамка.y }; // ободок: координаты рамки кнопки
const СВЕТ = { x0: -170, x1: 488, y0: -250, y1: 270, шаг: 3, cx: 159, cy: 250 }; // холст света в единицах красной части; cx, cy — откуда расходятся лучи
const ПОЛЕ_КНОПКИ = { x: 14, y: 24 }; // запас холста кнопки вокруг красной части

// ---------- Сколько снега уже лежит: живёт, пока открыта игра, — вернулся на главный, а сугробы на месте ----------
const КОЛОНОК = 96;
const КРЫШКА = { x0: 84, x1: 806, y: 14, макс: 24 };
const шум = Array.from({ length: КОЛОНОК }, (_, i) => 0.5 + 0.28 * Math.sin(i * 0.37 + 1) + 0.22 * Math.sin(i * 0.91 + 4));
const пределКолонки = (i: number) => {
  const край = Math.min(i, КОЛОНОК - 1 - i) / 9;
  return КРЫШКА.макс * Math.min(1, Math.sin(Math.min(1, край) * Math.PI / 2)) * (0.62 + 0.38 * шум[i]);
};

/**
 * Сугроб на плоскости (стол, кнопка): карта высот с шагом ШАГ единиц. Снежинка добавляет мягкий бугорок,
 * рисуется с бликами и тенями от перепада высот — получается гладкий пухлый снег. Клеток мало, пересчёт — доли миллисекунды.
 */
const ШАГ = 3;
class Сугроб {
  кол: number; ряд: number; h: Float32Array; форма: Float32Array; холст: HTMLCanvasElement | null = null; тень: HTMLCanvasElement | null = null; упало = 0;
  constructor(public x0: number, public y0: number, w: number, в: number, внутри: (x: number, y: number) => number) {
    this.кол = Math.ceil(w / ШАГ); this.ряд = Math.ceil(в / ШАГ);
    this.h = new Float32Array(this.кол * this.ряд);
    this.форма = Float32Array.from({ length: this.h.length }, (_, i) => внутри(x0 + (i % this.кол) * ШАГ, y0 + Math.floor(i / this.кол) * ШАГ));
  }
  добавить(x: number, y: number, r: number, сила: number) {
    const cx = (x - this.x0) / ШАГ, cy = (y - this.y0) / ШАГ, rx = r / ШАГ, ry = rx * 0.55; // поверхность видна под углом — бугорок приплюснут
    for (let j = Math.max(0, Math.floor(cy - ry * 2)); j <= Math.min(this.ряд - 1, cy + ry * 2); j++) for (let i = Math.max(0, Math.floor(cx - rx * 2)); i <= Math.min(this.кол - 1, cx + rx * 2); i++) {
      const к = j * this.кол + i, д = ((i - cx) / rx) ** 2 + ((j - cy) / ry) ** 2;
      this.h[к] = Math.min(1, this.h[к] + сила * Math.exp(-д * 1.6));
    }
    this.упало++;
  }
  стереть() { this.h.fill(0); this.упало = 0; }
  /** Случайная точка, где лежит снег. */
  точка(): [number, number] {
    let к = 0;
    for (let п = 0; п < 30; п++) { к = Math.floor(Math.random() * this.h.length); if (this.h[к] * this.форма[к] > 0.3) break; }
    return [this.x0 + (к % this.кол) * ШАГ, this.y0 + Math.floor(к / this.кол) * ШАГ];
  }
  /** Насколько снег непрозрачен при такой высоте. */
  static густо(v: number) { const a = Math.min(1, Math.max(0, (v - 0.1) / 0.2)); return a * a * (3 - 2 * a); }
  /** тепло 0…1 — снег подсвечен снизу красной кнопкой: где он тонкий, там светится. */
  нарисовать(тепло = 0): HTMLCanvasElement {
    const { кол, ряд, h, форма } = this;
    const c = this.холст ?? (this.холст = холст(кол, ряд)), x = c.getContext("2d")!, д = x.createImageData(кол, ряд), п = д.data;
    const в = (i: number, j: number) => { const к = Math.min(ряд - 1, Math.max(0, j)) * кол + Math.min(кол - 1, Math.max(0, i)); return h[к] * форма[к]; };
    // мелкие волны, чтобы полный сугроб не был плоским белым пятном
    const волны = (i: number, j: number) => 0.09 * (Math.sin(i * 0.31 + j * 0.23) + Math.sin(i * 0.12 - j * 0.47 + 2));
    for (let j = 0; j < ряд; j++) for (let i = 0; i < кол; i++) {
      const v = в(i, j), a = Сугроб.густо(v);
      if (a <= 0) continue;
      // свет сверху слева: склон к свету белее, от света — голубая тень
      const свет = Math.min(1, Math.max(0, 0.78 + (в(i, j + 1) - в(i, j - 2)) * 0.75 + (в(i + 1, j) - в(i - 1, j)) * 0.35 + (v - 0.6) * 0.3 + волны(i, j) * v));
      const к = (j * кол + i) * 4, ж = тепло * Math.max(0, 1 - v * 1.7);
      п[к] = смесь(150 + 105 * свет, 255, ж); п[к + 1] = смесь(180 + 75 * свет, 128, ж); п[к + 2] = смесь(214 + 41 * свет, 84, ж); п[к + 3] = 255 * a;
    }
    x.putImageData(д, 0, 0);
    return c;
  }
}
function холст(w: number, h: number) { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; }
/** 1 внутри трапеции, 0 снаружи; край мягкий и чуть неровный. */
const трапеция = (y1: number, y2: number, л1: number, л2: number, п1: number, п2: number, угол: number, мягко: number) => (x: number, y: number) => {
  const t = (y - y1) / (y2 - y1), неровно = 2.4 * Math.sin(x * 0.11) + 1.8 * Math.sin(x * 0.047 + y * 0.09);
  const д = Math.min(x - смесь(л1, л2, t), смесь(п1, п2, t) - x) + неровно * 0.6, дв = Math.min(y - y1, y2 - y) + неровно;
  const край = д < угол && дв < угол ? угол - Math.hypot(угол - д, угол - дв) : Math.min(д, дв);
  return Math.min(1, Math.max(0, край / мягко));
};

const лицоКнопки = трапеция(-2, 130, 50, 15, 268, 303, 24, 9);
const ободокСнаружи = трапеция(15, 174, 75, 22, 343, 398, 24, 6), ободокВнутри = трапеция(24, 151, 102, 53, 316, 365, 24, 6);

const снег = {
  крышка: Float32Array.from({ length: КОЛОНОК }, (_, i) => пределКолонки(i) * 0.3),
  стол: new Сугроб(АВТОМАТ.сдвигСлева, 756, АВТОМАТ.видимаяШирина, 246, трапеция(766, 988, 74, 40, 816, 850, 10, 16)),
  ободок: new Сугроб(-РАМКА.поле, 0, АВТОМАТ.кнопка.w + РАМКА.поле * 2, 190, (x, y) => ободокСнаружи(x, y) * (1 - ободокВнутри(x, y))),
  кнопка: new Сугроб(-ПОЛЕ_КНОПКИ.x, -ПОЛЕ_КНОПКИ.y, АВТОМАТ.кнопка.красная.w + ПОЛЕ_КНОПКИ.x * 2, 164, лицоКнопки),
};
const лицо = снег.кнопка.форма.slice(); // красная поверхность без проталин
/** Проталины: несколько щёлочек, где снег на тёплой кнопке не держится. После каждого спина — в новых местах. */
function новыеПроталины() {
  const с = снег.кнопка, n = СНЕГ_СЛОТА.проталин;
  const щели = Array.from({ length: n }, (_, i) => ({ x: 48 + ((i + сл(0.15, 0.85)) / n) * 222, y: сл(24, 98), a: сл(13, 24), b: сл(7, 11), у: сл(-0.5, 0.5), ф: сл(0, 6) }));
  for (let к = 0; к < лицо.length; к++) {
    if (!лицо[к]) continue;
    const x = с.x0 + (к % с.кол) * ШАГ, y = с.y0 + Math.floor(к / с.кол) * ШАГ;
    let д = 9;
    for (const щ of щели) {
      const dx = x - щ.x, dy = y - щ.y, u = dx * Math.cos(щ.у) + dy * Math.sin(щ.у), v = dy * Math.cos(щ.у) - dx * Math.sin(щ.у);
      д = Math.min(д, Math.hypot(u / щ.a, v / щ.b) + 0.16 * Math.sin(Math.atan2(v, u) * 3 + щ.ф));
    }
    с.форма[к] = лицо[к] * Math.min(1, Math.max(0, (д - 0.6) / 1.1));
  }
}
новыеПроталины();

const точкаСтола = (): [number, number] => {
  for (;;) {
    const t = Math.random(), y = 772 + t * 206, x = сл(смесь(80, 46, t), смесь(810, 844, t));
    if (x > 270 && x < 622 && y > 790) continue; // под кнопкой снега не видно
    return [x, y];
  }
};
const точкаКнопки = (): [number, number] => { const t = Math.random(); return [сл(смесь(56, 24, t), смесь(262, 294, t)), смесь(4, 122, t)]; };
const наСтол = (x: number, y: number) => снег.стол.добавить(x, y, смесь(20, 32, (y - 772) / 206) * сл(0.8, 1.25), сл(0.35, 0.6));
const точкаОбодка = (): [number, number] => {
  for (;;) { const x = сл(20, 402), y = сл(14, 174); if (ободокСнаружи(x, y) * (1 - ободокВнутри(x, y)) > 0.5) return [x, y]; }
};
const наОбодок = (x: number, y: number) => снег.ободок.добавить(x, y, сл(12, 19), сл(0.35, 0.6));
const наКнопку = (x: number, y: number) => снег.кнопка.добавить(x, y, сл(16, 26), сл(0.35, 0.6));
// немного снега лежит сразу: намело к задней стенке и в углы
for (let x = 70; x < 825; x += 9) if (Math.random() < 0.85) наСтол(x, 774 + сл(0, 14) + 20 * Math.max(0, Math.abs(x - 445) / 370 - 0.5));
снег.стол.упало = 0;

function наКрышку(x: number) {
  const к = Math.round(((x - КРЫШКА.x0) / (КРЫШКА.x1 - КРЫШКА.x0)) * (КОЛОНОК - 1));
  for (let i = к - 6; i <= к + 6; i++) {
    if (i < 0 || i >= КОЛОНОК) continue;
    снег.крышка[i] = Math.min(пределКолонки(i), снег.крышка[i] + СНЕГ_СЛОТА.приростКрышки * Math.exp(-((i - к) ** 2) / 14));
  }
}
const высотаКрышки = (x: number) => снег.крышка[Math.min(КОЛОНОК - 1, Math.max(0, Math.round(((x - КРЫШКА.x0) / (КРЫШКА.x1 - КРЫШКА.x0)) * (КОЛОНОК - 1))))];
/** Верх корпуса: ровный, по краям скруглён. */
const верхКорпуса = (x: number) => {
  const д = Math.min(x - 78, 812 - x);
  return д >= 56 ? КРЫШКА.y : КРЫШКА.y + 46 * (1 - Math.sqrt(Math.max(0, 1 - (1 - Math.max(0, д) / 56) ** 2)));
};

// ---------- Гирлянда: по красному канту корпуса, сверху — небольшими волнами ----------
const КАНТ: [number, number][] = [[40, 896], [50, 846], [66, 772], [70, 736], [75, 520], [79, 300], [82, 100], [90, 62], [112, 38]];
const путьГирлянды: [number, number][] = (() => {
  const п: [number, number][] = [];
  const бок = (точки: [number, number][], знак: number) => {
    let д = 0;
    for (let i = 1; i < точки.length; i++) {
      const [x1, y1] = точки[i - 1], [x2, y2] = точки[i], длина = Math.hypot(x2 - x1, y2 - y1), шагов = Math.max(1, Math.round(длина / 8));
      for (let k = 0; k < шагов; k++) { п.push([смесь(x1, x2, k / шагов) + знак * Math.sin((д + (длина * k) / шагов) / 23) * 6, смесь(y1, y2, k / шагов)]); }
      д += длина;
    }
  };
  бок(КАНТ, 1);
  for (let x = 112; x <= 778; x += 6) п.push([x, 38 + 15 * Math.abs(Math.sin(((x - 112) / 666) * Math.PI * 7))]);
  бок([...КАНТ].reverse().map(([x, y]) => [890 - x, y] as [number, number]), 1);
  return п;
})();
const лампы: { x: number; y: number; ц: number }[] = (() => {
  const л: { x: number; y: number; ц: number }[] = [];
  let д = 24;
  for (let i = 1; i < путьГирлянды.length; i++) {
    const [x1, y1] = путьГирлянды[i - 1], [x2, y2] = путьГирлянды[i];
    д += Math.hypot(x2 - x1, y2 - y1);
    if (д >= СНЕГ_СЛОТА.шагЛамп) { д = 0; л.push({ x: x2, y: y2, ц: л.length % ЛАМПЫ.length }); }
  }
  return л;
})();

// ---------- Готовые картинки (рисуем один раз) ----------
let спрайты: { точка: HTMLCanvasElement; звезда: HTMLCanvasElement; свет: HTMLCanvasElement[] } | null = null;
function картинки() {
  if (спрайты) return спрайты;
  const пятно = (р: number, стопы: [number, string][]) => {
    const c = холст(р, р), x = c.getContext("2d")!, г = x.createRadialGradient(р / 2, р / 2, 0, р / 2, р / 2, р / 2);
    стопы.forEach(([a, ц]) => г.addColorStop(a, ц)); x.fillStyle = г; x.fillRect(0, 0, р, р); return c;
  };
  const звезда = холст(48, 48), з = звезда.getContext("2d")!;
  з.translate(24, 24); з.strokeStyle = "#fff"; з.lineCap = "round"; з.lineWidth = 2.6;
  for (let i = 0; i < 6; i++) { з.rotate(Math.PI / 3); з.beginPath(); з.moveTo(0, 0); з.lineTo(0, 20); з.moveTo(0, 12); з.lineTo(6, 18); з.moveTo(0, 12); з.lineTo(-6, 18); з.stroke(); }
  спрайты = {
    точка: пятно(32, [[0, "rgba(255,255,255,1)"], [0.45, "rgba(255,255,255,.95)"], [1, "rgba(255,255,255,0)"]]),
    звезда,
    свет: ЛАМПЫ.map((ц) => пятно(64, [[0, "#ffffff"], [0.12, ц], [0.3, ц + "88"], [1, ц + "00"]])),
  };
  return спрайты;
}
/** Пласт снега с толщиной: снизу голубая тень-бок, сверху сам снег, приподнятый на «толщину». */
function пласт(c: CanvasRenderingContext2D, с: Сугроб, x: number, y: number, толщина: number, бок = "#7f9fc2", тепло = 0) {
  const к = с.нарисовать(тепло), w = с.кол * ШАГ, h = с.ряд * ШАГ;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
  const тень = с.тень ?? (с.тень = холст(с.кол, с.ряд)), т = тень.getContext("2d")!;
  т.globalCompositeOperation = "copy"; т.drawImage(к, 0, 0); т.globalCompositeOperation = "source-in"; т.fillStyle = бок; т.fillRect(0, 0, с.кол, с.ряд);
  c.drawImage(тень, x, y, w, h);
  c.drawImage(к, x, y - толщина, w, h);
}

// ---------- Свет красной кнопки ----------
let маска: HTMLCanvasElement | null = null;
/**
 * Свет идёт только оттуда, где кнопка не закрыта снегом: открытые места «вытягиваются» вверх и в стороны от точки под кнопкой.
 * Чистая кнопка даёт мягкое зарево, засыпанная — отдельные лучи из проталин.
 */
function рисоватьСвет(х: HTMLCanvasElement) {
  const с = снег.кнопка, c = х.getContext("2d")!, q = 1 / СВЕТ.шаг, св = СНЕГ_СЛОТА.свет;
  маска ??= холст(с.кол, с.ряд);
  const мx = маска.getContext("2d")!, д = мx.createImageData(с.кол, с.ряд);
  let открыто = 0, всего = 0;
  for (let к = 0; к < лицо.length; к++) {
    const о = лицо[к] * (1 - Сугроб.густо(с.h[к] * с.форма[к]));
    всего += лицо[к]; открыто += о;
    д.data[к * 4] = д.data[к * 4 + 1] = д.data[к * 4 + 2] = 255; д.data[к * 4 + 3] = 255 * о;
  }
  мx.putImageData(д, 0, 0);
  const доля = открыто / всего; // 1 — кнопка чистая
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-over"; c.globalAlpha = 1; c.clearRect(0, 0, х.width, х.height);
  c.setTransform(q, 0, 0, q, -СВЕТ.x0 * q, -СВЕТ.y0 * q);
  // лучи: много полупрозрачных копий, каждая чуть крупнее и слабее
  c.globalCompositeOperation = "lighter";
  const N = 40, сила = смесь(св.засыпана, св.открыта, Math.min(1, доля * 1.6));
  for (let i = 0; i < N; i++) {
    const s = 1 + i * 0.034;
    c.globalAlpha = сила * (1 - i / N) ** 1.4;
    c.drawImage(маска, СВЕТ.cx + (с.x0 - СВЕТ.cx) * s, СВЕТ.cy + (с.y0 - СВЕТ.cy) * s, с.кол * ШАГ * s, с.ряд * ШАГ * s);
  }
  // сама чистая поверхность не выцветает — надпись читается
  c.globalCompositeOperation = "destination-out"; c.globalAlpha = 0.85 * доля;
  c.drawImage(маска, с.x0, с.y0, с.кол * ШАГ, с.ряд * ШАГ);
  c.globalCompositeOperation = "source-in"; c.globalAlpha = 1;
  const г = c.createRadialGradient(СВЕТ.cx, СВЕТ.cy, 110, СВЕТ.cx, СВЕТ.cy, 470);
  г.addColorStop(0, "#ffd29a"); г.addColorStop(0.35, "#ff8a50"); г.addColorStop(1, "#ff3a24");
  c.fillStyle = г; c.fillRect(СВЕТ.x0, СВЕТ.y0, СВЕТ.x1 - СВЕТ.x0, СВЕТ.y1 - СВЕТ.y0);
  // ореол вокруг кнопки: на ободке, на снегу и на столе
  c.globalCompositeOperation = "lighter";
  c.translate(СВЕТ.cx, 74); c.scale(1, 0.6);
  const о = c.createRadialGradient(0, 0, 0, 0, 0, 312), a = св.ореол * (0.3 + 0.7 * доля);
  о.addColorStop(0, "rgba(255,70,36,0)"); о.addColorStop(0.3, "rgba(255,70,36,0)"); о.addColorStop(0.46, `rgba(255,88,40,${a})`); о.addColorStop(0.7, `rgba(255,66,32,${a * 0.4})`); о.addColorStop(1, "rgba(255,50,28,0)");
  c.fillStyle = о; c.fillRect(-312, -312, 624, 624);
  c.setTransform(q, 0, 0, q, -СВЕТ.x0 * q, -СВЕТ.y0 * q);
  c.globalCompositeOperation = "destination-out";
  const н = c.createLinearGradient(0, 90, 0, 165);
  н.addColorStop(0, "rgba(0,0,0,0)"); н.addColorStop(1, "rgba(0,0,0,.72)");
  c.fillStyle = н; c.fillRect(СВЕТ.x0, 90, СВЕТ.x1 - СВЕТ.x0, СВЕТ.y1 - 90);
}

// ---------- Корпус: провод, лампочки, снег на крышке и на столе ----------
function рисоватьКрышку(c: CanvasRenderingContext2D) {
  const x = (i: number) => КРЫШКА.x0 + (i / (КОЛОНОК - 1)) * (КРЫШКА.x1 - КРЫШКА.x0);
  const h = (i: number) => (снег.крышка[Math.max(0, i - 1)] + снег.крышка[i] * 2 + снег.крышка[Math.min(КОЛОНОК - 1, i + 1)]) / 4;
  const верх = (i: number) => верхКорпуса(x(i)) - h(i) * 0.5;
  const низ = (i: number) => верхКорпуса(x(i)) + h(i) * (0.55 + 0.75 * шум[(i * 5 + 11) % КОЛОНОК] * 0.6 + 0.35 * шум[i]);
  const г = c.createLinearGradient(0, 0, 0, КРЫШКА.y + КРЫШКА.макс * 1.2);
  г.addColorStop(0, "#ffffff"); г.addColorStop(0.5, "#eef6ff"); г.addColorStop(1, "#a9c5e0");
  c.fillStyle = г;
  c.beginPath();
  c.moveTo(x(0), верх(0));
  for (let i = 1; i < КОЛОНОК; i++) c.lineTo(x(i), верх(i));
  for (let i = КОЛОНОК - 1; i > 0; i -= 3) c.quadraticCurveTo(x(i), низ(i) + h(i) * 0.12, x(Math.max(0, i - 1.5)), низ(Math.max(0, i - 2)));
  c.closePath();
  c.fill();
}

const Снег = forwardRef<{ сдуть: () => void }, { e: number; ширина: number; крутится: boolean; авто: boolean; пауза: boolean; холстыКнопки: React.MutableRefObject<ХолстыКнопки> }>(
  function СнежныйСлот({ e, ширина, крутится, авто, пауза, холстыКнопки }, ref) {
    const живой = useRef<HTMLCanvasElement>(null);
    const корпус = useRef<HTMLCanvasElement>(null);
    const сдуть = useRef<() => void>(() => {});
    const продолжить = useRef<() => void>(() => {});
    const режим = useRef({ крутится, авто, пауза });
    режим.current = { крутится, авто, пауза };
    useImperativeHandle(ref, () => ({ сдуть: () => сдуть.current() }), []);

    useEffect(() => {
      const хЖ = живой.current, хК = корпус.current, { кнопка: хБ, ободок: хО, ободокСзади: хЗ, свет: хС } = холстыКнопки.current;
      if (!хЖ || !хК || !хБ || !хО || !хЗ || !хС) return;
      const ц = картинки(), тихо = меньшеДвижения();
      const dpr = Math.min(window.devicePixelRatio || 1, 2), dprЖ = Math.min(dpr, 1.5);
      const сдвигВерх = хЖ.parentElement!.getBoundingClientRect().top + window.scrollY; // снег летит от самого верха экрана, над автоматом
      const верх = -сдвигВерх / e, низ = window.innerHeight / e - сдвигВерх / e, видно = АВТОМАТ.видимаяШирина, x0 = АВТОМАТ.сдвигСлева;

      хЖ.style.top = `${-сдвигВерх}px`; хЖ.style.height = `${window.innerHeight}px`;
      хЖ.width = Math.round(ширина * dprЖ); хЖ.height = Math.round(window.innerHeight * dprЖ);
      const ВЫСОТА = 1006;
      хК.width = Math.round(ширина * dpr); хК.height = Math.round(ВЫСОТА * e * dpr);
      const К = АВТОМАТ.кнопка.красная, шК = К.w + ПОЛЕ_КНОПКИ.x * 2, вК = К.h + ПОЛЕ_КНОПКИ.y;
      хБ.width = Math.round(шК * e * dpr); хБ.height = Math.round(вК * e * dpr);
      for (const х of [хО, хЗ]) { х.width = Math.round((АВТОМАТ.кнопка.w + РАМКА.поле * 2) * e * dpr); х.height = Math.round(200 * e * dpr); }
      хС.width = Math.round((СВЕТ.x1 - СВЕТ.x0) / СВЕТ.шаг); хС.height = Math.round((СВЕТ.y1 - СВЕТ.y0) / СВЕТ.шаг);
      const ж = хЖ.getContext("2d")!, к = хК.getContext("2d")!, б = хБ.getContext("2d")!;
      const м = e * dpr; // пикселей холста в единице рисунка

      // провод и лампочки — один раз в отдельный холст
      const гирлянда = холст(хК.width, хК.height), гр = гирлянда.getContext("2d")!;
      гр.setTransform(м, 0, 0, м, -x0 * м, 0);
      гр.lineWidth = 3.4; гр.lineJoin = "round"; гр.strokeStyle = "#123a26";
      гр.beginPath(); путьГирлянды.forEach(([x, y], i) => (i ? гр.lineTo(x, y) : гр.moveTo(x, y))); гр.stroke();
      лампы.forEach((л) => {
        гр.fillStyle = "#0d2a1c"; гр.fillRect(л.x - 3.5, л.y - 3, 7, 7);
        гр.fillStyle = ЛАМПЫ[л.ц]; гр.beginPath(); гр.ellipse(л.x, л.y + 10, 5.6, 8, 0, 0, Math.PI * 2); гр.fill();
        гр.fillStyle = "rgba(255,255,255,.65)"; гр.beginPath(); гр.ellipse(л.x - 1.8, л.y + 7, 1.5, 2.6, 0, 0, Math.PI * 2); гр.fill();
      });

      const рисоватьКорпус = () => {
        к.setTransform(1, 0, 0, 1, 0, 0); к.clearRect(0, 0, хК.width, хК.height);
        // стол: снег темнеет к низу — там автомат уходит в тень
        к.setTransform(м, 0, 0, м, -x0 * м, 0);
        пласт(к, снег.стол, снег.стол.x0, снег.стол.y0, 2 + 4 * Math.min(1, снег.стол.упало / СНЕГ_СЛОТА.хлопьевНаСтол));
        const г = к.createLinearGradient(0, 770, 0, 1000);
        г.addColorStop(0, "rgba(26,30,54,.05)"); г.addColorStop(1, "rgba(22,24,42,.55)");
        к.globalCompositeOperation = "source-atop"; к.fillStyle = г; к.fillRect(x0, 740, видно, 270);
        к.globalCompositeOperation = "source-over";
        рисоватьКрышку(к);
        к.setTransform(1, 0, 0, 1, 0, 0); к.drawImage(гирлянда, 0, 0);
      };
      const рисоватьКнопку = () => {
        б.setTransform(1, 0, 0, 1, 0, 0); б.clearRect(0, 0, хБ.width, хБ.height);
        рисоватьСвет(хС);
        if (!снег.кнопка.упало) return;
        б.setTransform(м, 0, 0, м, ПОЛЕ_КНОПКИ.x * м, ПОЛЕ_КНОПКИ.y * м);
        пласт(б, снег.кнопка, снег.кнопка.x0, снег.кнопка.y0, 1 + 7 * Math.min(1, снег.кнопка.упало / СНЕГ_СЛОТА.хлопьевНаКнопку), "#d9a3a0", 0.85);
      };
      const рисоватьОбодок = () => {
        const т = 1 + 4 * Math.min(1, снег.ободок.упало / СНЕГ_СЛОТА.хлопьевНаОбодок);
        for (const х of [хЗ, хО]) {
          const о = х.getContext("2d")!;
          о.setTransform(1, 0, 0, 1, 0, 0); о.clearRect(0, 0, х.width, х.height);
          if (!снег.ободок.упало) continue;
          о.save(); о.setTransform(м, 0, 0, м, РАМКА.поле * м, 10 * м);
          // передняя часть ободка закрывает красную, задняя — сама за ней
          if (х === хО) { о.beginPath(); о.rect(-РАМКА.поле, РАМКА.перед, 500, 100); о.clip(); }
          пласт(о, снег.ободок, снег.ободок.x0, снег.ободок.y0, т);
          о.restore();
        }
      };

      // ---------- Летящие снежинки ----------
      const новая = (ф: Снежинка | null, сразу = false): Снежинка => {
        const ш = Math.random(), д = СНЕГ_СЛОТА.доли;
        const куда = ш < д.кнопка ? "кнопка" : ш < д.кнопка + д.ободок ? "ободок" : ш < д.кнопка + д.ободок + д.стол ? "стол" : ш < д.кнопка + д.ободок + д.стол + д.крышка ? "крышка" : null;
        let tx = сл(x0, x0 + видно), ty = низ + 20;
        if (куда === "кнопка") { const [x, y] = точкаКнопки(); tx = КНОПКА.x + x; ty = КНОПКА.y + y; }
        else if (куда === "ободок") { const [x, y] = точкаОбодка(); tx = РАМКА.x + x; ty = РАМКА.y + y; }
        else if (куда === "стол") [tx, ty] = точкаСтола();
        else if (куда === "крышка") { tx = сл(КРЫШКА.x0 + 14, КРЫШКА.x1 - 14); ty = верхКорпуса(tx); }
        const s = ф ?? ({} as Снежинка), р = Math.random();
        const y0 = верх - сл(10, 60);
        return Object.assign(s, { y0, y: сразу ? смесь(y0, ty, Math.random()) : y0, x: tx, tx, ty, куда, снос: сл(-70, 70), фаза: сл(0, 6.3), мах: сл(8, 26), v: сл(100, 165) * (0.75 + р * 0.5), р: р > 0.78 ? 12 + (р - 0.78) * 34 : 4 + р * 7, вид: р > 0.78 ? 1 : 0 });
      };
      let снежинки: Снежинка[] = тихо ? [] : Array.from({ length: СНЕГ_СЛОТА.снежинок }, () => новая(null, true));
      let искры: Искра[] = [];
      let грязьК = false, грязьБ = false, грязьО = false;
      const вжата = () => (режим.current.авто ? СЛОТ.кнопка.глубинаНажатия : 0); // в автоспине кнопка стоит зажатой

      const упала = (s: Снежинка) => {
        if (s.куда === "крышка") { наКрышку(s.tx); грязьК = true; }
        else if (s.куда === "стол" && снег.стол.упало < СНЕГ_СЛОТА.хлопьевНаСтол) { наСтол(s.tx, s.ty); грязьК = true; }
        else if (s.куда === "ободок" && снег.ободок.упало < СНЕГ_СЛОТА.хлопьевНаОбодок) { наОбодок(s.tx - РАМКА.x, s.ty - РАМКА.y); грязьО = true; }
        else if (s.куда === "кнопка" && (!режим.current.крутится || режим.current.авто) && снег.кнопка.упало < СНЕГ_СЛОТА.хлопьевНаКнопку) { наКнопку(s.tx - КНОПКА.x, s.ty - КНОПКА.y); грязьБ = true; }
      };

      /** Снег с кнопки разлетается: чем больше его было, тем гуще. */
      сдуть.current = () => {
        const было = снег.кнопка.упало;
        if (!было) return;
        const n = Math.min(СНЕГ_СЛОТА.искрМакс, 6 + было), места = Array.from({ length: n }, () => снег.кнопка.точка());
        снег.кнопка.стереть(); новыеПроталины();
        рисоватьКнопку(); грязьБ = false;
        if (тихо) return;
        const cx = КНОПКА.x + К.w / 2, cy = КНОПКА.y + 90;
        for (const [мx, мy] of места) {
          const x = КНОПКА.x + мx, y = КНОПКА.y + мy + вжата();
          const dx = (x - cx) / 150, dy = (y - cy) / 90;
          искры.push({ x, y, vx: dx * сл(240, 620) + сл(-90, 90), vy: -сл(170, 640) + dy * 90, р: сл(6, 19), ж: 0, срок: сл(0.55, 1.15) });
        }
        продолжить.current();
      };

      let raf = 0, прошлый = 0, корпусВ = 0, медленных = 0, время = 0;
      const кадр = (т: number) => {
        // пауза (открыт выбор карты или колесо): кадры не идут совсем, пока не продолжить()
        if (режим.current.пауза && !искры.length) { raf = 0; return; }
        raf = requestAnimationFrame(кадр);
        const шаг = т - прошлый;
        if (!искры.length && шаг < 1000 / СНЕГ_СЛОТА.кадров - 4) return; // снегу хватает 30 кадров; вихрь рисуем каждый кадр
        прошлый = т;
        const dt = Math.min(0.05, шаг / 1000);
        время += dt * (режим.current.крутится ? 4 : 1);
        // телефон не успевает — снежинок становится вдвое меньше
        медленных = шаг > 70 && шаг < 500 ? медленных + 1 : Math.max(0, медленных - 0.1);
        if (медленных > 12 && снежинки.length > 10) { снежинки = снежинки.slice(0, Math.ceil(снежинки.length / 2)); медленных = 0; }

        const мЖ = e * dprЖ;
        ж.setTransform(1, 0, 0, 1, 0, 0); ж.clearRect(0, 0, хЖ.width, хЖ.height);
        ж.setTransform(мЖ, 0, 0, мЖ, -x0 * мЖ, -верх * мЖ);
        for (const л of лампы) {
          const я = 0.5 + 0.5 * Math.sin(время * 1.7 - л.ц * (Math.PI / 2));
          ж.globalAlpha = 0.18 + 0.72 * я;
          ж.drawImage(ц.свет[л.ц], л.x - 25, л.y - 15, 50, 50);
        }
        for (const s of снежинки) {
          s.y += s.v * dt;
          const п = Math.min(1, (s.y - s.y0) / (s.ty - s.y0));
          s.x = s.tx + (s.снос + Math.sin(s.фаза + s.y * 0.014) * s.мах * 2) * (1 - п);
          const цель = s.куда === "крышка" ? s.ty - высотаКрышки(s.tx) * 0.5 : s.куда === "кнопка" ? s.ty + вжата() : s.ty;
          if (s.y >= цель) { упала(s); новая(s); continue; }
          ж.globalAlpha = s.куда ? 0.85 : 0.8 * Math.min(1, (низ - s.y) / 160);
          if (ж.globalAlpha <= 0.01) continue;
          ж.drawImage(s.вид ? ц.звезда : ц.точка, s.x - s.р / 2, s.y - s.р / 2, s.р, s.р);
        }
        if (искры.length) {
          for (const и of искры) {
            и.ж += dt; и.vy += 1050 * dt; и.vx *= 1 - 1.4 * dt; и.x += и.vx * dt; и.y += и.vy * dt;
            const о = 1 - и.ж / и.срок;
            if (о <= 0) continue;
            ж.globalAlpha = Math.min(1, о * 1.8);
            const р = и.р * (0.65 + 0.35 * о);
            ж.drawImage(ц.точка, и.x - р / 2, и.y - р / 2, р, р);
          }
          искры = искры.filter((и) => и.ж < и.срок);
        }
        ж.globalAlpha = 1;
        if (т - корпусВ > 250) {
          корпусВ = т;
          if (грязьК) { грязьК = false; рисоватьКорпус(); }
          if (грязьБ) { грязьБ = false; рисоватьКнопку(); }
          if (грязьО) { грязьО = false; рисоватьОбодок(); }
        }
      };
      рисоватьКорпус(); рисоватьКнопку(); рисоватьОбодок();
      if (тихо) { // «меньше движения»: лампочки горят ровно, снег просто лежит
        ж.setTransform(e * dprЖ, 0, 0, e * dprЖ, -x0 * e * dprЖ, -верх * e * dprЖ); ж.globalAlpha = 0.6;
        лампы.forEach((л) => ж.drawImage(ц.свет[л.ц], л.x - 25, л.y - 15, 50, 50));
      } else raf = requestAnimationFrame(кадр);
      продолжить.current = () => { if (!raf && !тихо) { прошлый = performance.now(); raf = requestAnimationFrame(кадр); } };
      return () => { cancelAnimationFrame(raf); сдуть.current = () => {}; продолжить.current = () => {}; };
    }, [e, ширина]);

    useEffect(() => { if (!пауза) продолжить.current(); }, [пауза]);
    // Спин сдувает снег с кнопки. Автоспин — один раз, когда кнопка вжалась: дальше она стоит зажатой, и снег копится снова
    useEffect(() => { if (крутится && !режим.current.авто) сдуть.current(); }, [крутится]);
    useEffect(() => { if (авто) сдуть.current(); }, [авто]);

    return (
      <>
        <canvas ref={корпус} aria-hidden className="pointer-events-none absolute left-0 top-0" style={{ width: ширина, height: 1006 * e, zIndex: 36 }} />
        <canvas ref={живой} aria-hidden className="pointer-events-none absolute left-0" style={{ width: ширина, zIndex: 43 }} />
      </>
    );
  },
);
export default Снег;

export type ХолстыКнопки = { кнопка?: HTMLCanvasElement | null; ободок?: HTMLCanvasElement | null; ободокСзади?: HTMLCanvasElement | null; свет?: HTMLCanvasElement | null };
/** Холсты для кнопки Spin (проп «снег» у КнопкаСпин): снег на красной части, на ободке и её свет. */
export function слоиКнопки(e: number, холсты: React.MutableRefObject<ХолстыКнопки>): СнегКнопки {
  const К = АВТОМАТ.кнопка.красная;
  const слой = (имя: keyof ХолстыКнопки, x: number, y: number, w: number, h: number, класс = "") => (
    <canvas ref={(c) => { холсты.current[имя] = c; }} aria-hidden className={`pointer-events-none absolute ${класс}`} style={{ left: x * e, top: y * e, width: w * e, height: h * e, maxWidth: "none" }} />
  );
  const ободок = [-РАМКА.поле, -10, АВТОМАТ.кнопка.w + РАМКА.поле * 2, 200] as const;
  return {
    кнопка: слой("кнопка", -ПОЛЕ_КНОПКИ.x, -ПОЛЕ_КНОПКИ.y, К.w + ПОЛЕ_КНОПКИ.x * 2, К.h + ПОЛЕ_КНОПКИ.y),
    ободокСзади: слой("ободокСзади", ...ободок),
    ободок: слой("ободок", ...ободок),
    свет: слой("свет", СВЕТ.x0, СВЕТ.y0, СВЕТ.x1 - СВЕТ.x0, СВЕТ.y1 - СВЕТ.y0, "spin-light"),
  };
}

/** Изморозь по краям стекла: дымка и ледяные веточки от углов и краёв. Рисуется один раз. */
export function Изморозь({ e }: { e: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = АВТОМАТ.экран;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const м = e * Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(w * м); c.height = Math.round(h * м);
    const x = c.getContext("2d")!;
    let з = 20261224; // свой «случайный» ряд — узор всегда один и тот же
    const р = (а = 0, б = 1) => { з = (з * 1664525 + 1013904223) >>> 0; return а + (з / 4294967296) * (б - а); };
    x.setTransform(м, 0, 0, м, 0, 0);
    x.beginPath(); x.roundRect?.(4, 4, w - 8, h - 8, 30); if (x.roundRect!) x.clip();
    // точка на краю: 0…1 по периметру → место и направление внутрь
    const край = (t: number): [number, number, number] => {
      const д = t * 2 * (w + h);
      if (д < w) return [д, 0, Math.PI / 2];
      if (д < w + h) return [w, д - w, Math.PI];
      if (д < 2 * w + h) return [w - (д - w - h), h, -Math.PI / 2];
      return [0, h - (д - 2 * w - h), 0];
    };
    const кУглу = (px: number, py: number) => Math.max(0, 1 - Math.hypot(Math.min(px, w - px), Math.min(py, h - py)) / 190);
    for (let i = 0; i < 420; i++) {
      const [px, py, у] = край(р()), к = кУглу(px, py), гл = Math.pow(р(), 2.4) * (26 + 80 * к), r = р(9, 24 + 22 * к);
      const cx = px + Math.cos(у) * гл, cy = py + Math.sin(у) * гл, г = x.createRadialGradient(cx, cy, 0, cx, cy, r);
      const a = р(0.05, 0.11) * (0.75 + 0.6 * к);
      г.addColorStop(0, `rgba(222,240,255,${a})`); г.addColorStop(1, "rgba(222,240,255,0)");
      x.fillStyle = г; x.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    x.lineCap = "round";
    const ветка = (px: number, py: number, у: number, длина: number, ур: number) => {
      const шагов = Math.max(3, Math.round(длина / 9));
      for (let i = 0; i < шагов; i++) {
        const nx = px + Math.cos(у) * (длина / шагов), ny = py + Math.sin(у) * (длина / шагов), о = 1 - i / шагов;
        x.strokeStyle = `rgba(236,247,255,${(ур ? 0.25 : 0.4) * (0.2 + 0.8 * о)})`; x.lineWidth = (ур ? 1.1 : 1.8) * (0.5 + 0.5 * о);
        x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
        if (ур < 2 && i > 0) for (const зн of [-1, 1]) if (р() < 0.85) ветка(nx, ny, у + зн * р(0.75, 1.05), длина * р(0.2, 0.34) * о + 3, ур + 1);
        px = nx; py = ny; у += р(-0.09, 0.09);
      }
    };
    ([[0, 0, 0.7], [w, 0, Math.PI - 0.7], [w, h, Math.PI + 0.7], [0, h, -0.7]] as const).forEach(([px, py, у]) => { for (const д of [-0.42, 0, 0.42]) ветка(px, py, у + д + р(-0.08, 0.08), р(85, 135), 0); });
    for (let i = 0; i < 34; i++) { const [px, py, у] = край((i + р(0.1, 0.9)) / 34); ветка(px, py, у + р(-0.5, 0.5), р(16, 34) + 40 * кУглу(px, py), 0); }
    for (let i = 0; i < 46; i++) { const [px, py, у] = край(р()), гл = р(4, 44); x.fillStyle = `rgba(255,255,255,${р(0.3, 0.8)})`; x.beginPath(); x.arc(px + Math.cos(у) * гл, py + Math.sin(у) * гл, р(0.7, 1.7), 0, 7); x.fill(); }
  }, [e]);
  return <canvas ref={ref} aria-hidden className="h-full w-full" />;
}
