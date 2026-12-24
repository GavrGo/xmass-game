import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Т } from "../texts";
import GameMenu from "../components/GameMenu";
import GameResult from "../components/GameResult";
import ExitButton from "../components/ExitButton";
import { useUser } from "../store/UserContext";
import { послеДолга } from "../lib/merchant"; // «Месть торговца»: доля с выигрыша, если игрок на проценте
import { useMastery, сБонусом } from "../lib/useMastery";
import { useNoSwipes } from "../lib/useNoSwipes";
import { стат } from "../lib/stats";
import { getSafeTop } from "../lib/telegram";
import { журнал } from "../lib/activity";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { навыкиИгры, открытыеНавыки } from "../game/skills";
import { бонусКостей } from "../lib/dice";
import { множительПути } from "../lib/fight";
import { проклятаяПартия, множительФишек, очкиЗаПартию, прибавкаОчков, колонкаРекорда, нетКолонки } from "../lib/curses";
import { ПлашкаПроклятья, строкаПроклятья } from "../components/CursedTag";
import { buildCar, autoBody, autoCabin, type ModelApi, type Palette } from "../game/carModels";
import { DRIFT, ДРИФТ_СЛОЖНОСТИ, задатьПроклятьеДрифта, порогАпексаВзят, createGame, взятьМодель, итогРекорда, policeAxis, routePts, scoreOf, step, посчитатьНаградуДрифта, type Cop, type Game, type НавыкиДрифта, type Mark, type Pose, type Prop, type PropKind, type Pt, type СложностьДрифта } from "../game/driftBoss";

/** Онбординг: бесконечная учебная трасса, шаги и прогресс под пальцем. */
const ТУТОРИАЛ_ЭКРАН = {
  префикс: "drift_tutorial_v2",
  держатьМс: 3000,
  отпуститьМс: 2000,
  успехМс: 5000,
  радиус: 38,
} as const;

/** Ключ живёт на игрока, а не на устройство: новый профиль учится заново. */
const ключТуториала = (uid: number | null) => `${ТУТОРИАЛ_ЭКРАН.префикс}:${uid ?? 0}`;

/**
 * Проходил ли игрок онбординг. Если хранилище недоступно (Telegram WebView
 * в iframe его иногда блокирует), честно считаем «не проходил» — иначе
 * обучение молча не запускается никогда.
 */
function туториалПройден(uid: number | null): boolean {
  try { return localStorage.getItem(ключТуториала(uid)) === "1"; } catch { return false; }
}

/** Отметить онбординг пройденным. Хранилище может быть недоступно — не падаем. */
function туториалОтметить(uid: number | null) {
  try { localStorage.setItem(ключТуториала(uid), "1"); } catch {}
}

/**
 * Один показ за сессию. Страхует от повторного автостарта при каждом
 * монтировании, если localStorage заблокирован и флаг не сохраняется.
 */
let туториалПоказанВСессии = false;

const ТУТОРИАЛ_ЗАДАЧИ = [
  "Зажми экран и держи — машина повернёт направо",
  "Отпусти палец — машина снова поедет налево",
] as const;

type Status = "menu" | "play" | "stamp" | "over";
interface Итог {
  очки: number;
  награда: { сумма: number; бонусПроц: number; итого: number };
  личный: number;
  безРекорда: boolean;
  сохранение: "идёт" | "готово" | "ошибка";
  предупреждение?: string;
  текстОшибки?: string;
  очкиПроклятий: number; // проклятый заезд: очки 🛡 Защиты
}

// Проклятый заезд: вместо воды — лава (draw читает флажок, экран ставит его при входе)
let проклятыйЗаезд = false;

const isoX = (x: number, y: number) => (x - y) * 0.866;
const isoY = (x: number, y: number) => (x + y) * 0.5;

const WALL = "#16294a";
const WALL_H = 10;
const BACK = 120;
const AHEAD = 200;
const GLASS = "#22344a";
const TIRE = "#1d1d22";
const HUB = "#c9ced8";
const LIGHT = "#fff6b3";
const TAIL = "#ff3b3b";
type Litter = { kind: "paper" | "bag" | "pack"; color: string; w: number; h: number };
const LITTER: Litter[] = [
  { kind: "paper", color: "#b9b6ab", w: 6, h: 5 },
  { kind: "paper", color: "#a8a48f", w: 5, h: 7 },
  { kind: "bag", color: "#8fa5b3", w: 8, h: 7 },
  { kind: "pack", color: "#8e2d28", w: 6, h: 4 },
  { kind: "pack", color: "#2a5485", w: 5, h: 4 },
  { kind: "pack", color: "#9c7620", w: 5, h: 4 },
];
const ASPHALT = "#2b2e36";
const ROAD_EDGE = "#3f5a7b";
const hash = (n: number) => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};
const STAMP_HOLD = 2.4;

// Проклятье: дорога за машиной рушится осколками (Voronoi fracture). Координаты осколка — (s, v):
// s — номер сегмента трассы с дробной частью (сегмент ≈ 8 px), v — поперёк от -1 до 1 (≈ полширины дороги).
// Семена раскиданы блоками по БЛОК сегментов; t — на каком обвале (номер сегмента) осколок падает.
type Осколок = { p: [number, number][]; t: number; h: number };
const БЛОК = 4;            // сегментов в блоке семян
const СЕМЯН_В_БЛОКЕ = 3;
const ЗОНА_ОБВАЛА = 8;     // сколько сегментов перед краем уже треснуло на осколки
const ГЛУБИНА_ПАДЕНИЯ = 10; // за сколько сегментов обвала упавший осколок тонет совсем
const ПОПЕРЁК = (55 / 8) ** 2; // v в 55 px, s в 8 px — метрика для честных (не вытянутых) осколков
const семя = (b: number, k: number): [number, number] => [
  (b + (k + 0.1 + 0.8 * hash(b * 5.13 + k * 1.7)) / СЕМЯН_В_БЛОКЕ) * БЛОК,
  -0.85 + 1.7 * hash(b * 3.71 + k * 9.3 + 0.5),
];
const осколкиКэш = new Map<number, Осколок[]>();
function осколкиБлока(b: number): Осколок[] {
  const есть = осколкиКэш.get(b);
  if (есть) return есть;
  const соседи: [number, number][] = [];
  for (let bb = b - 2; bb <= b + 2; bb++) for (let k = 0; k < СЕМЯН_В_БЛОКЕ; k++) соседи.push(семя(bb, k));
  const res: Осколок[] = [];
  for (let k = 0; k < СЕМЯН_В_БЛОКЕ; k++) {
    const [ax, ay] = семя(b, k);
    let p: [number, number][] = [[b * БЛОК - 8, -1], [b * БЛОК + 12, -1], [b * БЛОК + 12, 1], [b * БЛОК - 8, 1]];
    for (const [bx, by] of соседи) {
      if (bx === ax && by === ay) continue;
      // остаётся полуплоскость ближе к своему семени
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const f = (q: [number, number]) => (q[0] - mx) * (bx - ax) + (q[1] - my) * (by - ay) * ПОПЕРЁК;
      const out: [number, number][] = [];
      for (let i = 0; i < p.length; i++) {
        const c = p[i], d = p[(i + 1) % p.length], fc = f(c), fd = f(d);
        if (fc <= 0) out.push(c);
        if ((fc <= 0) !== (fd <= 0)) { const t = fc / (fc - fd); out.push([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t]); }
      }
      p = out;
      if (p.length < 3) break;
    }
    if (p.length >= 3) res.push({ p, t: ax + (hash(b * 13.1 + k * 2.9) - 0.5) * 4, h: hash(b * 7.7 + k) });
  }
  if (осколкиКэш.size > 400) осколкиКэш.clear();
  осколкиКэш.set(b, res);
  return res;
}
const CHIP = new Image();
CHIP.src = "/assets/icons/slot-chip.png";
const WRENCH = new Image();
WRENCH.src = "/assets/icons/wrench.svg";
const WRECK_PAL: Palette = {
  top: "#1c1c1e",
  cabin: "#2a2a2d",
  side: "#0e0e10",
  end: "#060607",
  glass: "#101216",
  stripe: "#26262a",
  light: "#3a3a3a",
  tail: "#2a0c0c",
};

type Local = [number, number, number];
type Face = { pts: [number, number][]; color: string; depth: number; vd: number[] };

// проклятье: сгоревшая полицейская машина-заслон
// сгоревшая машина, подсвеченная собственным огнём: крыша и бока в рыже-красных отсветах
const BURNT_PAL: Palette = {
  top: "#6a3a26",
  cabin: "#4e2a1e",
  side: "#3a1e16",
  end: "#2a1510",
  glass: "#ff8a30",
  stripe: "#a0441c",
  light: "#ffb347",
  tail: "#ff3a12",
};

const COP_PAL: Palette = {
  top: "#f0f0f0",
  cabin: "#e2e2e2",
  side: "#2b2b2b",
  end: "#1b1b1b",
  glass: "#1a1e24",
  stripe: "#9a9a9a",
  light: "#fafafa",
  tail: "#8a1f1f",
};

const BODY_PROF: [number, number][] = [
  [-20, 2],
  [20, 2],
  [20, 6.5],
  [10, 7],
  [-14, 7],
  [-20, 7.5],
];
const CABIN_PROF: [number, number][] = [
  [-14, 7],
  [-6, 12],
  [3, 12],
  [10, 7],
];
const CABIN_GLASS: [number, number][] = [
  [-11.5, 7.9],
  [-6.2, 11.2],
  [2.2, 11.2],
  [7.6, 8],
];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function regular(n: number, r: number): [number, number][] {
  return Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}

const PROP_SHAPE: Record<Exclude<PropKind, "police" | "barrier">, { ring: [number, number][]; h: number; side: string; top: string }> = {
  barrel: { ring: regular(8, 6), h: 14, side: "#8a3f1d", top: "#9a5a33" },
  crate: {
    ring: [
      [-6, -6],
      [6, -6],
      [6, 6],
      [-6, 6],
    ],
    h: 12,
    side: "#6b4824",
    top: "#8a6a40",
  },
  bin: { ring: regular(8, 5), h: 11, side: "#363f33", top: "#4a5646" },
};

const scaleHex = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(Math.min(255, v * f)).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
};
const PAINTS = ["#e8322b", "#ff8a1f", "#f2d02e", "#2fbf5a", "#2ec4d6", "#2f6fe0", "#8a4fe0", "#ff5fa8"];
const PLAYER_PALS: Palette[] = PAINTS.map((c) => ({
  top: c,
  cabin: scaleHex(c, 1.15),
  side: scaleHex(c, 0.6),
  end: scaleHex(c, 0.42),
  glass: GLASS,
  stripe: scaleHex(c, 1.6),
  light: LIGHT,
  tail: TAIL,
}));
const shadeHex = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.round(Math.min(255, v * f));
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
};

// Отдаление камеры на разгоне: первые camZoomStart секунд поле не отъезжает,
// дальше масштаб плавно уходит к (1 - camZoomOut) по мере роста скорости.
function zoomOf(g: Game) {
  if (g.phase !== "play" && g.phase !== "boom" && g.phase !== "rewind") return 1;
  const gate = clamp01((g.t - DRIFT.camZoomStart) / DRIFT.camZoomRamp);
  if (gate <= 0) return 1;
  const speed = Math.min(DRIFT.speedMax, DRIFT.speedStart + g.dist * DRIFT.speedPerPx);
  const k = clamp01((speed - DRIFT.speedStart) / (DRIFT.speedMax - DRIFT.speedStart));
  return 1 - DRIFT.camZoomOut * gate * k;
}

function addRing(ctx: CanvasRenderingContext2D, ring: [number, number][]) {
  ring.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

export function draw(ctx: CanvasRenderingContext2D, g: Game, W: number, H: number, time: number) {
  const fallCam = g.phase === "play" || g.phase === "boom" ? 1 : 1 - 0.7 * Math.min(1, g.fallT / DRIFT.fallTime);
  const cam = fallCam * zoomOf(g);
  const s = (Math.min(W, H) / 300) * cam;
  const cx = isoX(g.x, g.y);
  const cy = isoY(g.x, g.y);
  const P = (x: number, y: number, z = 0): [number, number] => [
    (isoX(x, y) - cx) * s + W / 2,
    (isoY(x, y) - cy) * s + H / 2 - z * s * 1.5,
  ];
  const pts = g.track.pts;
  const from = Math.max(0, g.idx - BACK);
  const to = Math.min(pts.length - 2, g.idx + AHEAD);
  const fadeT = g.pendingRevive ? DRIFT.rewindDelay : DRIFT.fallTime;
  const alpha = g.phase === "fall" ? Math.max(0, 1 - g.fallT / fadeT) : 1;

  // Туториал — открытая площадка: асфальт бесконечно во все стороны, без бортов, стен и краёв.
  const учебка = g.сложность === "tutorial";
  if (учебка) {
    const ground = ctx.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.85);
    ground.addColorStop(0, "#363a44");
    ground.addColorStop(0.55, "#2e323b");
    ground.addColorStop(1, "#23262d");
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, W, H);
    for (const light of [false, true]) {
      ctx.beginPath();
      const cell = 44;
      const c0x = Math.round(g.x / cell);
      const c0y = Math.round(g.y / cell);
      for (let i = -14; i <= 14; i++) {
        for (let j = -14; j <= 14; j++) {
          const ci = c0x + i;
          const cj = c0y + j;
          if (hash(ci * 19 + cj * 41) > 0.5 !== light) continue;
          const [sx, sy] = P(ci * cell + hash(ci * 37 + cj * 11) * cell, cj * cell + hash(ci * 7 + cj * 53) * cell, 0);
          if (sx < -12 || sx > W + 12 || sy < -12 || sy > H + 12) continue;
          const r = (0.5 + 1.3 * hash(ci * 3 + cj * 5)) * s;
          ctx.moveTo(sx + r, sy);
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
        }
      }
      ctx.fillStyle = light ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.34)";
      ctx.fill();
    }
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0a1f3a");
    bg.addColorStop(1, "#050d1c");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    if (проклятыйЗаезд) {
      // лава: светящаяся основа, поверх — плиты остывшей корки, между ними светятся трещины
      const пульс = 0.85 + 0.15 * Math.sin(time * 1.6);
      const lv = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.8);
      lv.addColorStop(0, `rgb(255,${Math.round(120 * пульс)},24)`);
      lv.addColorStop(0.55, "#d8360a");
      lv.addColorStop(1, "#6a1004");
      ctx.fillStyle = lv;
      ctx.fillRect(0, 0, W, H);
      const cell = 54;
      const gx0 = Math.round(g.x / cell);
      const gy0 = Math.round(g.y / cell);
      const КОРКА = ["#2a0f0a", "#36150e", "#200808"];
      const плиты: [number, number][][][] = [[], [], []];
      const n = Math.min(28, Math.ceil((Math.max(W, H) * 1.2) / (cell * s)) + 1); // при отдалении камеры плит нужно больше
      for (let i = -n; i <= n; i++) {
        for (let j = -n; j <= n; j++) {
          const ci = gx0 + i;
          const cj = gy0 + j;
          const h0 = hash(ci * 23 + cj * 61);
          const wx = ci * cell + (h0 - 0.5) * cell * 0.3;
          const wy = cj * cell + (hash(ci * 7 + cj * 29) - 0.5) * cell * 0.3;
          const R = cell * (0.5 + 0.05 * Math.sin(time * 0.9 + h0 * 9));
          const ring: [number, number][] = [];
          for (let q = 0; q < 6; q++) {
            const a = (q / 6) * Math.PI * 2 + h0 * 2;
            const r = R * (0.72 + 0.22 * hash(ci * 13 + cj * 17 + q * 5));
            ring.push(P(wx + Math.cos(a) * r, wy + Math.sin(a) * r, 0));
          }
          if (ring.every(([x, y]) => x < -40 || x > W + 40 || y < -40 || y > H + 40)) continue;
          плиты[Math.floor(h0 * 3)].push(ring);
        }
      }
      // горячая кромка у плит
      ctx.globalCompositeOperation = "lighter";
      ctx.beginPath();
      for (const набор of плиты) for (const ring of набор) addRing(ctx, ring);
      ctx.strokeStyle = "rgba(255,150,40,0.35)";
      ctx.lineWidth = 4 * s;
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
      плиты.forEach((набор, k) => {
        ctx.beginPath();
        for (const ring of набор) addRing(ctx, ring);
        ctx.fillStyle = КОРКА[k];
        ctx.fill();
      });
      // яркие пятна, медленно ползущие по лаве
      ctx.globalCompositeOperation = "lighter";
      for (let k = 0; k < 7; k++) {
        const wx = g.x + (hash(k * 3.7) - 0.5) * 700 + Math.sin(time * 0.3 + k) * 40;
        const wy = g.y + (hash(k * 5.3) - 0.5) * 700 + Math.cos(time * 0.25 + k * 2) * 40;
        const [hx, hy] = P(wx, wy, 0);
        const R = (40 + 30 * hash(k * 9.1)) * s;
        const grd = ctx.createRadialGradient(hx, hy, 0, hx, hy, R);
        grd.addColorStop(0, `rgba(255,200,80,${(0.35 + 0.15 * Math.sin(time * 2 + k)).toFixed(3)})`);
        grd.addColorStop(1, "rgba(255,80,0,0)");
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(hx, hy, R, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }
  }
  if (!учебка) {
    for (const r of g.ripples) {
      const k = r.age / DRIFT.rippleLife;
      const R = 8 + 60 * k;
      ctx.beginPath();
      for (let q = 0; q <= 32; q++) {
        const th = (q / 32) * Math.PI * 2;
        const [rx, ry] = P(r.x + Math.cos(th) * R, r.y + Math.sin(th) * R, 0);
        if (q) ctx.lineTo(rx, ry);
        else ctx.moveTo(rx, ry);
      }
      ctx.strokeStyle = проклятыйЗаезд ? `rgba(255,150,60,${(0.6 * (1 - k) * alpha).toFixed(3)})` : `rgba(190,225,255,${(0.6 * (1 - k) * alpha).toFixed(3)})`;
      ctx.lineWidth = 2 * s;
      ctx.stroke();
    }
    const layers: [number, number, number, string][] = проклятыйЗаезд ? [] : [
      [60, 1.6, 0.22, "rgba(90,150,210,0.22)"],
      [37, 2.3, 0.16, "rgba(140,190,235,0.14)"],
    ];
    for (const [cell, speed, thr, col] of layers) {
      const gx0 = Math.round(g.x / cell);
      const gy0 = Math.round(g.y / cell);
      ctx.beginPath();
      for (let i = -14; i <= 14; i++) {
        for (let j = -14; j <= 14; j++) {
          const wx = (gx0 + i) * cell;
          const wy = (gy0 + j) * cell;
          if (Math.sin(time * speed + wx * 0.05 + wy * 0.09) < thr) continue;
          const [ax, ay] = P(wx, wy, 0);
          const [bx, by] = P(wx + 16, wy, 0);
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
        }
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2 * s;
      ctx.stroke();
    }
    {
      const gx0 = Math.round(g.x / 90);
      const gy0 = Math.round(g.y / 90);
      for (let i = -8; i <= 8; i++) {
        for (let j = -8; j <= 8; j++) {
          const wx = (gx0 + i) * 90 + hash(i * 31 + j * 17) * 60;
          const wy = (gy0 + j) * 90 + hash(i * 13 + j * 53) * 60;
          const tw = 0.5 + 0.5 * Math.sin(time * 2 + hash(i + j * 7) * 20);
          if (tw < 0.55) continue;
          const [gx, gy] = P(wx, wy, 0);
          ctx.beginPath();
          ctx.arc(gx, gy, 1.4 * s, 0, Math.PI * 2);
          ctx.fillStyle = проклятыйЗаезд ? `rgba(255,190,80,${(0.8 * (tw - 0.55) / 0.45).toFixed(3)})` : `rgba(210,235,255,${(0.55 * (tw - 0.55) / 0.45).toFixed(3)})`;
          ctx.fill();
        }
      }
    }
  }
  ctx.globalAlpha = alpha;

  const poly = (q: [number, number][], color: string) => {
    ctx.beginPath();
    q.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.fill();
    ctx.stroke();
  };
  const segPoint = (arr: Pt[], i: number, u: number, v: number, dz: number): [number, number] => {
    const a = arr[i];
    const b = arr[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const hw = ((a.w + (b.w - a.w) * u) / 2) * v;
    return P(
      a.x + (b.x - a.x) * u - ((b.y - a.y) / len) * hw,
      a.y + (b.y - a.y) * u + ((b.x - a.x) / len) * hw,
      a.lift + (b.lift - a.lift) * u + dz,
    );
  };
  const segQuad = (arr: Pt[], i: number, dz: number): [number, number][] => [
    segPoint(arr, i, 0, 1, dz),
    segPoint(arr, i, 1, 1, dz),
    segPoint(arr, i, 1, -1, dz),
    segPoint(arr, i, 0, -1, dz),
  ];
  const bendsAt = (arr: Pt[], i: number) => {
    const a = arr[i - 1];
    const b = arr[i];
    const c = arr[i + 1];
    return Math.abs((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)) > 1e-6;
  };
  const alt = g.track.alt;
  const routesAt = (i: number): Pt[][] => (alt[i] !== pts[i] || alt[i + 1] !== pts[i + 1] ? [pts, alt] : [pts]);
  const dotVisible = (x: number, y: number, z: number, m = 60) => {
    const [sx, sy] = P(x, y, z);
    return sx > -m * s && sx < W + m * s && sy > -m * s && sy < H + m * s;
  };
  const addQuad = (q: [number, number][]) => {
    q.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  };
  const area = (q: [number, number][]) => {
    let sum = 0;
    for (let k = 0; k < q.length; k++) {
      const [x1, y1] = q[k];
      const [x2, y2] = q[(k + 1) % q.length];
      sum += x1 * y2 - x2 * y1;
    }
    return sum;
  };
  const refSign = Math.sign(area(segQuad(pts, from, 0)));
  const capQuad = (p: Pt, dz: number) => {
    const ring = regular(12, p.w / 2).map(([dx, dy]) => P(p.x + dx, p.y + dy, p.lift + dz));
    return Math.sign(area(ring)) === refSign ? ring : ring.reverse();
  };
  // проклятье: дорога позади обвалилась — рисуем её от точки обвала
  const rf = проклятыйЗаезд && !учебка ? Math.min(to, Math.max(from, g.обвал)) : from;
  // целая дорога начинается за зоной осколков (там дорога рисуется кусками)
  const rfs = проклятыйЗаезд && !учебка && g.обвал > from ? Math.min(to, rf + ЗОНА_ОБВАЛА) : rf;
  const roadPath = (dz: number) => {
    ctx.beginPath();
    for (let i = rfs; i < to; i++) {
      for (const arr of routesAt(i)) {
        addQuad(segQuad(arr, i, dz));
        if (i > rfs && bendsAt(arr, i)) addQuad(capQuad(arr[i], dz));
      }
    }
  };

  const drawVehicle = (v: Pose, pal: Palette, bar: boolean, bumper = false, skirts = false, model = 0) => {
    const cc = Math.cos(v.h);
    const ss = Math.sin(v.h);
    const cp = Math.cos(v.pitch);
    const sp = Math.sin(v.pitch);
    const rc = Math.cos(v.roll);
    const rs = Math.sin(v.roll);
    const body: Face[] = [];
    const cabin: Face[] = [];
    const details: Face[] = [];
    let layer = body;

    const rot = (a: number, b: number, z: number): Local => {
      const z1 = z * cp + a * sp;
      return [a * cp - z * sp, b * rc + z1 * rs, z1 * rc - b * rs];
    };
    const toW = (a: number, b: number, z: number): [number, number, number] => {
      const [ra, rb, rz] = rot(a, b, z);
      return [v.x + cc * ra - ss * rb, v.y + ss * ra + cc * rb, v.z + rz + 10 * Math.abs(rs)];
    };
    const addFace = (local: Local[], n: Local, color: string) => {
      const [n0, n1, n2] = rot(n[0], n[1], n[2]);
      const wn0 = n0 * cc - n1 * ss;
      const wn1 = n0 * ss + n1 * cc;
      if (wn0 + wn1 + 1.5 * n2 <= 0) return;
      const w = local.map(([a, b, z]) => toW(a, b, z));
      const k = w.length;
      const mx = w.reduce((t, p) => t + p[0], 0) / k;
      const my = w.reduce((t, p) => t + p[1], 0) / k;
      const mz = w.reduce((t, p) => t + p[2], 0) / k;
      layer.push({
        pts: w.map(([x, y, z]) => P(x, y, z)),
        color,
        depth: mx + my + 1.5 * mz,
        vd: w.map(([x, y, z]) => x + y + 1.5 * z),
      });
    };
    const prism = (prof: [number, number][], b0: number, b1: number, colors: string[], cap: string) => {
      const n = prof.length;
      const ca = prof.reduce((t, p) => t + p[0], 0) / n;
      const cz = prof.reduce((t, p) => t + p[1], 0) / n;
      for (let i = 0; i < n; i++) {
        const [pa, pz] = prof[i];
        const [qa, qz] = prof[(i + 1) % n];
        let na = qz - pz;
        let nz = pa - qa;
        const ma = (pa + qa) / 2 - ca;
        const mz = (pz + qz) / 2 - cz;
        if (na * ma + nz * mz < 0) {
          na = -na;
          nz = -nz;
        }
        const len = Math.hypot(na, nz);
        addFace(
          [
            [pa, b0, pz],
            [qa, b0, qz],
            [qa, b1, qz],
            [pa, b1, pz],
          ],
          [na / len, 0, nz / len],
          colors[i],
        );
      }
      addFace(
        prof.map(([a, z]) => [a, b1, z] as Local),
        [0, 1, 0],
        cap,
      );
      addFace(
        prof.map(([a, z]) => [a, b0, z] as Local),
        [0, -1, 0],
        cap,
      );
    };
    const box = (a0: number, a1: number, b0: number, b1: number, z0: number, z1: number, color: string) => {
      addFace(
        [
          [a0, b0, z1],
          [a1, b0, z1],
          [a1, b1, z1],
          [a0, b1, z1],
        ],
        [0, 0, 1],
        color,
      );
      addFace(
        [
          [a1, b0, z0],
          [a1, b1, z0],
          [a1, b1, z1],
          [a1, b0, z1],
        ],
        [1, 0, 0],
        color,
      );
      addFace(
        [
          [a0, b0, z0],
          [a0, b1, z0],
          [a0, b1, z1],
          [a0, b0, z1],
        ],
        [-1, 0, 0],
        color,
      );
      addFace(
        [
          [a0, b0, z0],
          [a1, b0, z0],
          [a1, b0, z1],
          [a0, b0, z1],
        ],
        [0, -1, 0],
        color,
      );
      addFace(
        [
          [a0, b1, z0],
          [a1, b1, z0],
          [a1, b1, z1],
          [a0, b1, z1],
        ],
        [0, 1, 0],
        color,
      );
    };

    const shadow = [
      [-20.5, -10.5],
      [20.5, -10.5],
      [20.5, 10.5],
      [-20.5, 10.5],
    ].map(([a, b]) => P(v.x + cc * a - ss * b, v.y + ss * a + cc * b, v.ground));
    ctx.beginPath();
    shadow.forEach(([sx, sy], k) => (k ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy)));
    ctx.closePath();
    ctx.fillStyle = `rgba(0,0,0,${0.3 * (v.air ? 0.5 : 1) * alpha})`;
    ctx.fill();

    const beamCone = (b: number) => {
      const [ox, oy, oz] = toW(20.5, b, 4);
      const ex = ox + cc * 150;
      const ey = oy + ss * 150;
      const lx = -ss * 20;
      const ly = cc * 20;
      const wx = -ss * 2.5;
      const wy = cc * 2.5;
      const o = P(ox, oy, oz);
      const e = P(ex, ey, v.ground);
      const grad = ctx.createLinearGradient(o[0], o[1], e[0], e[1]);
      grad.addColorStop(0, `rgba(255,236,170,${0.22 * alpha})`);
      grad.addColorStop(1, "rgba(255,236,170,0)");
      const q = [
        P(ox + wx, oy + wy, oz),
        P(ex + lx, ey + ly, v.ground),
        P(ex - lx, ey - ly, v.ground),
        P(ox - wx, oy - wy, oz),
      ];
      ctx.beginPath();
      q.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    };
    ctx.globalCompositeOperation = "lighter";
    beamCone(-5.5);
    beamCone(5.5);
    ctx.globalCompositeOperation = "source-over";
    const glows: [number, number, number, number, string, number][] = [];
    const setLayer = (n: "body" | "cabin" | "stripe" | "details") => {
      // «stripe» — накладки поверх кабины (полосы на крыше), рисуем последним слоем.
      layer = n === "body" ? body : n === "cabin" ? cabin : details;
    };
    // Габарит одинаковый у всех моделей, поэтому хитбокс, посадка и коллизии не меняются.
    const carApi: ModelApi = {
      pal,
      layer: setLayer,
      body: (prof, b0, b1, colors, cap) => {
        setLayer("body");
        prism(prof as [number, number][], b0, b1, colors || autoBody(prof, pal), cap || pal.side);
      },
      cabinPrism: (prof, b0, b1, colors, cap) => {
        setLayer("cabin");
        prism(prof as [number, number][], b0, b1, colors || autoCabin(prof, pal), cap || pal.cabin);
      },
      face: (verts, n, color) => {
        addFace(verts as Local[], n as Local, color);
      },
      quad: (verts, n, color) => {
        addFace(verts as Local[], n as Local, color);
      },
      box: (a0, a1, b0, b1, z0, z1, color) => box(a0, a1, b0, b1, z0, z1, color),
      detailBox: (a0, a1, b0, b1, z0, z1, color) => box(a0, a1, b0, b1, z0, z1, color),
      wheels: (r = 4, zc = 4, bOut = 10.3) => {
        setLayer("details");
        for (const aw of [-12, 12]) {
          for (const sb of [-1, 1]) {
            const ring: Local[] = [];
            const hub: Local[] = [];
            for (let k = 0; k < 20; k++) {
              const t = (k / 20) * Math.PI * 2;
              ring.push([aw + r * Math.cos(t), sb * bOut, zc + r * Math.sin(t)]);
              hub.push([aw + r * 0.45 * Math.cos(t), sb * (bOut + 0.2), zc + r * 0.45 * Math.sin(t)]);
            }
            addFace(ring, [0, sb, 0], TIRE);
            addFace(hub, [0, sb, 0], HUB);
          }
        }
      },
      arches: (r0, r1, b, color) => {
        setLayer("details");
        for (const a of [-12, 12]) {
          for (const sb of [-1, 1]) {
            const pts: Local[] = [];
            const N = 14;
            const a0 = Math.PI * 0.92;
            const a1 = -Math.PI * 0.08;
            for (let i = 0; i <= N; i++) {
              const t = a0 + (a1 - a0) * (i / N);
              pts.push([a + r1 * Math.cos(t), sb * b, 4 + r1 * Math.sin(t)]);
            }
            for (let i = N; i >= 0; i--) {
              const t = a0 + (a1 - a0) * (i / N);
              pts.push([a + r0 * Math.cos(t), sb * b, 4 + r0 * Math.sin(t)]);
            }
            addFace(pts, [0, sb, 0], color);
          }
        }
      },
      glow: (a, b, z, r, rgb, kk) => glows.push([a, b, z, r, rgb, kk]),
    };
    buildCar(model, pal, carApi);

    for (const layerFaces of [body, cabin]) {
      layerFaces.sort((p, q) => p.depth - q.depth);
      for (const f of layerFaces) poly(f.pts, f.color);
    }
    // Детали рисуем поверх кузова — но только те, что действительно перед ним.
    // Деталь дальнего борта (зеркало, юбка, обвес) иначе проявляется сквозь кузов.
    const planeDepth = (f: Face, px: number, py: number) => {
      const q = f.pts;
      const [x0, y0] = q[0];
      for (let i = 1; i < q.length - 1; i++) {
        const [x1, y1] = q[i];
        const [x2, y2] = q[i + 1];
        const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (Math.abs(det) < 1e-9) continue;
        const u = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / det;
        const v = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / det;
        return f.vd[0] + u * (f.vd[i] - f.vd[0]) + v * (f.vd[i + 1] - f.vd[0]);
      }
      return f.depth;
    };
    const inTri = (q: [number, number][], px: number, py: number) => {
      const [x0, y0] = q[0];
      for (let i = 1; i < q.length - 1; i++) {
        const [x1, y1] = q[i];
        const [x2, y2] = q[i + 1];
        const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (Math.abs(det) < 1e-9) continue;
        const u = ((px - x0) * (y2 - y0) - (x2 - x0) * (py - y0)) / det;
        const v = ((x1 - x0) * (py - y0) - (px - x0) * (y1 - y0)) / det;
        if (u >= -0.001 && v >= -0.001 && u + v <= 1.001) return true;
      }
      return false;
    };
    const solidFaces = body.concat(cabin);
    for (const f of details) {
      const px = f.pts.reduce((t, q) => t + q[0], 0) / f.pts.length;
      const py = f.pts.reduce((t, q) => t + q[1], 0) / f.pts.length;
      let hidden = false;
      for (const sf of solidFaces) {
        if (sf.depth - f.depth < 0.5) continue;
        if (!inTri(sf.pts, px, py)) continue;
        if (planeDepth(sf, px, py) - f.depth > 0.5) {
          hidden = true;
          break;
        }
      }
      if (!hidden) poly(f.pts, f.color);
    }

    const lamp = (a: number, b: number, z: number, r: number, col: string, k: number) => {
      const [wx, wy, wz] = toW(a, b, z);
      const [gx, gy] = P(wx, wy, wz);
      const grd = ctx.createRadialGradient(gx, gy, 0, gx, gy, r * s);
      grd.addColorStop(0, `rgba(${col},${k * alpha})`);
      grd.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(gx, gy, r * s, 0, Math.PI * 2);
      ctx.fill();
    };
    ctx.globalCompositeOperation = "lighter";
    for (const [ga, gb, gz, gr, gcol, gk] of glows) lamp(ga, gb, gz, gr, gcol, gk);
    ctx.globalCompositeOperation = "source-over";
  };

  // проклятье: огонь на сгоревшей машине — языки пламени и дым, лёгкий ветер в одну сторону
  const горит = (x: number, y: number, z: number, seed: number) => {
    const [bx, by] = P(x, y, z);
    for (let k = 0; k < 5; k++) {
      const f = (time * 0.7 + k / 5 + seed) % 1;
      ctx.globalAlpha = alpha * 0.35 * (1 - f);
      ctx.fillStyle = "#1a1212";
      ctx.beginPath();
      ctx.arc(bx + f * 26 * s + Math.sin(seed + k) * 3 * s, by - (14 + f * 46) * s, (5 + f * 12) * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 7; k++) {
      const ox = (k - 3) * 4 * s;
      const h = (18 + 13 * Math.abs(Math.sin(time * 9 + seed + k * 1.9))) * s * (k === 0 || k === 6 ? 0.6 : 1);
      const w = 4.2 * s;
      const tip = ox + h * 0.35 + Math.sin(time * 13 + k + seed) * w * 0.5;
      ctx.beginPath();
      ctx.moveTo(bx + ox - w, by);
      ctx.quadraticCurveTo(bx + ox - w + h * 0.15, by - h * 0.55, bx + tip, by - h);
      ctx.quadraticCurveTo(bx + ox + w + h * 0.15, by - h * 0.55, bx + ox + w, by);
      ctx.closePath();
      ctx.fillStyle = k % 2 ? "rgba(255,110,25,0.85)" : "rgba(255,200,80,0.8)";
      ctx.fill();
      // светлая сердцевина языка
      ctx.beginPath();
      ctx.moveTo(bx + ox - w * 0.45, by);
      ctx.quadraticCurveTo(bx + ox + h * 0.1, by - h * 0.4, bx + ox + (tip - ox) * 0.6, by - h * 0.6);
      ctx.quadraticCurveTo(bx + ox + w * 0.45 + h * 0.1, by - h * 0.3, bx + ox + w * 0.45, by);
      ctx.fillStyle = "rgba(255,245,200,0.55)";
      ctx.fill();
    }
    const мерц = 0.85 + 0.15 * Math.sin(time * 17 + seed * 9);
    const grd = ctx.createRadialGradient(bx, by - 8 * s, 0, bx, by - 8 * s, 60 * s);
    grd.addColorStop(0, `rgba(255,150,50,${(0.55 * мерц).toFixed(3)})`);
    grd.addColorStop(0.4, `rgba(255,90,20,${(0.25 * мерц).toFixed(3)})`);
    grd.addColorStop(1, "rgba(255,60,0,0)");
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(bx, by - 8 * s, 60 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  };

  const drawPoliceCar = (pr: Prop) => {
    ctx.globalAlpha = alpha;
    if (проклятыйЗаезд) {
      // пятно света от огня на асфальте под машиной
      const [gx, gy] = P(pr.x, pr.y, pr.lift);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.translate(gx, gy); ctx.scale(1, 0.55);
      const пятно = ctx.createRadialGradient(0, 0, 0, 0, 0, 70 * s);
      пятно.addColorStop(0, `rgba(255,110,30,${(0.45 + 0.08 * Math.sin(time * 15 + pr.idx)).toFixed(3)})`);
      пятно.addColorStop(1, "rgba(255,60,0,0)");
      ctx.fillStyle = пятно;
      ctx.beginPath(); ctx.arc(0, 0, 70 * s, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    drawVehicle({ x: pr.x, y: pr.y, z: pr.lift, h: policeAxis(pr.dir), roll: pr.tilt, pitch: 0, ground: pr.lift, air: false }, проклятыйЗаезд ? BURNT_PAL : COP_PAL, !проклятыйЗаезд);
    if (проклятыйЗаезд) горит(pr.x, pr.y, pr.lift + 9, pr.idx * 0.37);
  };

  const drawBarrier = (pr: Prop) => {
    const flying = pr.state === "flying";
    const z0 = flying ? pr.z : pr.lift;
    ctx.globalAlpha = alpha * (flying ? clamp01((DRIFT.propLife - pr.age) / 0.6) : 1);
    const a = policeAxis(pr.dir) + pr.rot;
    const hx = Math.cos(a) * DRIFT.policeHalf;
    const hy = Math.sin(a) * DRIFT.policeHalf;
    const ax = pr.x - hx;
    const ay = pr.y - hy;
    const bx = pr.x + hx;
    const by = pr.y + hy;
    const fenceH = 7;
    const panels = 4;
    for (let k = 0; k < panels; k++) {
      const t0 = k / panels;
      const t1 = (k + 1) / panels;
      const x0 = ax + (bx - ax) * t0;
      const y0 = ay + (by - ay) * t0;
      const x1 = ax + (bx - ax) * t1;
      const y1 = ay + (by - ay) * t1;
      poly([P(x0, y0, z0), P(x1, y1, z0), P(x1, y1, z0 + fenceH), P(x0, y0, z0 + fenceH)], k % 2 ? "#f2f2f2" : "#e0482b");
    }
    const [t0x, t0y] = P(ax, ay, z0 + fenceH);
    const [t1x, t1y] = P(bx, by, z0 + fenceH);
    ctx.beginPath();
    ctx.moveTo(t0x, t0y);
    ctx.lineTo(t1x, t1y);
    ctx.strokeStyle = "#2b2b2b";
    ctx.lineWidth = 1.2 * s;
    ctx.stroke();
    ctx.globalAlpha = alpha;
  };

  const drawProp = (pr: Prop) => {
    if (pr.kind === "police") {
      drawPoliceCar(pr);
      return;
    }
    if (pr.kind === "barrier") {
      drawBarrier(pr);
      return;
    }
    const shape = PROP_SHAPE[pr.kind];
    ctx.globalAlpha = alpha * (pr.state === "flying" ? clamp01((DRIFT.propLife - pr.age) / 0.6) : 1);
    const z0 = pr.state === "flying" ? pr.z : pr.lift;
    const z1 = z0 + shape.h;
    const c = Math.cos(pr.rot);
    const sn = Math.sin(pr.rot);
    const at = (a: number, b: number, k = 1): [number, number] => [
      pr.x + (c * a - sn * b) * k,
      pr.y + (sn * a + c * b) * k,
    ];
    const ring = shape.ring.map(([a, b]) => at(a, b));
    const n = ring.length;
    const faces: { ax: number; ay: number; bx: number; by: number; d: number; color: string }[] = [];
    for (let i = 0; i < n; i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[(i + 1) % n];
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      let nx = by - ay;
      let ny = ax - bx;
      const len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      if (nx * (mx - pr.x) + ny * (my - pr.y) < 0) {
        nx = -nx;
        ny = -ny;
      }
      if (nx + ny <= 0) continue;
      const lit = 0.7 + 0.3 * clamp01(nx * 0.5 + ny * 0.5);
      faces.push({ ax, ay, bx, by, d: mx + my, color: shadeHex(shape.side, lit) });
    }
    faces.sort((a, b) => a.d - b.d);
    const seam = shadeHex(shape.side, 0.5);
    const hi = "rgba(255,240,215,0.45)";
    for (const f of faces) {
      poly([P(f.ax, f.ay, z0), P(f.bx, f.by, z0), P(f.bx, f.by, z1), P(f.ax, f.ay, z1)], f.color);
      const seg = (t0: number, za: number, t1: number, zb: number, col: string, w: number) => {
        const p0 = P(f.ax + (f.bx - f.ax) * t0, f.ay + (f.by - f.ay) * t0, za);
        const p1 = P(f.ax + (f.bx - f.ax) * t1, f.ay + (f.by - f.ay) * t1, zb);
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.strokeStyle = col;
        ctx.lineWidth = w * s;
        ctx.stroke();
      };
      if (pr.kind === "barrel") {
        seg(0, z0 + 3, 1, z0 + 3, seam, 1.4);
        seg(0, z1 - 3, 1, z1 - 3, seam, 1.4);
        seg(0.3, z0 + 2, 0.3, z1 - 2, hi, 1.2);
      } else if (pr.kind === "crate") {
        seg(0, z0 + shape.h / 3, 1, z0 + shape.h / 3, seam, 1);
        seg(0, z0 + (2 * shape.h) / 3, 1, z0 + (2 * shape.h) / 3, seam, 1);
        seg(0.5, z0, 0.5, z1, seam, 0.8);
      } else {
        for (const t of [0.2, 0.4, 0.6, 0.8]) seg(t, z0 + 1, t, z1 - 3, seam, 0.8);
        seg(0, z1 - 2, 1, z1 - 2, seam, 1);
      }
    }
    const topP = ring.map(([x, y]) => P(x, y, z1));
    poly(topP, shape.top);
    if (pr.kind === "barrel") {
      poly(
        shape.ring.map(([a, b]) => {
          const [x, y] = at(a, b, 0.55);
          return P(x, y, z1);
        }),
        "#6b3218",
      );
    } else if (pr.kind === "crate") {
      ctx.beginPath();
      ctx.moveTo(topP[0][0], topP[0][1]);
      ctx.lineTo(topP[2][0], topP[2][1]);
      ctx.moveTo(topP[1][0], topP[1][1]);
      ctx.lineTo(topP[3][0], topP[3][1]);
      ctx.strokeStyle = seam;
      ctx.lineWidth = s;
      ctx.stroke();
    } else {
      poly(
        shape.ring.map(([a, b]) => {
          const [x, y] = at(a, b, 0.6);
          return P(x, y, z1);
        }),
        "#2d352b",
      );
      ctx.beginPath();
      const [kx, ky] = P(pr.x, pr.y, z1 + 1);
      ctx.arc(kx, ky, 1.6 * s, 0, Math.PI * 2);
      ctx.fillStyle = "#8a9286";
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
  };

  const near = routePts(g.track, g.route)[g.idx];
  const carBehind = g.phase === "fall" && g.x + g.y > near.x + near.y;
  const behindCop = (c: Cop) => c.phase === "fall" && c.x + c.y > routePts(g.track, c.route)[c.idx].x + routePts(g.track, c.route)[c.idx].y;
  const wrecked = g.phase === "boom" || (g.phase === "over" && g.health === 0);
  const drawFlames = (x: number, y: number, z: number) => {
    const f = Math.floor(time * 14);
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 9; k++) {
      const seed = k * 1.37 + f * 0.61;
      const [fx, fy] = P(x + (hash(seed) - 0.5) * 30, y + (hash(seed + 3.1) - 0.5) * 12, z + 6 + hash(seed + 7.7) * 22);
      const R = (5 + hash(seed + 11.3) * 7) * s;
      const grd = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
      grd.addColorStop(0, `rgba(255,230,140,${(0.9 * alpha).toFixed(3)})`);
      grd.addColorStop(0.45, `rgba(255,120,30,${(0.7 * alpha).toFixed(3)})`);
      grd.addColorStop(1, "rgba(200,30,0,0)");
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(fx, fy, R, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  };
  const drawPlayer = () => {
    const revive = g.phase === "rewind" ? Math.min(1, g.rewindT * 3.2) : 1;
    const blink = g.phase === "rewind" && Math.random() < 0.25 ? 0.25 : 1;
    ctx.globalAlpha = alpha * revive * blink;
    drawVehicle(
      g,
      wrecked ? WRECK_PAL : PLAYER_PALS[g.paint],
      false,
      g.bumpers && !wrecked,
      g.sideSkirts && !wrecked,
      g.model,
    );
    ctx.globalAlpha = alpha;
    if (wrecked) drawFlames(g.x, g.y, g.z);
    if (g.invulnT > 0 && g.phase === "play") {
      const [px, py] = P(g.x, g.y, g.z + 4);
      const pulse = 0.4 + 0.25 * Math.sin(time * 14);
      ctx.beginPath();
      ctx.arc(px, py, (26 + 4 * Math.sin(time * 9)) * s, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(130,225,255,${pulse.toFixed(3)})`;
      ctx.lineWidth = 2.5 * s;
      ctx.stroke();
    }
  };
  const drawCoin = (p: Pt, i: number) => {
    if (!p.coin || p.taken || !dotVisible(p.x, p.y, p.lift)) return;
    const [sx, sy] = P(p.x, p.y, p.lift + 2 + Math.abs(Math.sin(time * 4 + i)) * 3);
    const size = 16 * s;
    if (CHIP.complete && CHIP.naturalWidth > 0) {
      ctx.drawImage(CHIP, sx - size / 2, sy - size / 2, size, size);
      return;
    }
    ctx.beginPath();
    ctx.arc(sx, sy, 7 * s, 0, Math.PI * 2);
    ctx.fillStyle = "#ffc93c";
    ctx.fill();
  };
  const drawRepairs = () => {
    for (const r of g.track.repairs) {
      if (r.taken || r.idx < from || r.idx > to) continue;
      const z = g.track.pts[r.idx].lift + 16 + Math.sin(time * 2.5 + r.idx) * 3;
      if (!dotVisible(r.x, r.y, z, 40)) continue;
      const [gx, gy] = P(r.x, r.y, z);
      const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, 26 * s);
      glow.addColorStop(0, "rgba(120,255,150,0.75)");
      glow.addColorStop(1, "rgba(120,255,150,0)");
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(gx, gy, 26 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      if (WRENCH.complete && WRENCH.naturalWidth > 0) {
        const size = 30 * s;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(Math.sin(time * 1.5 + r.idx) * 0.25);
        ctx.drawImage(WRENCH, -size / 2, -size / 2, size, size);
        ctx.restore();
        continue;
      }
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(Math.PI / 4 + Math.sin(time * 1.5 + r.idx) * 0.2);
      ctx.lineCap = "round";
      ctx.strokeStyle = "#c9ffd6";
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(0, -2 * s);
      ctx.lineTo(0, 9 * s);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -6 * s, 4.5 * s, -Math.PI / 2 + 0.6, (Math.PI * 3) / 2 - 0.6);
      ctx.stroke();
      ctx.restore();
    }
  };
  if (carBehind) drawPlayer();
  for (const c of g.cops) if (behindCop(c)) drawVehicle(c, COP_PAL, true);

  if (!учебка) {
    // зона обвала: дорога трескается на осколки, они по одному проваливаются в лаву
    const осколки: { arr: Pt[]; о: Осколок; d: number }[] = [];
    if (rfs > rf) {
      for (let b = Math.floor((rf - ГЛУБИНА_ПАДЕНИЯ - 6) / БЛОК); b <= Math.floor((rfs + 4) / БЛОК); b++) {
        const j = Math.max(0, Math.min(to - 1, b * БЛОК));
        for (const о of осколкиБлока(b)) {
          const d = rf - о.t; // >0 — сколько сегментов назад упал
          if (d > ГЛУБИНА_ПАДЕНИЯ) continue;
          for (const arr of routesAt(j)) осколки.push({ arr, о, d });
        }
      }
    }
    const точка = (arr: Pt[], q: [number, number], dz: number) => {
      const i = Math.max(0, Math.min(arr.length - 2, Math.floor(q[0])));
      return segPoint(arr, i, q[0] - i, q[1], dz);
    };
    const контур = (arr: Pt[], p: [number, number][], dz: number) => {
      const out: [number, number][] = [];
      for (let k = 0; k < p.length; k++) {
        const a = p[k], b = p[(k + 1) % p.length];
        const n = Math.max(1, Math.ceil(Math.abs(b[0] - a[0]) / 0.3));
        for (let m = 0; m < n; m++) out.push(точка(arr, [a[0] + (b[0] - a[0]) * m / n, a[1] + (b[1] - a[1]) * m / n], dz));
      }
      return out;
    };
    // упавшие — тонут, тускнеют и наклоняются
    for (const { arr, о, d } of осколки) {
      if (d <= 0) continue;
      const k = d / ГЛУБИНА_ПАДЕНИЯ;
      const z = -WALL_H - d * d * 0.7 - d * 2;
      ctx.globalAlpha = alpha * (1 - k);
      poly(контур(arr, о.p, z - WALL_H), "#120806");
      poly(контур(arr, о.p, z), `rgb(${Math.round(42 + 120 * (1 - k) * о.h)},${Math.round(30 + 20 * (1 - k))},${Math.round(30 - 10 * k)})`);
    }
    ctx.globalAlpha = alpha;
    // целые — боковина (асфальт — поверх целой дороги, чтобы граница была рваной, а не прямой)
    const дрожьО = (о: Осколок, d: number) => (d > -2 ? Math.sin(time * 40 + о.h * 50) * (2 + d) * 0.5 : 0);
    for (const { arr, о, d } of осколки) {
      if (d > 0) continue;
      poly(контур(arr, о.p, -WALL_H + дрожьО(о, d)), "#140806");
    }
    roadPath(-WALL_H);
    ctx.fillStyle = проклятыйЗаезд ? "#140806" : WALL;
    ctx.fill();
    roadPath(0);
    ctx.lineJoin = "round";
    ctx.strokeStyle = проклятыйЗаезд ? "#ff6a24" : ROAD_EDGE;
    ctx.lineWidth = 2.4 * s;
    ctx.stroke();
    ctx.fillStyle = проклятыйЗаезд ? "#2a2324" : ASPHALT;
    ctx.fill();
    for (const { arr, о, d } of осколки) {
      if (d > 0) continue;
      poly(контур(arr, о.p, дрожьО(о, d)), "#2a2324");
    }
    ctx.globalCompositeOperation = "lighter";
    ctx.lineJoin = "round";
    for (const { arr, о, d } of осколки) {
      if (d > 0 || d < -ЗОНА_ОБВАЛА) continue;
      const k = Math.max(0, 1 + d / ЗОНА_ОБВАЛА);
      const q = контур(arr, о.p, 0);
      ctx.beginPath(); addQuad(q);
      ctx.strokeStyle = `rgba(255,${Math.round(80 + 90 * k)},30,${(0.25 + 0.6 * k * (0.75 + 0.25 * Math.sin(time * 9 + о.h * 20))).toFixed(3)})`;
      ctx.lineWidth = (0.8 + 1.6 * k) * s;
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "source-over";
    const крапинки = (от: number, до: number) => {
      for (const light of [false, true]) {
        ctx.beginPath();
        for (let i = от; i < до; i++) {
          for (const arr of routesAt(i)) {
            for (let j = 0; j < 6; j++) {
              if (hash(i * 11 + j) > 0.5 !== light) continue;
              const [sx, sy] = segPoint(arr, i, (j + 0.2 + 0.6 * hash(i * 5 + j)) / 6, -0.85 + 1.7 * hash(i * 7 + j + 0.5), 0);
              const r = (0.6 + 1.1 * hash(i * 3 + j)) * s;
              ctx.moveTo(sx + r, sy);
              ctx.arc(sx, sy, r, 0, Math.PI * 2);
            }
          }
        }
        ctx.fillStyle = light ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.45)";
        ctx.fill();
      }
    };
    крапинки(rfs, to);
    // и на целых осколках зоны трещин — чтобы асфальт не обрывался ровной строчкой
    if (rfs > rf) {
      ctx.save();
      ctx.beginPath();
      for (const { arr, о, d } of осколки) if (d <= 0) addQuad(контур(arr, о.p, 0));
      ctx.clip();
      крапинки(Math.max(from, rf - 2), rfs);
      ctx.restore();
    }
  }

  const drawCopGlow = (c: Cop) => {
    const k = (Math.sin(time * 16 + c.idx) + 1) / 2;
    const fx = Math.cos(c.h);
    const fy = Math.sin(c.h);
    const blob = (x: number, y: number, z: number, r: number, col: string, a: number) => {
      const [gx, gy] = P(x, y, z);
      const grd = ctx.createRadialGradient(gx, gy, 0, gx, gy, r * s);
      grd.addColorStop(0, `rgba(${col},${a})`);
      grd.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(gx, gy, r * s, 0, Math.PI * 2);
      ctx.fill();
    };
    blob(c.x - fy * 9, c.y + fx * 9, c.ground + 1, 90, "255,30,30", 0.7 * k);
    blob(c.x + fy * 9, c.y - fx * 9, c.ground + 1, 90, "30,110,255", 0.7 * (1 - k));
    blob(c.x - fy * 5, c.y + fx * 5, c.ground + 18, 34, "255,30,30", 0.95 * k);
    blob(c.x + fy * 5, c.y - fx * 5, c.ground + 18, 34, "30,110,255", 0.95 * (1 - k));
  };
  ctx.globalCompositeOperation = "lighter";
  for (const c of g.cops) if (c.phase !== "fall") drawCopGlow(c);
  ctx.globalCompositeOperation = "source-over";
  const CREST_BANDS = 10;
  for (let b = 1; b <= (учебка ? 0 : CREST_BANDS); b++) {
    ctx.beginPath();
    for (let i = rfs; i < to; i++) {
      for (const arr of routesAt(i)) {
        const crest = clamp01(((arr[i].lift + arr[i + 1].lift) / 2) / DRIFT.rampHeight);
        if (Math.ceil(crest * CREST_BANDS) !== b) continue;
        addQuad(segQuad(arr, i, 0));
      }
    }
    ctx.fillStyle = `rgba(255,255,255,${((0.3 * b) / CREST_BANDS).toFixed(3)})`;
    ctx.fill();
  }

  const drawMarks = (list: Mark[]) => {
    ctx.strokeStyle = "rgba(25,25,30,0.8)";
    ctx.lineWidth = 4 * s;
    for (let k = 1; k < list.length; k++) {
      const m0 = list[k - 1];
      const m1 = list[k];
      if (!m0.on || !m1.on) continue;
      const a0 = P(m0.ax, m0.ay, m0.z);
      const a1 = P(m1.ax, m1.ay, m1.z);
      const b0 = P(m0.bx, m0.by, m0.z);
      const b1 = P(m1.bx, m1.by, m1.z);
      ctx.beginPath();
      ctx.moveTo(a0[0], a0[1]);
      ctx.lineTo(a1[0], a1[1]);
      ctx.moveTo(b0[0], b0[1]);
      ctx.lineTo(b1[0], b1[1]);
      ctx.stroke();
    }
  };
  drawMarks(g.marks);
  for (const c of g.cops) if (c.phase !== "fall") drawMarks(c.marks);

  for (const l of g.leaves) {
    const L = LITTER[l.tone];
    const fade = l.fly ? clamp01(1 - l.age / DRIFT.leafLife) : 1;
    const c = Math.cos(l.rot);
    const sn = Math.sin(l.rot);
    const at = (a: number, b: number): [number, number] =>
      P(l.x + c * a - sn * b, l.y + sn * a + c * b, l.z + 0.5);
    const { w, h } = L;
    const outline: [number, number][] =
      L.kind === "bag"
        ? [[-w, -h * 0.6], [w * 0.4, -h], [w, -h * 0.2], [w * 0.7, h], [-w * 0.2, h * 0.9], [-w, h * 0.3]]
        : L.kind === "pack"
          ? [[-w, -h], [w, -h], [w * 0.8, 0], [w, h], [-w, h], [-w * 0.8, 0]]
          : [[-w, -h], [w, -h], [w, h], [-w, h]];
    ctx.beginPath();
    outline.forEach(([a, b], k) => {
      const [px, py] = at(a, b);
      if (k) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
    ctx.globalAlpha = alpha * fade * 0.8;
    ctx.fillStyle = L.color;
    ctx.fill();
    if (L.kind === "bag") {
      ctx.strokeStyle = "rgba(90,120,140,0.6)";
      ctx.lineWidth = 0.7 * s;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = alpha;
  for (let i = rf; i <= to; i++) {
    drawCoin(pts[i], i);
    if (alt[i] !== pts[i]) drawCoin(alt[i], i + 0.5);
  }
  drawRepairs();

  for (const pr of g.track.props) {
    if (rf <= pr.idx && pr.idx <= to && dotVisible(pr.x, pr.y, pr.z, 120)) drawProp(pr);
  }

  for (const d of g.splash) {
    const [dx, dy] = P(d.x, d.y, d.z);
    const k = d.age / d.life;
    ctx.beginPath();
    ctx.arc(dx, dy, (2.4 * (1 - k) + 0.9) * s, 0, Math.PI * 2);
    ctx.fillStyle = проклятыйЗаезд ? `rgba(255,${Math.round(120 + 100 * (1 - k))},40,${((1 - k) * alpha).toFixed(3)})` : `rgba(215,240,255,${((1 - k) * alpha).toFixed(3)})`;
    ctx.fill();
  }
  for (const sp of g.sparks) {
    const [sx, sy] = P(sp.x, sp.y, sp.z);
    const k = sp.age / sp.life;
    ctx.beginPath();
    ctx.arc(sx, sy, (2.4 * (1 - k) + 0.8) * s, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,${Math.round(200 + 55 * (1 - k))},${k < 0.5 ? 120 : 60},${1 - k})`;
    ctx.fill();
  }

  if (g.phase === "boom") {
    const k = Math.min(1, g.boomT / 0.6);
    const [fx, fy] = P(g.x, g.y, g.z + 10);
    const R = (30 + 70 * k) * s;
    const grd = ctx.createRadialGradient(fx, fy, 0, fx, fy, R);
    grd.addColorStop(0, `rgba(255,250,210,${(1 - k * 0.7).toFixed(3)})`);
    grd.addColorStop(0.4, `rgba(255,170,40,${(0.9 * (1 - k)).toFixed(3)})`);
    grd.addColorStop(1, "rgba(255,60,0,0)");
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(fx, fy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  for (const p of g.smoke) {
    if (!dotVisible(p.x, p.y, p.z, 40)) continue;
    const [sx, sy] = P(p.x, p.y, p.z);
    const k = p.age / p.life;
    ctx.beginPath();
    ctx.arc(sx, sy, p.r * s * (1 + k * 2.2), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${p.shade},${p.shade},${p.shade},${0.48 * (1 - k) * alpha})`;
    ctx.fill();
  }

  for (const c of g.cops) if (!behindCop(c)) drawVehicle(c, COP_PAL, true);
  if (!carBehind) drawPlayer();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const pop of g.pops) {
    const k = pop.age / DRIFT.popLife;
    const [px, py] = P(pop.x, pop.y, pop.z + k * 40);
    const a = (1 - k) * alpha;
    if (a <= 0.01) continue;
    ctx.font = `900 ${Math.round((pop.small ? 13 : 16) * s)}px system-ui, sans-serif`;
    ctx.globalAlpha = a;
    ctx.fillStyle = pop.color;
    ctx.fillText(pop.label, px, py);
  }
  ctx.globalAlpha = 1;
  if (g.phase === "play") {
    const [hx, hy] = P(g.x, g.y, g.z + 40);
    const bw = 44 * s;
    const bh = 5 * s;
    const frac = g.health / g.maxHealth;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(hx - bw / 2, hy - bh / 2, bw, bh);
    ctx.fillStyle = frac > 0.4 ? "#7bd88f" : frac > 0.2 ? "#f5c542" : "#ff5a4e";
    ctx.fillRect(hx - bw / 2, hy - bh / 2, bw * frac, bh);
  }
  const dying = g.pendingRevive && (g.phase === "fall" || g.phase === "boom");
  if (g.phase === "rewind" || dying) {
    const k = g.phase === "rewind"
      ? clamp01(g.rewindT / DRIFT.rewindTime)
      : clamp01(g.deadT / DRIFT.rewindDelay);
    const power = g.phase === "rewind" ? 1 - k * 0.6 : 0.5 * k;
    ctx.globalAlpha = 1;
    // лёгкие помехи: зерно, полосы развёртки, бегущий блик
    const grains = Math.round(120 * power);
    for (let i = 0; i < grains; i++) {
      const nx = Math.random() * W;
      const ny = Math.random() * H;
      const a = (0.05 + Math.random() * 0.16) * power;
      ctx.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a.toFixed(3)})` : `rgba(0,0,0,${a.toFixed(3)})`;
      ctx.fillRect(nx, ny, 1 + Math.random() * 2, 1 + Math.random() * 1.5);
    }
    for (let i = 0; i < 5; i++) {
      const ny = Math.random() * H;
      ctx.fillStyle = `rgba(255,255,255,${((0.04 + Math.random() * 0.1) * power).toFixed(3)})`;
      ctx.fillRect(0, ny, W, 1 + Math.random() * 2.5);
    }
    if (g.phase === "rewind") {
      const scan = (k * 1.5 - 0.25) * H;
      ctx.fillStyle = `rgba(255,255,255,${(0.1 * power).toFixed(3)})`;
      ctx.fillRect(0, scan, W, 22);
      const size = Math.round(Math.min(W, H) * 0.05);
      ctx.font = `900 ${size}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = size * 0.22;
      ctx.strokeStyle = `rgba(0,0,0,${(0.8 * power).toFixed(3)})`;
      ctx.strokeText("◀◀ ПЕРЕМОТКА", W / 2, H * 0.24);
      ctx.fillStyle = `rgba(255,255,255,${power.toFixed(3)})`;
      ctx.fillText("◀◀ ПЕРЕМОТКА", W / 2, H * 0.24);
    }
  }
  ctx.globalAlpha = 1;
  if (проклятыйЗаезд && !учебка) {
    // жар по краям и искры, летящие вверх
    const в = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    в.addColorStop(0, "rgba(60,0,0,0)");
    в.addColorStop(1, "rgba(70,6,0,0.55)");
    ctx.fillStyle = в;
    ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 40; k++) {
      const x = (hash(k * 7.1) * W + Math.sin(time * 1.3 + k) * 18) % W;
      const y = H - ((time * (30 + hash(k * 3.3) * 50) + hash(k * 9.7) * H) % H);
      ctx.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(time * 5 + k));
      ctx.fillStyle = k % 3 ? "#ff8a3a" : "#ffd27a";
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}

export default function DriftBoss() {
  const { user, change, telegramId } = useUser();
  const { бонус, мастерство, начатьЗабег, начислить, шкала, результат, потолок } = useMastery("drift");
  const navigate = useNavigate();
  useNoSwipes();

  const [проклято] = useState(() => проклятаяПартия("drift")); // лава вместо воды, режим выбирают над списком игр
  проклятыйЗаезд = проклято;
  const колонка = колонкаРекорда("drift", "best_drift_boss", проклято); // у проклятого — свой рекорд
  задатьПроклятьеДрифта(проклято);
  // в проклятом заезде навыки не работают
  const открытые = new Set(проклято ? [] : открытыеНавыки("drift", мастерство.уровень).map((н) => н.id));
  const навыкиДрифта: НавыкиДрифта = {
    прочность: открытые.has("durability") || открытые.has("durabilityPlus"),
    прочностьПлюс: открытые.has("durabilityPlus"),
    страховка: открытые.has("insurancePlus") ? 2 : открытые.has("insurance") ? 1 : 0,
    коллекционер: открытые.has("collectorPlus") ? 2 : открытые.has("collector") ? 1.5 : 1,
  };

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scoreRef = useRef<HTMLSpanElement>(null);
  const gameRef = useRef<Game | null>(null);
  const навыкиRef = useRef(навыкиДрифта);
  // Ротация моделей: каждый заезд — следующая машина (счётчик в driftBoss.ts,
  // живёт на уровне модуля и не сбрасывается при перемонтировании экрана).
  // Цвет краски остаётся случайным — он выбирается в createGame.
  навыкиRef.current = навыкиДрифта;
  const statusRef = useRef<Status>("menu");
  const holdingRef = useRef(false);
  const [status, setStatus] = useState<Status>("menu");
  // Онбординг: -1 — выключен, 0..1 — активный шаг, 2 — праздник.
  const [туториалШаг, setТуториалШаг] = useState(-1);
  const [туториалРежим, setТуториалРежим] = useState(false);
  const [вышел, setВышел] = useState(false); // заезд завершён кнопкой «Выйти»
  const туториалШагRef = useRef(-1);
  const туториалРежимRef = useRef(false);
  const туториалНакоплено = useRef(0);
  const туториалКольцо = useRef<SVGCircleElement>(null);
  const туториалПроцент = useRef<HTMLSpanElement>(null);
  const [итог, setИтог] = useState<Итог | null>(null);
  const [сложность, setСложность] = useState<СложностьДрифта>("normal");
  const сложностьRef = useRef<СложностьДрифта>("normal");
  сложностьRef.current = сложность;

  const свежее = useRef({ user, change, начислить, бонус, потолок });
  свежее.current = { user, change, начислить, бонус, потолок };

  const завершить = async (очки: number, режим: СложностьДрифта = "normal") => {
    const { user: u, change: изменить, начислить: начислитьМастерство, потолок: пт } = свежее.current;
    if (!u) return;
    const правила = ДРИФТ_СЛОЖНОСТИ[режим];
    const расчёт = посчитатьНаградуДрифта(очки, u.salary_level);
    const множ = множительФишек("drift", проклято && режим !== "training"); // проклятый заезд платит больше за те же очки
    const пот = пт(расчёт.итого * правила.множительНаград * множ); // мягкий потолок партии (useMastery)
    const награда = {
      // «За забег» в итогах: фишки за очки (без прокачки ЗП и бонусов — они строками ниже), тренировка ×0.1, потолок
      сумма: расчёт.сумма * правила.множительНаград * множ * пот.k,
      бонусПроц: расчёт.бонусПроц,
      // Тренировка приносит фишки с множителем 0.1.
      итого: пот.итого,
    };
    const прежний = u[колонка] ?? 0;
    // Заезд в режиме, который не идёт в рекорды, рекорд не трогает и в базу
    // ничего про него не пишет.
    const рекорд = итогРекорда(очки, режим, прежний);
    const новыйРекорд = рекорд.новый;
    // Живая лента админки: сам заезд и, если личный рекорд побит, отдельная строка про рекорд.
    // В тренировке итогРекорда не считает рекорд, поэтому второй строки не будет.
    журнал({ вид: проклято ? "проклятая" : "игра", игра: "drift", очки, фишки: награда.итого });
    if (новыйРекорд) журнал({ вид: "рекорд", игра: "drift", очки, соперник: String(прежний) });
    setИтог({
      очки,
      награда,
      личный: рекорд.личный,
      сохранение: "идёт",
      очкиПроклятий: 0,
      безРекорда: !рекорд.вРекордах,
      предупреждение: рекорд.вРекордах ? undefined : `${правила.название} режим: фишки ×${правила.множительНаград}, рекорд не учитывается`,
    });
    if (рекорд.вРекордах) результат(очки); // престиж: опыт — очки заезда (тренировка не в счёт)
    const очкиП = проклято && рекорд.вРекордах ? очкиЗаПартию("drift", расчёт.сумма * правила.множительНаград, бонусКостей(u), множительПути(u)) : 0;
    const прибавка = прибавкаОчков("drift", очкиП);
    setИтог((x) => (x ? { ...x, очкиПроклятий: очкиП } : x));
    try {
      начислитьМастерство(награда.итого);
      const записьРекорда = рекорд.значение !== null ? { [колонка]: рекорд.значение } : {};
      if (награда.итого > 0 || новыйРекорд || очкиП > 0) await изменить(послеДолга({ chips: награда.итого }), записьРекорда, прибавка);
      setИтог((x) => (x ? { ...x, сохранение: "готово" } : x));
    } catch (e: any) {
      if (новыйРекорд && нетКолонки(e, колонка)) {
        try {
          await изменить(послеДолга({ chips: награда.итого }), {}, прибавка);
          setИтог((x) => (x ? { ...x, сохранение: "готово", предупреждение: проклято ? Т.предупреждения.проклятый : Т.предупреждения.дрифт } : x));
        } catch (e2: any) {
          setИтог((x) => (x ? { ...x, сохранение: "ошибка", текстОшибки: e2?.message } : x));
        }
      } else {
        setИтог((x) => (x ? { ...x, сохранение: "ошибка", текстОшибки: e?.message } : x));
      }
    }
  };
  const завершитьRef = useRef(завершить);
  завершитьRef.current = завершить;

  const старт = (принудительно?: СложностьДрифта) => {
    // Принудительный режим приходит только из онбординга: клик по кнопке
    // прилетит объектом события, поэтому проверяем именно строку.
    const режимСтарта: СложностьДрифта = typeof принудительно === "string"
      ? принудительно
      : туториалРежимRef.current ? "tutorial" : сложностьRef.current;
    if (режимСтарта === "tutorial") {
      туториалНакоплено.current = 0;
      туториалШагRef.current = 0;
      setТуториалШаг(0);
    }
    gameRef.current = createGame(навыкиRef.current, взятьМодель(), режимСтарта);
    if (режимСтарта !== "tutorial") {
      стат("plays_drift");
      начатьЗабег();
    }
    setИтог(null);
    setВышел(false);
    statusRef.current = "play";
    setStatus("play");
  };

  const начатьТуториал = () => {
    туториалПоказанВСессии = true;
    туториалРежимRef.current = true;
    setТуториалРежим(true);
    старт("tutorial");
  };

  const выйтиИзТуториала = () => {
    туториалОтметить(telegramId);
    туториалШагRef.current = -1;
    туториалРежимRef.current = false;
    туториалНакоплено.current = 0;
    setТуториалШаг(-1);
    setТуториалРежим(false);
    holdingRef.current = false;
    setСложность("normal");
    сложностьRef.current = "normal";
    gameRef.current = createGame(навыкиRef.current, взятьМодель(), "normal");
    statusRef.current = "menu";
    setStatus("menu");
    setИтог(null);
  };

  const нажатие = () => {
    if (statusRef.current === "play") holdingRef.current = true;
  };

  useEffect(() => {
    const blockTouch = (e: TouchEvent) => {
      if (statusRef.current !== "play") return;
      // preventDefault отменяет синтетический click, поэтому тапы по кнопкам пропускаем как есть:
      // иначе на телефоне анимация нажатия есть, а обработчик не вызывается.
      const цель = e.target as Element | null;
      if (цель && typeof цель.closest === "function" && цель.closest("button, a, [data-ui]")) return;
      e.preventDefault();
    };
    const blockSelect = (e: Event) => e.preventDefault();
    window.addEventListener("touchstart", blockTouch, { passive: false });
    document.addEventListener("selectstart", blockSelect);
    return () => {
      window.removeEventListener("touchstart", blockTouch);
      document.removeEventListener("selectstart", blockSelect);
    };
  }, []);

  // Первый заход — сразу в онбординг; дальше только по кнопке из меню.
  useEffect(() => {
    if (туториалПоказанВСессии || туториалПройден(telegramId)) return;
    try {
      начатьТуториал();
    } catch (e) {
      // Обучение не должно валить экран: при сбое спокойно остаёмся в меню,
      // а войти в обучение можно кнопкой «Как играть».
      console.warn("drift tutorial: start failed", e);
      statusRef.current = "menu";
      setStatus("menu");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (туториалШаг !== 2) return;
    хаптикУведомление("success");
    туториалОтметить(telegramId);
    const таймер = setTimeout(() => {
      туториалШагRef.current = -1;
      setТуториалШаг(-1);
    }, ТУТОРИАЛ_ЭКРАН.успехМс);
    return () => clearTimeout(таймер);
  }, [туториалШаг]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let W = 0;
    let H = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = canvas.clientWidth;
      H = canvas.clientHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const release = () => {
      holdingRef.current = false;
    };
    const keyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      if (!e.repeat) нажатие();
    };
    const keyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") release();
    };
    window.addEventListener("resize", resize);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("keydown", keyDown);
    window.addEventListener("keyup", keyUp);

    let raf = 0;
    let last = performance.now();
    let time = 0;
    let bw = 0;
    let stampAt = 0;
    const frame = (now: number) => {
      const dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      time += dt;
      // Заглушка для меню: рисуем базовую машину, ротацию не занимаем.
      if (!gameRef.current) gameRef.current = createGame(навыкиRef.current, 0);
      const g = gameRef.current;
      const slow = g.slowT > 0;
      if (slow) g.slowT = Math.max(0, g.slowT - dt);
      const gdt = slow ? dt * DRIFT.slowmoScale : dt;
      if (statusRef.current === "play") {
        step(g, holdingRef.current, gdt);
        if (g.phase === "over") {
          statusRef.current = "stamp";
          stampAt = time;
          holdingRef.current = false;
          setStatus("stamp");
          void завершитьRef.current(scoreOf(g), g.сложность);
        }
      } else if (statusRef.current === "stamp") {
        step(g, false, gdt);
        if (time - stampAt > STAMP_HOLD) {
          statusRef.current = "over";
          setStatus("over");
        }
      } else if (statusRef.current === "over") {
        step(g, false, gdt);
      }
      // Онбординг: копим удержание/отпускание и ведём кольцо под пальцем.
      const шагТут = туториалШагRef.current;
      if (шагТут === 0 || шагТут === 1) {
        const цель = шагТут === 0 ? holdingRef.current : !holdingRef.current;
        const длит = шагТут === 0 ? ТУТОРИАЛ_ЭКРАН.держатьМс : ТУТОРИАЛ_ЭКРАН.отпуститьМс;
        if (statusRef.current === "play" && цель) {
          туториалНакоплено.current = Math.min(длит, туториалНакоплено.current + dt * 1000);
        } else {
          туториалНакоплено.current = Math.max(0, туториалНакоплено.current - dt * 1000 * 2.6);
        }
        const доля = Math.min(1, туториалНакоплено.current / длит);
        const длина = 2 * Math.PI * ТУТОРИАЛ_ЭКРАН.радиус;
        if (туториалКольцо.current) туториалКольцо.current.style.strokeDashoffset = String(длина * (1 - доля));
        if (туториалПроцент.current) туториалПроцент.current.textContent = `${Math.round(доля * 100)}%`;
        if (доля >= 1) {
          туториалНакоплено.current = 0;
          туториалШагRef.current = шагТут + 1;
          setТуториалШаг(шагТут + 1);
          хаптик("medium");
        }
      }
      const wantBW = g.phase === "play" || (g.phase === "boom" && g.boomT < 0.5) ? 0 : 1;
      bw = wantBW > bw ? Math.min(wantBW, bw + dt * 1.8) : Math.max(wantBW, bw - dt * 3);
      canvas.style.filter = bw > 0.01 ? `grayscale(${bw.toFixed(3)})` : "";
      if (scoreRef.current) {
        const очки = scoreOf(g);
        scoreRef.current.textContent = String(очки);
        // После порога счёт краснеет: игрок должен видеть, что разгон больше не ограничен.
        scoreRef.current.style.color = порогАпексаВзят(g) ? "#ff5a3c" : "";
      }
      draw(ctx, g, W, H, time);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("keydown", keyDown);
      window.removeEventListener("keyup", keyUp);
    };
  }, []);

  return (
    <div
      onPointerDown={нажатие}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-30 select-none overflow-hidden bg-black"
      style={{ touchAction: "none", WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none" }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {туториалШаг >= 0 && (
        <style>{`@keyframes tutCardIn{0%{opacity:0;transform:translateY(-14px) scale(.96)}100%{opacity:1;transform:translateY(0) scale(1)}}@keyframes tutPop{0%{opacity:0;transform:scale(.72)}60%{opacity:1;transform:scale(1.04)}100%{opacity:1;transform:scale(1)}}`}</style>
      )}

      {туториалШаг >= 0 && туториалШаг <= 1 && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-20 flex justify-center px-4"
          style={{ paddingTop: getSafeTop() + 58 }}
        >
          <div
            key={туториалШаг}
            className="w-full max-w-[330px] rounded-3xl border-2 border-[#FFD000]/30 bg-[#1E1F24]/90 px-4 py-3 text-center shadow-[0_10px_30px_rgba(0,0,0,0.55)] backdrop-blur-md"
            style={{ animation: "tutCardIn .38s cubic-bezier(.2,.9,.3,1.2) both" }}
          >
            <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#FFD000]">
              Шаг {туториалШаг + 1} из 2
            </div>
            <div className="mt-1 text-[15px] font-bold leading-snug text-white">
              {ТУТОРИАЛ_ЗАДАЧИ[туториалШаг]}
            </div>
            <div className="mt-2 flex justify-center gap-1.5">
              <span className="h-1.5 w-7 rounded-full bg-gradient-to-r from-[#FFD000] to-[#F97316]" />
              <span className={`h-1.5 w-7 rounded-full ${туториалШаг >= 1 ? "bg-gradient-to-r from-[#FFD000] to-[#F97316]" : "bg-white/25"}`} />
            </div>
          </div>
        </div>
      )}

      {туториалШаг >= 0 && туториалШаг <= 1 && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2"
          style={{ paddingBottom: 28 }}
        >
          <div className="relative grid h-[92px] w-[92px] place-items-center">
            <svg width="92" height="92" viewBox="0 0 92 92" className="-rotate-90">
              <defs>
                <linearGradient id="tutRing" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#FFD000" />
                  <stop offset="1" stopColor="#F97316" />
                </linearGradient>
              </defs>
              <circle cx="46" cy="46" r={ТУТОРИАЛ_ЭКРАН.радиус} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="9" />
              <circle
                ref={туториалКольцо}
                cx="46"
                cy="46"
                r={ТУТОРИАЛ_ЭКРАН.радиус}
                fill="none"
                stroke="url(#tutRing)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * ТУТОРИАЛ_ЭКРАН.радиус}
                strokeDashoffset={2 * Math.PI * ТУТОРИАЛ_ЭКРАН.радиус}
              />
            </svg>
            <span ref={туториалПроцент} className="absolute text-[15px] font-black text-white">0%</span>
          </div>
          <div className="rounded-full bg-black/45 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white/85 backdrop-blur">
            {туториалШаг === 0 ? "держи" : "отпусти"}
          </div>
        </div>
      )}

      {туториалШаг === 2 && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center px-6">
          <div
            className="rounded-3xl border-2 border-[#F97316]/55 bg-[#1E1F24]/90 px-6 py-5 text-center shadow-[0_14px_40px_rgba(0,0,0,0.6)] backdrop-blur-md"
            style={{ animation: "tutPop .5s cubic-bezier(.2,.9,.3,1.2) both" }}
          >
            <div className="text-3xl">🎉</div>
            <div className="mt-2 text-lg font-black text-white">Супер!</div>
            <div className="mt-1 text-[13px] font-semibold text-white/70">Можете потренироваться ещё</div>
          </div>
        </div>
      )}

      {туториалРежим && (
        <button
          type="button"
          onPointerDown={(e) => { e.stopPropagation(); }}
          onClick={(e) => { e.stopPropagation(); выйтиИзТуториала(); }}
          className="absolute left-3 top-3 z-30 rounded-full border border-white/15 bg-[#1E1F24]/85 px-3.5 py-2 text-[12px] font-bold text-white/80 shadow-[0_6px_18px_rgba(0,0,0,0.5)] backdrop-blur-md transition active:scale-95"
          style={{ top: getSafeTop() + 12, touchAction: "manipulation" }}
        >
          ✕ Выйти
        </button>
      )}


      {!туториалРежим && (status === "play" || status === "stamp") && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3"
          style={{ paddingTop: getSafeTop() + 12 }}
        >
          <span ref={scoreRef} className="absolute left-1/2 top-2 -translate-x-1/2 text-4xl font-black text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.35)]">
            0
          </span>
        </div>
      )}

      {!туториалРежим && status === "play" && (
        <ExitButton
          onClick={() => {
            if (statusRef.current !== "play") return;
            const g = gameRef.current;
            if (!g) return;
            holdingRef.current = false;
            setВышел(true);
            statusRef.current = "over";
            setStatus("over");
            void завершитьRef.current(scoreOf(g), g.сложность);
          }}
        />
      )}

      {status === "menu" && (
        <button
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); начатьТуториал(); }}
          className="absolute right-4 z-40 rounded-full border-2 border-[#FFD000]/70 bg-[#1E1F24]/90 px-4 py-2 text-[13px] font-black text-[#FFD000] shadow-[0_6px_18px_rgba(0,0,0,0.5)] backdrop-blur-md transition active:scale-95"
          style={{ top: getSafeTop() + 12 }}
        >
          🎓 Как играть
        </button>
      )}

      {status === "menu" && (
        <GameMenu
          колонка={колонка}
          название={Т.игры.дрифтБосс.название}
          мастерство={мастерство}
          навыки={проклято ? undefined : навыкиИгры("drift")}
          сверху={проклято ? <ПлашкаПроклятья игра="drift" /> : undefined}
          сложности={[
            {
              id: "normal",
              название: `🎯 ${ДРИФТ_СЛОЖНОСТИ.normal.название}`,
              подпись: ДРИФТ_СЛОЖНОСТИ.normal.подпись,
            },
            {
              id: "training",
              название: `🎓 ${ДРИФТ_СЛОЖНОСТИ.training.название}`,
              подпись: ДРИФТ_СЛОЖНОСТИ.training.подпись,
              множитель: ДРИФТ_СЛОЖНОСТИ.training.множительНаград,
            },
          ]}
          выбрана={сложность}
          onВыбор={(id) => setСложность(id as СложностьДрифта)}
          onСтарт={старт}
          onНазад={() => navigate("/games")}
        />
      )}

      {status === "stamp" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <style>{`@keyframes driftStamp{0%{transform:scale(2.2);opacity:0}50%{transform:scale(0.96);opacity:1}72%{transform:scale(1.03)}100%{transform:scale(1);opacity:1}}`}</style>
          <div style={{ transform: "scaleX(1.4)" }}>
            <div
              style={{
                animation: "driftStamp 0.38s cubic-bezier(0.2,0.9,0.3,1.2) both",
                fontFamily: "'Arial Black', Impact, sans-serif",
                fontWeight: 900,
                fontSize: "2.2rem",
                lineHeight: 1.1,
                color: "#ffffff",
                WebkitTextStroke: "5px #000",
                paintOrder: "stroke fill",
                letterSpacing: "0.02em",
                whiteSpace: "nowrap",
              }}
            >
              {Т.игры.дрифтБосс.потрачено}
            </div>
          </div>
        </div>
      )}

      {status === "over" && итог && (
        <GameResult
          заголовок={вышел ? Т.общее.забегЗавершён : Т.игры.дрифтБосс.конец}
          база={итог.награда.сумма}
          прокачкаПроц={итог.награда.бонусПроц}
          мастерство={мастерство}
          шкала={шкала}
          итог={итог.награда.итого}
          прогресс={{ подпись: Т.игры.дрифтБосс.счёт, значение: String(итог.очки) }}
          лучший={итог.личный}
          лучшийПодпись={Т.игры.дрифтБосс.рекордПодпись}
          колонка={колонка}
          проклятье={строкаПроклятья("drift", итог.очкиПроклятий, проклято)}
          безРекорда={итог.безРекорда}
          ошибка={итог.сохранение === "ошибка" ? Т.общее.ошибкаСохранения(итог.текстОшибки) : undefined}
          предупреждение={итог.сохранение === "идёт" ? Т.общее.сохраняем : итог.предупреждение}
          основная={{ подпись: Т.общее.игратьЕщё, disabled: итог.сохранение === "идёт", onClick: старт }}
          вторичная={{ подпись: Т.игры.дрифтБосс.меню, onClick: () => navigate("/games") }}
        />
      )}
    </div>
  );
}
