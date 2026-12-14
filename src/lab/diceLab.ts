// 3D-СТОЛ КОСТЕЙ — three.js (картинка) + cannon-es (физика). Используют стенд (src/screens/DiceLab.tsx, /lab/dice3d)
// и экран костей (src/screens/Dice.tsx), когда 3D включено (флажок в localStorage, кнопка в админке).
// Стол бесконечный, площадка — прямоугольник на весь экран из энергетического барьера (удар — импульс в месте касания),
// внизу — подсвеченный лоток, где ждут кости. Кость берут пальцем, ведут по всему экрану, бросают в любую сторону:
// отпустили выше лотка — бросок, в лотке — кость вернулась. Медленно — дугой, резко — низко и быстро.
//
// Честность и веса граней: в момент броска весь бросок считается наперёд (та же физика, фиксированный шаг) и потом
// проигрывается. Какая грань окажется сверху — известно заранее; значение выбирается по весам материала, и пока кость
// высоко в воздухе и крутится, её «рисунок» незаметно доворачивается симметрией куба (форма та же — физика не меняется).
// Кость, которую сбили, выпадает так, как легла по физике.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import * as CANNON from "cannon-es";
import { ИВЕНТЫ } from "../config";

// ---------- Числа стола (крутить здесь; физика материалов — ИВЕНТЫ.кости.физика3D в config) ----------
export const П = {
  размер: 1,            // ребро кубика
  гравитация: 32,       // сильнее земной — бросок бодрее (масштаб «стола» крупный)
  высотаРуки: 2.2,      // на какой высоте кость «в руке»
  силаБроска: 0.9, максСкорость: 38,
  подъёмМедленно: 9, подъёмРезко: 2.5, порогРезко: 22, // вертикальная скорость: медленный бросок — дугой, резкий — низко
  вращение: 1.1,
  шаг: 1 / 120,         // шаг физики, с
  симуляцияМакс: 9,     // дольше бросок не считается, с
  наклон: 18,           // наклон камеры от вертикали, °
  лоток: { глубина: 1.7, шагКостей: 1.5 }, // зона костей внизу экрана
  пропорция: 1.0,       // длина площадки к ширине: площадка подстраивается под ширину экрана и стоит по центру свободного места
  разгон: 7,            // из лотка (и ниже) бросок — только если кость резко повели вверх, скорость руки больше этой
};
type Тема = { сукно: string; фон: string; барьер: string; лампа: string; силаЛампы: number; уголЛампы: number; лоток: string; небо: number; окружение: number };
export const ТЕМЫ: Record<"удача" | "торговец", Тема> = {
  удача:    { сукно: "#1d6a3c", фон: "#0a0705", барьер: "#ffc965", лампа: "#ffe9c4", силаЛампы: 6, уголЛампы: 0.95,    лоток: "#ffd27a", небо: 0.05, окружение: 0.22 },
  // Месть торговца: тёмно-серое сукно, красный барьер, мрачный свет
  торговец: { сукно: "#46464c", фон: "#040304", барьер: "#ff3434", лампа: "#dcd6e4", силаЛампы: 4.4, уголЛампы: 0.8, лоток: "#ff4a4a", небо: 0.02, окружение: 0.14 },
};

// ---------- Текстуры граней ----------
const S = 256;
const холстик = () => { const cv = document.createElement("canvas"); cv.width = cv.height = S; return { cv, c: cv.getContext("2d")! }; };
const случ = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function полосыДерева(c: CanvasRenderingContext2D) {
  c.fillStyle = "#9a6633"; c.fillRect(0, 0, S, S);
  const r = случ(7);
  for (let i = 0; i < 46; i++) {
    c.strokeStyle = ["#7d4f22", "#b07a40", "#8a5a2a", "#c08a4c"][i % 4]; c.globalAlpha = 0.35 + r() * 0.3; c.lineWidth = 2 + r() * 4;
    c.beginPath(); const y = (i / 46) * S;
    for (let x = 0; x <= S; x += 16) c.lineTo(x, y + Math.sin(x / 40 + i) * 3 + r() * 2);
    c.stroke();
  }
  c.globalAlpha = 1;
}
function градиент(c: CanvasRenderingContext2D, ...цвета: string[]) {
  const g = c.createLinearGradient(0, 0, S, S); цвета.forEach((ц, i) => g.addColorStop(i / (цвета.length - 1), ц)); c.fillStyle = g; c.fillRect(0, 0, S, S);
}
/** Изумруд: кристаллические грани — ячейки разной глубины зелёного со светлыми рёбрами. */
function кристалл(c: CanvasRenderingContext2D, seed: number) {
  const r = случ(seed), точки = Array.from({ length: 16 }, () => [r() * S, r() * S, 0.55 + r() * 0.45] as const);
  const img = c.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let a = 1e9, b = 1e9, ia = 0;
    точки.forEach(([px, py], i) => { const d = (px - x) ** 2 + (py - y) ** 2; if (d < a) { b = a; a = d; ia = i; } else if (d < b) b = d; });
    const край = Math.max(0, 1 - (Math.sqrt(b) - Math.sqrt(a)) / 3); // светлое ребро между ячейками
    const к = точки[ia][2] * (0.85 + (0.15 * (x + y)) / (2 * S));
    const o = (y * S + x) * 4;
    img.data[o] = 10 + к * 40 + край * 150; img.data[o + 1] = 90 + к * 150 + край * 100; img.data[o + 2] = 55 + к * 70 + край * 110; img.data[o + 3] = 255;
  }
  c.putImageData(img, 0, 0);
}
/** Обсидиан: тёмное вулканическое стекло с волнистыми раковистыми разводами. */
function обсидиан(c: CanvasRenderingContext2D, seed: number) {
  градиент(c, "#3a2c50", "#17111f", "#0a0610");
  const r = случ(seed);
  for (let i = 0; i < 26; i++) {
    c.strokeStyle = i % 3 ? "rgba(140,105,200,.26)" : "rgba(215,185,255,.2)"; c.lineWidth = 1 + r() * 3;
    const y0 = r() * S, ф = r() * 6, а = 6 + r() * 14;
    c.beginPath(); for (let x = -10; x <= S + 10; x += 6) c.lineTo(x, y0 + Math.sin(x / (18 + i) + ф) * а + Math.sin(x / 7) * 1.5); c.stroke();
  }
}

// ---------- Особые кости: пиксель-арт граней (как карты в карточных рогаликах — крупный пиксель, толстая рамка) ----------
type Пиксели = { фон: (x: number, y: number, r: () => number) => string; рамка: (x: number, y: number) => string; контур: string; точка: string; блик: string; череп: string; глаза: string };
const П32 = 32;
const ЧЕРЕП_ПИКС = ["..XXXXXXX..", ".XXXXXXXXX.", "XXXXXXXXXXX", "XX...X...XX", "XX...X...XX", "XXXXXXXXXXX", ".XXXX.XXXX.", "..XXXXXXX..", "..X.X.X.X..", "..XXXXXXX.."];
function пиксельнаяГрань(п: Пиксели, n: number, грань: number): HTMLCanvasElement {
  const cv = document.createElement("canvas"); cv.width = cv.height = П32;
  const c = cv.getContext("2d")!, r = случ(31 + грань * 17);
  const px = (x: number, y: number, цв: string) => { c.fillStyle = цв; c.fillRect(x, y, 1, 1); };
  for (let y = 0; y < П32; y++) for (let x = 0; x < П32; x++) px(x, y, п.фон(x, y, r));
  // толстая рамка: контур, 2 пикселя рамки, контур
  for (let y = 0; y < П32; y++) for (let x = 0; x < П32; x++) {
    const d = Math.min(x, y, П32 - 1 - x, П32 - 1 - y);
    if (d === 0 || d === 3) px(x, y, п.контур); else if (d < 3) px(x, y, п.рамка(x, y));
  }
  const фигура = (рисунок: string[], ox: number, oy: number, цв: string, глаза?: string) => {
    // сперва контур вокруг, потом сама фигура
    рисунок.forEach((ряд, y) => [...ряд].forEach((ч, x) => { if (ч !== ".") for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const xx = x + dx, yy = y + dy; if ((рисунок[yy]?.[xx] ?? ".") === ".") px(ox + xx, oy + yy, п.контур); } }));
    рисунок.forEach((ряд, y) => [...ряд].forEach((ч, x) => { if (ч !== ".") px(ox + x, oy + y, цв); }));
    if (глаза) рисунок.forEach((ряд, y) => [...ряд].forEach((ч, x) => { if (ч === "." && y > 2 && y < 9 && x > 0 && x < 10 && ряд.slice(0, x).includes("X") && ряд.slice(x).includes("X")) px(ox + x, oy + y, глаза); }));
  };
  if (n === 1) фигура(ЧЕРЕП_ПИКС, 10, 11, п.череп, п.глаза);
  else for (const [x, y] of ТОЧКИ[n]) {
    const cx = Math.round((x / 100) * П32), cy = Math.round((y / 100) * П32);
    фигура(["XXXX", "XXXX", "XXXX", "XXXX"], cx - 2, cy - 2, п.точка);
    px(cx - 2, cy - 2, п.блик); px(cx - 1, cy - 2, п.блик); px(cx - 2, cy - 1, п.блик);
  }
  // в крупный пиксель
  const big = document.createElement("canvas"); big.width = big.height = S;
  const b = big.getContext("2d")!; b.imageSmoothingEnabled = false; b.drawImage(cv, 0, 0, S, S);
  return big;
}
const ПИКСЕЛИ: Record<string, Пиксели> = {
  // взрывная: красная, рамка — чёрно-жёлтые полосы «опасно», жёлтые точки
  explosive: { фон: (x, y, r) => (r() < 0.16 ? "#a81d14" : (x + y) % 9 === 0 ? "#d8392a" : "#c4271c"), рамка: (x, y) => (((x + y) >> 1) % 2 ? "#ffd23a" : "#1a0d0a"),
    контур: "#2a0805", точка: "#ffd23a", блик: "#fff6c0", череп: "#ffd23a", глаза: "#2a0805" },
  // дубликат: голографическая пастельная радуга по диагонали, фиолетовая рамка, тёмные точки в белом контуре
  duplicate: { фон: (x, y) => ["#ffd1e8", "#fff1b8", "#c9ffd8", "#c8ecff", "#dccbff", "#ffd9c2"][((x - y + 64) >> 2) % 6], рамка: () => "#5b3df5",
    контур: "#ffffff", точка: "#2a1e7a", блик: "#8f7dff", череп: "#2a1e7a", глаза: "#ffffff" },
  // феникс: пламя снизу вверх, золотая рамка
  phoenix: { фон: (x, y, r) => { const п = y + Math.sin(x * 0.9) * 2.5 + (r() - 0.5) * 3; return п < 9 ? "#ffcf3a" : п < 17 ? "#ff8a1f" : п < 25 ? "#e3401c" : "#9e1a17"; }, рамка: (x, y) => ((x * 7 + y * 3) % 5 === 0 ? "#fff1a0" : "#ffc23a"),
    контур: "#4a0a04", точка: "#3a0703", блик: "#ff9a3a", череп: "#3a0703", глаза: "#ffd23a" },
  // призрак: «негатив» — тёмно-фиолетовый со звёздами, светящиеся точки
  ghost: { фон: (_x, _y, r) => { const v = r(); return v < 0.03 ? "#a996ff" : v < 0.09 ? "#4f3f9a" : "#1c1538"; }, рамка: (x, y) => ((x + y) % 4 === 0 ? "#e4dbff" : "#b9a3ff"),
    контур: "#0d0820", точка: "#efe8ff", блик: "#ffffff", череп: "#efe8ff", глаза: "#1c1538" },
};

type Мат = { имя: string; фон: (c: CanvasRenderingContext2D, грань: number) => void; точки: string; череп: string; дыры?: string;
  пиксели?: Пиксели; // особые кости: грань нарисована пиксель-артом 32×32 (крупные пиксели, толстая рамка)
  свойства: THREE.MeshPhysicalMaterialParameters; блеск?: boolean };
export const МАТЕРИАЛЫ: Record<string, Мат> = {
  wood: { имя: "Дерево", фон: полосыДерева, точки: "#2b1606", череп: "#f3e2c8", свойства: { metalness: 0, roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 } },
  // золото: светлый чистый металл, много отражений (в тёмной комнате иначе «грязное»); точки и череп тёмные
  gold: { имя: "Золото", фон: (c) => градиент(c, "#fffbe6", "#ffe98f", "#f9d45c", "#fff6c4"), точки: "#4d2e00", череп: "#4d2e00", дыры: "#fff1bf",
    свойства: { metalness: 0.92, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.08, envMapIntensity: 9, emissive: new THREE.Color("#9a7200"), emissiveIntensity: 0.38 } },
  // на светлом кристалле точки и череп тёмные (как на золоте), глазницы черепа — светлые
  emerald: { имя: "Изумруд", фон: (c, г) => кристалл(c, 11 + г * 7), точки: "#04301b", череп: "#053620", дыры: "#a8f0c8",
    свойства: { metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.57, specularIntensity: 1, envMapIntensity: 2.2,
      emissive: new THREE.Color("#0b6a3c"), emissiveIntensity: 0.35 } },
  // резина: матовая, мягкий блеск
  plastic: { имя: "Резина", фон: (c) => градиент(c, "#ff6a6a", "#e0192c", "#b0101f"), точки: "#ffffff", череп: "#ffffff", свойства: { metalness: 0, roughness: 0.78, clearcoat: 0.12, clearcoatRoughness: 0.6, sheen: 0.4, sheenRoughness: 0.8, sheenColor: new THREE.Color("#ff9a9a") } },
  obsidian: { имя: "Обсидиан", фон: (c, г) => обсидиан(c, 3 + г * 13), точки: "#d9b8ff", череп: "#eadcff", блеск: true,
    // перелив — иридисценция (плёнка, как бензин на воде): цвет бликов зависит от угла и «дышит» во времени
    свойства: { metalness: 0.35, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.6, iridescenceIOR: 1.8, iridescenceThicknessRange: [250, 700], envMapIntensity: 3.6 } },
  // ---- особые (3D-стол): пиксель-арт, свечение рисунка ----
  explosive: { имя: "Взрывная", фон: () => {}, точки: "", череп: "", пиксели: ПИКСЕЛИ.explosive,
    свойства: { metalness: 0.1, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2, emissive: new THREE.Color("#ff7a3a"), emissiveIntensity: 0.4 } },
  duplicate: { имя: "Дубликат", фон: () => {}, точки: "", череп: "", пиксели: ПИКСЕЛИ.duplicate,
    свойства: { metalness: 0.25, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessRange: [150, 700], envMapIntensity: 1.1, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0 } },
  phoenix: { имя: "Феникс", фон: () => {}, точки: "", череп: "", пиксели: ПИКСЕЛИ.phoenix,
    свойства: { metalness: 0.1, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, emissive: new THREE.Color("#ff9a3a"), emissiveIntensity: 0.5 } },
  ghost: { имя: "Призрак", фон: () => {}, точки: "", череп: "", пиксели: ПИКСЕЛИ.ghost,
    свойства: { metalness: 0, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.6, emissive: new THREE.Color("#9a80ff"), emissiveIntensity: 0.55 } },
};
const ТОЧКИ: Record<number, [number, number][]> = {
  2: [[28, 28], [72, 72]], 3: [[26, 26], [50, 50], [74, 74]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]], 6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};
// тот же череп, что на гранях в игре (DiceParts.tsx)
const ЧЕРЕП = "M50 6C27 6 9 23 9 45c0 9 2.5 15 6 19.5-2.6 4.6-1.3 10.6 3.6 12.4 4.4 1.6 9.4 1.4 12.4 3.6V89c0 2.8 2.2 5 5 5h28c2.8 0 5-2.2 5-5v-8.5c3-2.2 8-2 12.4-3.6 4.9-1.8 6.2-7.8 3.6-12.4C88.5 60 91 54 91 45 91 23 73 6 50 6z";
const ЧЕРЕП_ДЫРЫ = "M28 49h10a6 6 0 0 1 6 6v.5a6 6 0 0 1-6 6H28a6 6 0 0 1-6-6V55a6 6 0 0 1 6-6zM62 49h10a6 6 0 0 1 6 6v.5a6 6 0 0 1-6 6H62a6 6 0 0 1-6-6V55a6 6 0 0 1 6-6zM50 66.5c1.4 0 2.4.8 3.1 2l3.5 6.4c.9 1.7-.3 3.6-2.2 3.6h-8.8c-1.9 0-3.1-1.9-2.2-3.6l3.5-6.4c.7-1.2 1.7-2 3.1-2zM40.5 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2zM48.4 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2zM56.3 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2z";

function текстураГрани(м: Мат, n: number, грань: number): THREE.CanvasTexture {
  if (м.пиксели) {
    const т = new THREE.CanvasTexture(пиксельнаяГрань(м.пиксели, n, грань));
    т.colorSpace = THREE.SRGBColorSpace; т.magFilter = THREE.NearestFilter; т.anisotropy = 4;
    return т;
  }
  const { cv, c } = холстик();
  м.фон(c, грань);
  const v = c.createRadialGradient(S / 2, S / 2, S * 0.32, S / 2, S / 2, S * 0.75); v.addColorStop(0, "rgba(255,255,255,0)"); v.addColorStop(1, "rgba(0,0,0,.18)");
  c.fillStyle = v; c.fillRect(0, 0, S, S);
  if (n === 1) {
    c.save(); c.translate(S * 0.13, S * 0.13); c.scale((S * 0.74) / 100, (S * 0.74) / 100);
    c.fillStyle = м.череп; c.fill(new Path2D(ЧЕРЕП));
    c.fillStyle = м.дыры ?? "#1a0005"; c.fill(new Path2D(ЧЕРЕП_ДЫРЫ));
    c.restore();
  } else {
    for (const [x, y] of ТОЧКИ[n]) {
      const cx = (x / 100) * S, cy = (y / 100) * S, rr = S * 0.095;
      c.beginPath(); c.arc(cx, cy + 2, rr, 0, Math.PI * 2); c.fillStyle = "rgba(0,0,0,.35)"; c.fill(); // углубление
      c.beginPath(); c.arc(cx, cy, rr, 0, Math.PI * 2); c.fillStyle = м.точки; c.fill();
    }
  }
  const т = new THREE.CanvasTexture(cv); т.colorSpace = THREE.SRGBColorSpace; т.anisotropy = 4;
  return т;
}
// грани BoxGeometry: +x, -x, +y, -y, +z, -z → значения (противоположные дают 7)
const ЗНАЧЕНИЯ = [2, 5, 1, 6, 3, 4];
const НОРМАЛИ = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)];
const кэшМатериалов = new Map<string, THREE.MeshPhysicalMaterial[]>();
const материалыКубика = (ключ: string) => {
  let м = кэшМатериалов.get(ключ);
  if (!м) {
    м = ЗНАЧЕНИЯ.map((n, г) => {
      const map = текстураГрани(МАТЕРИАЛЫ[ключ], n, г);
      // у особых светится сам рисунок (точки, рамка), а не вся кость
      return new THREE.MeshPhysicalMaterial({ map, ...(МАТЕРИАЛЫ[ключ].пиксели ? { emissiveMap: map } : {}), ...МАТЕРИАЛЫ[ключ].свойства });
    });
    кэшМатериалов.set(ключ, м);
  }
  return м;
};
// 24 поворота куба в себя: ими доворачивается «рисунок» кости
const ГРУППА: THREE.Quaternion[] = [];
for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 4; c++) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler((a * Math.PI) / 2, (b * Math.PI) / 2, (c * Math.PI) / 2));
  if (!ГРУППА.some((g) => Math.abs(g.dot(q)) > 0.999)) ГРУППА.push(q);
}
const ВВЕРХ = new THREE.Vector3(0, 1, 0);
/** Какая грань (номер в НОРМАЛИ) смотрит вверх при таком повороте. */
function граньВверх(q: THREE.Quaternion | CANNON.Quaternion) {
  const qq = new THREE.Quaternion(q.x, q.y, q.z, q.w);
  let лучшая = 0, макс = -2;
  НОРМАЛИ.forEach((н, i) => { const y = н.clone().applyQuaternion(qq).y; if (y > макс) { макс = y; лучшая = i; } });
  return { грань: лучшая, ровно: макс };
}


// ---------- Текстуры стола ----------
/** Мягкая «контактная» тень прямо под кубиком — чтобы он стоял на столе, а не парил. */
function текстураПятна() {
  const { cv, c } = холстик();
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(0,0,0,.75)"); g.addColorStop(0.45, "rgba(0,0,0,.45)"); g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(cv);
}
/** Кольцо импульса барьера (белое — цвет даёт тема). */
function текстураКольца() {
  const { cv, c } = холстик();
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.55, "rgba(255,255,255,.15)"); g.addColorStop(0.8, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(cv);
}
/** Сукно: ворс — мелкий шум и короткие волоски разной светлоты (цвет даёт тема). */
function текстураСукна() {
  const cv = document.createElement("canvas"); cv.width = cv.height = 512;
  const c = cv.getContext("2d")!, r = случ(5);
  const img = c.createImageData(512, 512);
  for (let i = 0; i < 512 * 512; i++) { const v = 222 + (r() - 0.5) * 30; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  c.putImageData(img, 0, 0);
  for (let i = 0; i < 9000; i++) {
    const x = r() * 512, y = r() * 512, а = r() * Math.PI * 2, д = 2 + r() * 5;
    c.strokeStyle = r() < 0.5 ? "rgba(255,255,255,.10)" : "rgba(0,0,0,.10)"; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(а) * д, y + Math.sin(а) * д); c.stroke();
  }
  const т = new THREE.CanvasTexture(cv); т.wrapS = т.wrapT = THREE.RepeatWrapping; т.colorSpace = THREE.SRGBColorSpace; т.anisotropy = 4;
  return т;
}
/** Лоток: скруглённый прямоугольник — чуть темнее сукна, светящаяся кромка. */
function текстураЛотка(ш: number, г: number, цвет: string) {
  const k = 128, cv = document.createElement("canvas"); cv.width = Math.round(ш * k); cv.height = Math.round(г * k);
  const c = cv.getContext("2d")!, о = 0.18 * k, р = 0.42 * k;
  const путь = (отступ: number) => { c.beginPath(); c.roundRect(отступ, отступ, cv.width - отступ * 2, cv.height - отступ * 2, Math.max(4, р - (отступ - о))); };
  путь(о); c.fillStyle = "rgba(0,0,0,.30)"; c.fill();
  c.shadowColor = цвет; c.shadowBlur = 0.16 * k; c.strokeStyle = цвет; c.globalAlpha = 0.75; c.lineWidth = 0.035 * k; путь(о); c.stroke();
  c.shadowBlur = 0; c.globalAlpha = 0.18; c.lineWidth = 0.02 * k; путь(о + 0.09 * k); c.stroke();
  const т = new THREE.CanvasTexture(cv); т.colorSpace = THREE.SRGBColorSpace;
  return т;
}

/** Подсветка засчитанной грани: мягкое свечение по краю и в центре квадрата (цвет даёт тема). */
function текстураПодсветки() {
  const { cv, c } = холстик();
  c.shadowColor = "#fff"; c.shadowBlur = S * 0.08; c.strokeStyle = "rgba(255,255,255,.95)"; c.lineWidth = S * 0.05;
  c.beginPath(); c.roundRect(S * 0.09, S * 0.09, S * 0.82, S * 0.82, S * 0.16); c.stroke();
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.5); g.addColorStop(0, "rgba(255,255,255,.22)"); g.addColorStop(1, "rgba(255,255,255,0)");
  c.shadowBlur = 0; c.fillStyle = g; c.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(cv);
}

/**
 * Кадры крутящейся 3D-кости для карт выбора материала: сетка 12×8 = 96 кадров (оборот), по картинке на материал
 * (листает DiceParts.tsx → Спрайт3D, 30 кадров в секунду). Рисуется отдельным маленьким рендером, по материалу за раз —
 * чтобы не подвешивать экран; готово(…) зовётся после каждого.
 */
const кэшСпрайтов: Record<string, string> = {};
export function спрайтыКубиков(ключи: string[], готово: (карта: Record<string, string>) => void, размер = 128) {
  const КОЛ = 12, РЯД = 8, кадров = КОЛ * РЯД;
  const нужно = ключи.filter((к) => !кэшСпрайтов[к] && МАТЕРИАЛЫ[к]);
  const отдать = () => готово(Object.fromEntries(ключи.filter((к) => кэшСпрайтов[к]).map((к) => [к, кэшСпрайтов[к]])));
  if (!нужно.length) { отдать(); return; }
  const холст = document.createElement("canvas"); холст.width = холст.height = размер;
  const р = new THREE.WebGLRenderer({ canvas: холст, alpha: true, antialias: true, preserveDrawingBuffer: true });
  р.setSize(размер, размер, false); р.toneMapping = THREE.ACESFilmicToneMapping;
  const сц = new THREE.Scene(), pm = new THREE.PMREMGenerator(р), env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  сц.environment = env; сц.environmentIntensity = 0.55;
  const св = new THREE.DirectionalLight("#fff4e0", 2.2); св.position.set(-2, 4, 3); сц.add(св, new THREE.HemisphereLight("#fff3dc", "#20160c", 0.4));
  const кам = new THREE.PerspectiveCamera(30, 1, 0.1, 20); кам.position.set(0, 0, 3.3); кам.lookAt(0, 0, 0);
  const меш = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 4, 0.12), материалыКубика("wood")); сц.add(меш);
  const ось = new THREE.Vector3(0.55, 1, 0.25).normalize(), база = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.6, 0, 0)); // кадр 0 — кость лежит ровно на грани (обучение показывает его, когда кость легла)
  const следующий = () => {
    const ключ = нужно.shift();
    if (!ключ) { env.dispose(); pm.dispose(); р.dispose(); р.forceContextLoss(); return; }
    меш.material = материалыКубика(ключ);
    const сетка = document.createElement("canvas"); сетка.width = размер * КОЛ; сетка.height = размер * РЯД;
    const к2 = сетка.getContext("2d")!;
    for (let n = 0; n < кадров; n++) {
      меш.quaternion.setFromAxisAngle(ось, (n / кадров) * Math.PI * 2).multiply(база);
      р.render(сц, кам); к2.drawImage(холст, (n % КОЛ) * размер, Math.floor(n / КОЛ) * размер);
    }
    кэшСпрайтов[ключ] = сетка.toDataURL("image/png");
    отдать();
    setTimeout(следующий, 16);
  };
  следующий();
}

// Энергетический барьер: снизу светящаяся кромка, вверх — прозрачный градиент, бегущие полосы; вспышка от удара
const ШЕЙДЕР_БАРЬЕРА = {
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 uColor; uniform float uTime; uniform float uFlash; varying vec2 vUv;
    void main() {
      float edge = smoothstep(0.08, 0.0, vUv.y);
      float wall = pow(1.0 - vUv.y, 2.2) * 0.14;
      float bands = (0.5 + 0.5 * sin(vUv.y * 40.0 - uTime * 3.0)) * pow(1.0 - vUv.y, 3.0) * 0.07;
      float a = (edge * 0.5 + wall + bands) * (1.0 + uFlash * 2.5);
      gl_FragColor = vec4(uColor * (1.0 + uFlash), a);
    }`,
};

// ---------- Стол ----------
export type ТемаСтола = keyof typeof ТЕМЫ;
export type СобытияСтола = {
  /** Что должно выпасть у брошенной кости (по весам материала). Нет — как ляжет по физике. */
  значение?: (i: number, материал: string) => number;
  onВзяли?: (i: number) => void;
  onБросок?: (i: number, резко: boolean, скорость: number) => void;
  onЛегла?: (i: number, знач: number) => void;       // кость на столе легла (или легла снова после того, как её сбили)
  onСдвинулась?: (i: number) => void;                // лежавшую кость сбили — едет/кувыркается
  onТап?: (i: number, где: "лоток" | "стол" | "пусто") => void; // тап, когда бросать нельзя
  onУдар?: (сила: number, вид: "стол" | "кость" | "барьер" | "взрыв" | "феникс") => void;
  onКадры?: (fps: number) => void;
};
export type Стол = {
  положить: (i: number, материал: string | null) => void;     // кость в лоток (null — убрать)
  наСтол: (i: number, материал: string, знач: number) => void; // лежит на столе этой гранью вверх (вернулись к прошлому броску)
  вЛоток: (номера: number[]) => void;                           // кости со стола — обратно в лоток
  материал: (i: number, материал: string) => void;
  броски: (можно: boolean) => void;                              // можно брать и бросать (иначе — тапы)
  тема: (т: ТемаСтола) => void;
  счёт: (сумма: number | null, нужно?: number) => void;          // крупный счёт на сукне (null — убрать)
  поля: (сверху: number, снизу: number) => void;                 // сколько места занимают шапка и окна внизу (px) — площадка встаёт между ними
  лотокВерх: () => number;                                       // верх лотка на экране, px
  уничтожить: () => void;
};
type Где = "нет" | "лоток" | "рука" | "стол";
type Сегмент = { от: THREE.Quaternion; до: THREE.Quaternion; t0: number; t1: number };
const безПоправки = (): Сегмент[] => [{ от: new THREE.Quaternion(), до: new THREE.Quaternion(), t0: 0, t1: 0 }];
type Кость = {
  мат: string | null; где: Где; меш: THREE.Mesh; пятно: THREE.Mesh;
  поз: THREE.Vector3; скор: THREE.Vector3; кв: THREE.Quaternion; угл: THREE.Vector3; // поза: в лотке и руке — картинка, на столе — тело
  поправка: Сегмент[];  // доворот рисунка (симметрия куба) — по сегментам: феникс доворачивается дважды
  лежит: boolean; знач: number | null;
  подсветка: THREE.Mesh; // свечение засчитанной (верхней) грани — дочерний к кости, переезжает, если кость перевернули
};
const ЧИСЕЛ = 14; // на кость в кадре: поз 3, кв 4, скор 3, угл 3, спит 1
type ВидСобытия = "стол" | "кость" | "барьер" | "взрыв" | "феникс" | "копия";
type Запись = {
  кадры: Float64Array[]; номера: number[];
  события: { кадр: number; сила: number; вид: ВидСобытия; стена: number; x: number; y: number; z: number }[];
  касания: Map<number, number>; // дубликат (номер в записи) → кость (номер кости), которой коснулся последней
  возрождение: number;          // кадр, когда феникс «сгорел» и подпрыгнул (-1 — не было)
};
const ОЭ = () => ИВЕНТЫ.кости.особыеЭффекты;

export function создатьСтол(холст: HTMLCanvasElement, о: { тема?: ТемаСтола; сверху?: number; снизу?: number; события?: СобытияСтола } = {}): Стол {
  const с = о.события ?? {};
  let тема = ТЕМЫ[о.тема ?? "удача"];
  let ключТемы: ТемаСтола = о.тема ?? "удача";
  const рендер = new THREE.WebGLRenderer({ canvas: холст, antialias: true });
  рендер.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  рендер.shadowMap.enabled = true; рендер.shadowMap.type = THREE.PCFSoftShadowMap;
  рендер.toneMapping = THREE.ACESFilmicToneMapping; рендер.toneMappingExposure = 1;
  const сцена = new THREE.Scene();
  сцена.background = new THREE.Color(тема.фон);
  сцена.fog = new THREE.Fog(тема.фон, 20, 34);
  const pmrem = new THREE.PMREMGenerator(рендер);
  const окружение = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  сцена.environment = окружение; сцена.environmentIntensity = тема.окружение;
  const камера = new THREE.PerspectiveCamera(40, 1, 0.1, 100);

  // свет: лампа над площадкой (яркий круг, к краям темнее — как над покерным столом) и своя лампа над лотком
  const небо = new THREE.HemisphereLight("#fff3dc", "#1a120a", тема.небо); сцена.add(небо);
  const лампа = new THREE.SpotLight(тема.лампа, тема.силаЛампы, 0, 0.5, 1, 0);
  лампа.castShadow = true; лампа.shadow.mapSize.set(1024, 1024); лампа.shadow.radius = 5; лампа.shadow.bias = -0.0004; лампа.shadow.normalBias = 0.02;
  лампа.shadow.camera.near = 6; лампа.shadow.camera.far = 30;
  const лампаЛотка = new THREE.SpotLight(тема.лоток, 2.4, 0, 0.4, 0.85, 0);
  сцена.add(лампа, лампа.target, лампаЛотка, лампаЛотка.target);

  const текСукна = текстураСукна();
  const сукно = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: тема.сукно, map: текСукна, roughness: 0.97, bumpMap: текСукна, bumpScale: 0.5, envMapIntensity: 0.05 }));
  текСукна.repeat.set(26, 26);
  сукно.rotation.x = -Math.PI / 2; сукно.receiveShadow = true; сцена.add(сукно);
  const лоток = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  лоток.rotation.x = -Math.PI / 2; лоток.position.y = 0.004; сцена.add(лоток);
  // крупный счёт прямо на сукне (лежит на столе — в перспективе стола)
  const холстСчёта = document.createElement("canvas"); холстСчёта.width = 1024; холстСчёта.height = 512;
  const текСчёта = new THREE.CanvasTexture(холстСчёта); текСчёта.colorSpace = THREE.SRGBColorSpace; текСчёта.anisotropy = 8;
  const табло = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), new THREE.MeshBasicMaterial({ map: текСчёта, transparent: true, depthWrite: false, opacity: 0 }));
  табло.rotation.x = -Math.PI / 2; табло.position.y = 0.008; табло.renderOrder = 1; сцена.add(табло);
  let счётСейчас: { сумма: number; нужно?: number } | null = null, счётУд = 0, счётПоказ = 0;
  function нарисоватьСчёт() {
    const c = холстСчёта.getContext("2d")!, W = 1024, H = 512;
    c.clearRect(0, 0, W, H);
    if (!счётСейчас) { текСчёта.needsUpdate = true; return; }
    const { сумма, нужно } = счётСейчас, хватает = нужно != null && сумма >= нужно;
    const цвет = хватает ? "#fff2b8" : тема.барьер;
    const большое = String(сумма), малое = нужно != null ? `/${нужно}` : "";
    // подогнать под ширину площадки: число и «/порог» вместе — во всю ширину (и не выше холста)
    const шрифт = (px: number, вес: number) => `${вес} ${px}px system-ui, -apple-system, sans-serif`;
    c.font = шрифт(100, 900); const w1 = c.measureText(большое).width;
    c.font = шрифт(42, 800); const w2 = c.measureText(малое).width;
    const k = Math.min((W * 0.96) / (w1 + w2 + 8), (H * 1.25) / 100);
    const x0 = (W - (w1 + w2 + 8) * k) / 2, базовая = H / 2 + 36 * k;
    c.textBaseline = "alphabetic"; c.shadowColor = цвет; c.shadowBlur = 50; c.fillStyle = цвет;
    c.font = шрифт(100 * k, 900); c.globalAlpha = 0.9; c.fillText(большое, x0, базовая);
    c.font = шрифт(42 * k, 800); c.globalAlpha = 0.5; c.fillText(малое, x0 + (w1 + 8) * k, базовая);
    c.globalAlpha = 1; текСчёта.needsUpdate = true;
  }

  // ---------- Разметка: площадка — весь экран между шапкой и лотком ----------
  const р = { bx: 3.6, zT: -6, zB: 4, лотокZ: 5.2, лотокВерхPx: 0 };
  const стены: { меш: THREE.Mesh; флеш: { value: number }; норм: THREE.Vector3 }[] = [];
  const ВЫС = 1.2;
  const точкаНаЗемле = (px: number, py: number, y = 0) => {
    const w = холст.clientWidth || innerWidth, h = холст.clientHeight || innerHeight;
    const луч = new THREE.Raycaster(); луч.setFromCamera(new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1), камера);
    const p = new THREE.Vector3(); луч.ray.intersectPlane(new THREE.Plane(ВВЕРХ, -y), p); return p;
  };
  function разметка() {
    const w = холст.clientWidth || innerWidth, h = холст.clientHeight || innerHeight;
    рендер.setSize(w, h, false); камера.aspect = w / h;
    const н = THREE.MathUtils.degToRad(П.наклон), куда = new THREE.Vector3(0, Math.cos(н), Math.sin(н));
    // масштаб: по ширине экрана внизу помещается лоток (4 кости) с полями — всё остальное ему подчиняется
    камера.position.copy(куда); камера.lookAt(0, 0, 0); камера.updateProjectionMatrix(); камера.updateMatrixWorld();
    const полШирины1 = точкаНаЗемле(w, h).x;
    const D = (П.лоток.шагКостей * 2.4) / полШирины1;
    камера.position.copy(куда).multiplyScalar(D); камера.lookAt(0, 0, 0); камера.updateMatrixWorld();
    const верх = о.сверху ?? 90, низ = h - (о.снизу ?? 18);
    // площадка + лоток — блок по ширине экрана (длина = ширина × пропорция), по центру между шапкой и окнами;
    // не помещается — занимает всё свободное место
    const yЭкр = (z: number) => { const v = new THREE.Vector3(0, 0, z).project(камера); return (-v.y * 0.5 + 0.5) * h; };
    let zНиз = точкаНаЗемле(w / 2, низ).z, bx = точкаНаЗемле(w - 4, низ).x - 0.12, zT = точкаНаЗемле(w / 2, верх).z;
    for (let проход = 0; проход < 2; проход++) {
      const длина = bx * 2 * П.пропорция, верхБлока = (z: number) => z - П.лоток.глубина - 0.15 - длина;
      let lo = -40, hi = 40;
      for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if ((yЭкр(верхБлока(m)) + yЭкр(m)) / 2 < (верх + низ) / 2) lo = m; else hi = m; }
      if (yЭкр(верхБлока(lo)) < верх || yЭкр(lo) > низ) { zНиз = точкаНаЗемле(w / 2, низ).z; zT = точкаНаЗемле(w / 2, верх).z; break; }
      zНиз = lo; zT = верхБлока(lo);
      bx = точкаНаЗемле(w - 4, yЭкр(zНиз)).x - 0.12;
    }
    р.лотокZ = zНиз - П.лоток.глубина / 2;
    р.zB = zНиз - П.лоток.глубина - 0.15;
    р.zT = zT;
    р.bx = bx;
    const в = new THREE.Vector3(0, 0, р.zB).project(камера); р.лотокВерхPx = (-в.y * 0.5 + 0.5) * h;
    // туман — за площадкой: сама площадка чистая, стол уходит в темноту
    const туман = сцена.fog as THREE.Fog; туман.near = D * 1.05; туман.far = D * 1.75;
    const zc = (р.zT + р.zB) / 2, полДлины = (р.zB - р.zT) / 2;
    // счёт — в нижней части площадки, во всю её ширину
    const шТабло = р.bx * 2 * 0.98; табло.scale.set(шТабло, шТабло, 1); табло.position.set(0, 0.008, р.zB - Math.min(шТабло * 0.25, полДлины) - 0.05);
    лампа.position.set(0, 17, zc + 0.6); лампа.target.position.set(0, 0, zc);
    лампа.angle = Math.atan((Math.max(р.bx * 1.2, полДлины) * тема.уголЛампы) / 17);
    лампа.shadow.camera.far = 40;
    лампаЛотка.position.set(0, 9, р.лотокZ + 0.3); лампаЛотка.target.position.set(0, 0, р.лотокZ); лампаЛотка.angle = Math.atan(3.4 / 9);
    const шЛ = П.лоток.шагКостей * 4 + 0.4;
    (лоток.material as THREE.MeshBasicMaterial).map?.dispose();
    (лоток.material as THREE.MeshBasicMaterial).map = текстураЛотка(шЛ, П.лоток.глубина, тема.лоток); (лоток.material as THREE.MeshBasicMaterial).needsUpdate = true;
    лоток.scale.set(шЛ, П.лоток.глубина, 1); лоток.position.set(0, 0.004, р.лотокZ);
    // барьер: 4 стороны прямоугольника
    стены.forEach((ст) => { сцена.remove(ст.меш); ст.меш.geometry.dispose(); });
    стены.length = 0;
    const стороны = [
      { x: -р.bx, z: zc, длина: р.zB - р.zT, норм: new THREE.Vector3(-1, 0, 0) },
      { x: р.bx, z: zc, длина: р.zB - р.zT, норм: new THREE.Vector3(1, 0, 0) },
      { x: 0, z: р.zT, длина: р.bx * 2, норм: new THREE.Vector3(0, 0, -1) },
      { x: 0, z: р.zB, длина: р.bx * 2, норм: new THREE.Vector3(0, 0, 1) },
    ];
    for (const ст of стороны) {
      const флеш = { value: 0 };
      const м = new THREE.Mesh(new THREE.PlaneGeometry(ст.длина, ВЫС), new THREE.ShaderMaterial({
        ...ШЕЙДЕР_БАРЬЕРА, uniforms: { uColor: { value: new THREE.Color(тема.барьер) }, uTime: { value: 0 }, uFlash: флеш },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }));
      м.position.set(ст.x, ВЫС / 2, ст.z); м.rotation.y = ст.норм.x !== 0 ? Math.PI / 2 : 0;
      сцена.add(м); стены.push({ меш: м, флеш, норм: ст.норм });
    }
    камера.updateProjectionMatrix();
  }
  разметка(); addEventListener("resize", разметка);
  const внутри = (p: { x: number; z: number }, запас: number) => Math.abs(p.x) <= р.bx - запас && p.z >= р.zT + запас && p.z <= р.zB - запас;
  const наПлощадку = (p: THREE.Vector3 | CANNON.Vec3, запас: number) => {
    p.x = THREE.MathUtils.clamp(p.x, -р.bx + запас, р.bx - запас); p.z = THREE.MathUtils.clamp(p.z, р.zT + запас, р.zB - запас);
  };

  // импульсы барьера: кольца в месте удара
  const текКольца = текстураКольца();
  const кольца = Array.from({ length: 8 }, () => {
    const м = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: текКольца, color: тема.барьер, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0 }));
    м.visible = false; сцена.add(м); return { м, т0: -1e9, сила: 1 };
  });
  let следКольцо = 0;
  function импульс(стена: number, x: number, y: number, z: number, сила: number) {
    const ст = стены[стена]; if (!ст) return;
    const к = кольца[следКольцо++ % кольца.length];
    if (ст.норм.x !== 0) к.м.position.set(ст.норм.x * р.bx, Math.max(0.35, y), z); else к.м.position.set(x, Math.max(0.35, y), ст.норм.z > 0 ? р.zB : р.zT);
    к.м.lookAt(к.м.position.x - ст.норм.x, к.м.position.y, к.м.position.z - ст.норм.z);
    к.т0 = performance.now(); к.сила = Math.min(1.6, 0.6 + сила / 12); к.м.visible = true;
    ст.флеш.value = Math.min(1, ст.флеш.value + 0.3 + сила / 30);
  }

  // ---------- Вспышки особых костей: пиксельные искры (квадратные точки) и свет ----------
  const ИСКР = 400;
  const искрыГеом = new THREE.BufferGeometry();
  const искрыПоз = new Float32Array(ИСКР * 3), искрыЦвет = new Float32Array(ИСКР * 3);
  искрыГеом.setAttribute("position", new THREE.BufferAttribute(искрыПоз, 3)); искрыГеом.setAttribute("color", new THREE.BufferAttribute(искрыЦвет, 3));
  const искры = new THREE.Points(искрыГеом, new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  искры.frustumCulled = false; сцена.add(искры);
  const искра = Array.from({ length: ИСКР }, () => ({ p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(), жизнь: 0, срок: 1, ц: new THREE.Color() }));
  let следИскра = 0;
  const свет = new THREE.PointLight("#ff8a30", 0, 9, 1.6); сцена.add(свет);
  let светДо = 0;
  // взрывная волна: кольцо по сукну + шар света + встряска камеры
  const тексКруга = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 128; const c = cv.getContext("2d")!;
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.35, "rgba(255,255,255,.55)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(cv);
  })();
  const тексВолны = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 256; const c = cv.getContext("2d")!;
    const g = c.createRadialGradient(128, 128, 60, 128, 128, 128); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.72, "rgba(255,255,255,.15)"); g.addColorStop(0.9, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, 256, 256); return new THREE.CanvasTexture(cv);
  })();
  const волны = Array.from({ length: 6 }, () => {
    const кольцо = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: тексВолны, transparent: true, depthWrite: false })); // обычное смешение: на зелёном сукне цвет волны не «плывёт»
    кольцо.rotation.x = -Math.PI / 2; кольцо.visible = false; кольцо.renderOrder = 2;
    const шар = new THREE.Sprite(new THREE.SpriteMaterial({ map: тексКруга, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    шар.visible = false; сцена.add(кольцо, шар);
    return { кольцо, шар, т0: 0, радиус: 1 };
  });
  let следВолна = 0, тряскаДо = 0, тряскаСила = 0;
  function волна(x: number, z: number, цвет: string, радиус: number, тряска: number) {
    const в = волны[следВолна++ % волны.length];
    в.т0 = performance.now(); в.радиус = радиус;
    в.кольцо.position.set(x, 0.03, z); (в.кольцо.material as THREE.MeshBasicMaterial).color.set(цвет); в.кольцо.visible = true;
    в.шар.position.set(x, 0.9, z); в.шар.material.color.set(цвет); в.шар.visible = true;
    тряскаДо = в.т0 + 380; тряскаСила = тряска;
  }
  // столп света над костью, которой коснулся дубликат: следует за костью, быстро гаснет
  const столпы = Array.from({ length: 4 }, () => {
    const м = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color("#c6b2ff") }, uA: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uA; varying vec2 vUv;
        void main() { float a = pow(1.0 - vUv.y, 1.6) * (0.55 + 0.45 * sin(vUv.x * 6.2832 * 3.0 + vUv.y * 8.0)) * uA; gl_FragColor = vec4(uColor * 1.8, a * 1.3); }`,
    });
    const меш = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 7, 28, 1, true), м);
    меш.visible = false; меш.renderOrder = 5; сцена.add(меш);
    return { меш, м, т0: -1e9, кость: -1 };
  });
  let следСтолп = 0;
  function столп(i: number) {
    if (!кости[i]) return;
    const с = столпы[следСтолп++ % столпы.length]; с.т0 = performance.now(); с.кость = i; с.меш.visible = true;
    const p = кости[i].меш.position;
    вспышка(p.x, p.y + 0.4, p.z, ["#ffffff", "#dccbff", "#b9a2ff", "#c8ecff"], 26, 3.2, false);
    волна(p.x, p.z, "#c6b2ff", 1.3, 0); // кольцо у основания — видно, даже если кость закрывает столп
  }
  function столпыКадр(тек: number) {
    for (const с of столпы) {
      if (!с.меш.visible) continue;
      const т = (тек - с.т0) / 750;
      if (т >= 1) { с.меш.visible = false; continue; }
      const p = кости[с.кость].меш.position;
      с.меш.position.set(p.x, 3.5 + 0.1, p.z);
      const ш = 0.55 + 0.45 * Math.min(1, т * 6);
      с.меш.scale.set(ш * (1 - т * 0.4), 1, ш * (1 - т * 0.4));
      с.м.uniforms.uA.value = (т < 0.12 ? т / 0.12 : 1 - (т - 0.12) / 0.88) * 0.9;
    }
  }
  function вспышка(x: number, y: number, z: number, цвета: string[], сколько: number, сила: number, удар = true) {
    for (let k = 0; k < сколько; k++) {
      const и = искра[следИскра++ % ИСКР];
      и.p.set(x, Math.max(0.3, y), z);
      const а = Math.random() * Math.PI * 2, в = Math.random();
      и.v.set(Math.cos(а) * сила * (0.4 + в), 2 + Math.random() * сила * 0.9, Math.sin(а) * сила * (0.4 + в));
      и.срок = 0.5 + Math.random() * 0.6; и.жизнь = и.срок; и.ц.set(цвета[k % цвета.length]);
    }
    свет.position.set(x, 1.6, z); свет.color.set(цвета[1] ?? цвета[0]); свет.intensity = 26; светДо = performance.now() + 420;
    if (удар) с.onУдар?.(30, "взрыв");
  }

  // ---------- Атмосфера: частицы в свете лампы (пылинки / угли) и дрожание лампы — числа в ИВЕНТЫ.кости.атмосфера ----------
  const атм = { точки: null as THREE.Points | null, данные: [] as { ф: number; с: number }[] };
  function атмосфера() {
    if (атм.точки) { сцена.remove(атм.точки); атм.точки.geometry.dispose(); (атм.точки.material as THREE.Material).dispose(); атм.точки = null; }
    const А = ИВЕНТЫ.кости.атмосфера, н = А[ключТемы];
    if (!А.включена || !н.частиц) return;
    const поз = new Float32Array(н.частиц * 3), цв = new Float32Array(н.частиц * 3);
    атм.данные = Array.from({ length: н.частиц }, (_, k) => {
      поз[k * 3] = (Math.random() * 2 - 1) * р.bx; поз[k * 3 + 1] = 0.2 + Math.random() * 4.2; поз[k * 3 + 2] = р.zT + Math.random() * (р.zB - р.zT);
      return { ф: Math.random() * 100, с: 0.5 + Math.random() };
    });
    const г = new THREE.BufferGeometry();
    г.setAttribute("position", new THREE.BufferAttribute(поз, 3)); г.setAttribute("color", new THREE.BufferAttribute(цв, 3));
    атм.точки = new THREE.Points(г, new THREE.PointsMaterial({ size: н.размер, map: тексКруга, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    атм.точки.frustumCulled = false; сцена.add(атм.точки);
  }
  function атмосфераКадр(dt: number, t: number) {
    const А = ИВЕНТЫ.кости.атмосфера, н = А[ключТемы];
    // лампа дрожит (у торговца — нервно), без частиц тоже
    лампа.intensity = тема.силаЛампы * (А.включена ? 1 - н.лампа * (0.5 + 0.3 * Math.sin(t * 7.3) + 0.2 * Math.sin(t * 23.1) * Math.sin(t * 1.7)) : 1);
    if (!атм.точки) return;
    const поз = атм.точки.geometry.attributes.position as THREE.BufferAttribute, цв = атм.точки.geometry.attributes.color as THREE.BufferAttribute;
    const ц = new THREE.Color(н.цвет);
    атм.данные.forEach((д, k) => {
      let x = поз.getX(k), y = поз.getY(k), z = поз.getZ(k);
      y += н.подъём * д.с * dt; x += Math.sin(t * 0.4 * д.с + д.ф) * н.кружение * dt; z += Math.cos(t * 0.33 * д.с + д.ф * 1.3) * н.кружение * dt;
      if (y > 4.6 || Math.abs(x) > р.bx + 0.5 || z < р.zT - 0.5 || z > р.zB + 0.5) { // улетела — снова у сукна
        x = (Math.random() * 2 - 1) * р.bx; z = р.zT + Math.random() * (р.zB - р.zT); y = н.подъём > 0.2 ? 0.1 : 0.2 + Math.random() * 4.2;
      }
      поз.setXYZ(k, x, y, z);
      // ярче в центре луча и у пола, гаснет к верху; мерцает
      const луч = Math.max(0, 1 - Math.hypot(x / (р.bx * 1.3), (z - (р.zT + р.zB) / 2) / ((р.zB - р.zT) * 0.65)));
      const я = н.яркость * луч * Math.min(1, (4.6 - y) / 1.5) * (1 - н.мерцание * 0.5 * (1 + Math.sin(t * 3 * д.с + д.ф)));
      цв.setXYZ(k, ц.r * я, ц.g * я, ц.b * я);
    });
    поз.needsUpdate = true; цв.needsUpdate = true;
  }
  атмосфера();

  // ---------- Кости ----------
  const геом = new RoundedBoxGeometry(П.размер, П.размер, П.размер, 4, 0.12);
  const текПятна = текстураПятна(), текПодсветки = текстураПодсветки();
  const ИЗ_Z = new THREE.Vector3(0, 0, 1);
  const ЕД = new THREE.Quaternion();
  const кости: Кость[] = Array.from({ length: 4 }, () => {
    const меш = new THREE.Mesh(геом, материалыКубика("wood")); меш.castShadow = true; меш.visible = false; сцена.add(меш);
    const пятно = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: текПятна, transparent: true, depthWrite: false }));
    пятно.rotation.x = -Math.PI / 2; пятно.position.y = 0.006; пятно.visible = false; сцена.add(пятно);
    const подсветка = new THREE.Mesh(new THREE.PlaneGeometry(П.размер * 0.98, П.размер * 0.98), new THREE.MeshBasicMaterial({ map: текПодсветки, color: тема.барьер, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    подсветка.visible = false; меш.add(подсветка);
    return { подсветка, мат: null, где: "нет", меш, пятно, поз: new THREE.Vector3(), скор: new THREE.Vector3(), кв: new THREE.Quaternion(), угл: new THREE.Vector3(),
      поправка: безПоправки(), лежит: true, знач: null };
  });
  // место в лотке: кости, что в лотке (и в руке), стоят рядом по центру — одна кость встаёт посередине
  const гнездо = (i: number) => {
    const ряд = кости.map((_, j) => j).filter((j) => j === i || кости[j].где === "лоток" || кости[j].где === "рука");
    return new THREE.Vector3((ряд.indexOf(i) - (ряд.length - 1) / 2) * П.лоток.шагКостей, П.размер / 2, р.лотокZ);
  };
  const физ = (к: Кость) => ИВЕНТЫ.кости.физика3D[к.мат ?? "wood"] ?? ИВЕНТЫ.кости.физика3D.wood;
  const поправкаСейчас = (к: Кость, тек: number) => {
    let q = к.поправка[0].от;
    for (const п of к.поправка) {
      if (тек < п.t0) break;
      if (тек >= п.t1) { q = п.до; continue; }
      const t = THREE.MathUtils.clamp((тек - п.t0) / Math.max(1, п.t1 - п.t0), 0, 1);
      return п.от.clone().slerp(п.до, t * t * (3 - 2 * t));
    }
    return q;
  };
  const итоговая = (к: Кость) => к.поправка[к.поправка.length - 1].до;
  const видимыйПоворот = (к: Кость, тек = performance.now()) => к.кв.clone().multiply(поправкаСейчас(к, тек));
  const выпало = (к: Кость, тек = Infinity) => ЗНАЧЕНИЯ[граньВверх(видимыйПоворот(к, тек)).грань];
  /** Подсветить грань, что сейчас смотрит вверх (её значение засчитано). */
  const подсветить = (к: Кость, тек = Infinity) => {
    const j = граньВверх(видимыйПоворот(к, тек)).грань;
    к.подсветка.position.copy(НОРМАЛИ[j]).multiplyScalar(П.размер * 0.503);
    к.подсветка.quaternion.setFromUnitVectors(ИЗ_Z, НОРМАЛИ[j]);
    к.подсветка.userData.k = 0;
  };
  /** Ближайший «ровный» поворот (кость лежит гранью вниз) — для лотка. */
  const ровно = (q: THREE.Quaternion) => {
    let лучш = ГРУППА[0], макс = -1;
    for (const g of ГРУППА) { const d = Math.abs(g.dot(q)); if (d > макс) { макс = d; лучш = g; } }
    return лучш.clone();
  };

  // ---------- Просчёт броска наперёд ----------
  // проигрывание идёт по настоящим часам (без ограничения кадра) — совпадает с доворотом рисунка
  let запись: Запись | null = null, началоЗаписи = 0, прошлыйКадр = -1;
  const времяЗаписи = () => (performance.now() - началоЗаписи) / 1000;
  function кадрЗаписи(i: number): Float64Array | null {
    if (!запись) return null;
    const н = запись.номера.indexOf(i); if (н < 0) return null;
    const к = запись.кадры[Math.min(запись.кадры.length - 1, Math.floor(времяЗаписи() / П.шаг))];
    return к.subarray(н * ЧИСЕЛ, н * ЧИСЕЛ + ЧИСЕЛ);
  }
  function просчитать(брошенная: number, сгорит = false): Запись {
    const мир = new CANNON.World({ gravity: new CANNON.Vec3(0, -П.гравитация, 0) });
    мир.allowSleep = true;
    const матСтола = new CANNON.Material("стол"), матБарьера = new CANNON.Material("барьер");
    const пол = new CANNON.Body({ mass: 0, material: матСтола, shape: new CANNON.Plane() });
    пол.quaternion.setFromEuler(-Math.PI / 2, 0, 0); мир.addBody(пол);
    // стенки толстые и высокие — быстрая кость не проскочит
    const Т2 = 2, zc = (р.zT + р.zB) / 2, пд = (р.zB - р.zT) / 2;
    const стенки = [
      { p: [-р.bx - Т2 / 2, zc], h: [Т2 / 2, пд + Т2] }, { p: [р.bx + Т2 / 2, zc], h: [Т2 / 2, пд + Т2] },
      { p: [0, р.zT - Т2 / 2], h: [р.bx + Т2, Т2 / 2] }, { p: [0, р.zB + Т2 / 2], h: [р.bx + Т2, Т2 / 2] },
    ].map(({ p, h }) => { const b = new CANNON.Body({ mass: 0, material: матБарьера, shape: new CANNON.Box(new CANNON.Vec3(h[0], 12, h[1])) }); b.position.set(p[0], 12, p[1]); мир.addBody(b); return b; });
    const номера = кости.map((к, i) => (к.где === "стол" ? i : -1)).filter((i) => i >= 0);
    const матКостей = new Map<string, CANNON.Material>();
    const тела = номера.map((i) => {
      const к = кости[i], ф = физ(к);
      let м = матКостей.get(к.мат!);
      if (!м) {
        м = new CANNON.Material(к.мат!);
        мир.addContactMaterial(new CANNON.ContactMaterial(матСтола, м, { friction: ф.трение, restitution: ф.упругость }));
        мир.addContactMaterial(new CANNON.ContactMaterial(матБарьера, м, { friction: 0.05, restitution: Math.max(0.35, ф.упругость) }));
        for (const [ключ, друг] of матКостей) мир.addContactMaterial(new CANNON.ContactMaterial(м, друг, { friction: 0.25, restitution: (ф.упругость + физ({ мат: ключ } as Кость).упругость) / 2 }));
        мир.addContactMaterial(new CANNON.ContactMaterial(м, м, { friction: 0.25, restitution: ф.упругость }));
        матКостей.set(к.мат!, м);
      }
      const b = new CANNON.Body({ mass: ф.масса, material: м, shape: new CANNON.Box(new CANNON.Vec3(П.размер / 2, П.размер / 2, П.размер / 2)),
        linearDamping: 0.1, angularDamping: ф.гашение, sleepSpeedLimit: 0.12, sleepTimeLimit: 0.35 });
      const кз = i === брошенная ? null : кадрЗаписи(i);
      if (кз) {
        b.position.set(кз[0], кз[1], кз[2]); b.quaternion.set(кз[3], кз[4], кз[5], кз[6]);
        b.velocity.set(кз[7], кз[8], кз[9]); b.angularVelocity.set(кз[10], кз[11], кз[12]);
      } else {
        b.position.set(к.поз.x, к.поз.y, к.поз.z); b.quaternion.set(к.кв.x, к.кв.y, к.кв.z, к.кв.w);
        b.velocity.set(к.скор.x, к.скор.y, к.скор.z); b.angularVelocity.set(к.угл.x, к.угл.y, к.угл.z);
      }
      // призрак проходит сквозь кости: сталкивается только со столом и барьером
      b.collisionFilterGroup = к.мат === "ghost" ? 4 : 2; b.collisionFilterMask = к.мат === "ghost" ? 1 : 1 | 2;
      мир.addBody(b);
      if (i !== брошенная && (кз ? кз[13] > 0 : к.лежит)) b.sleep();
      return b;
    });
    const касания = new Map<number, number>();
    const взрывов = new Map<number, { сколько: number; кадр: number }>();
    const ждутВзрыва: { н: number; x: number; y: number; z: number }[] = [];
    let возрождение = -1;
    const кадры: Float64Array[] = [], события: Запись["события"] = [];
    тела.forEach((b, н) => b.addEventListener("collide", (e: any) => {
      const сила = Math.abs(e.contact.getImpactVelocityAlongNormal());
      const друг = тела.indexOf(e.body);
      if (друг >= 0) {
        if (кости[номера[н]].мат === "duplicate" && касания.get(н) !== номера[друг]) {
          // дубликат коснулся новой кости — столп света над ней (видно, чью грань он теперь скопирует); стена = номер кости
          касания.set(н, номера[друг]);
          события.push({ кадр: кадры.length, сила: 0, вид: "копия", стена: номера[друг], x: e.body.position.x, y: e.body.position.y, z: e.body.position.z });
        }
        // взрывная: удар о кость — взрыв (не чаще раза в 0,3 с, не больше N за бросок)
        const вз = взрывов.get(н) ?? { сколько: 0, кадр: -999 };
        if (кости[номера[н]].мат === "explosive" && сила > 1.5 && вз.сколько < ОЭ().взрывовЗаБросок && кадры.length - вз.кадр > 36) {
          взрывов.set(н, { сколько: вз.сколько + 1, кадр: кадры.length });
          ждутВзрыва.push({ н, x: b.position.x, y: b.position.y, z: b.position.z });
        }
      }
      if (сила < 1.2) return;
      const стена = стенки.indexOf(e.body);
      события.push({ кадр: кадры.length, сила, вид: стена >= 0 ? "барьер" : e.body === пол ? "стол" : "кость", стена, x: b.position.x, y: b.position.y, z: b.position.z });
      void н;
    }));
    const записать = () => {
      const к = new Float64Array(номера.length * ЧИСЕЛ);
      тела.forEach((b, н) => {
        const o = н * ЧИСЕЛ;
        к[o] = b.position.x; к[o + 1] = b.position.y; к[o + 2] = b.position.z;
        к[o + 3] = b.quaternion.x; к[o + 4] = b.quaternion.y; к[o + 5] = b.quaternion.z; к[o + 6] = b.quaternion.w;
        к[o + 7] = b.velocity.x; к[o + 8] = b.velocity.y; к[o + 9] = b.velocity.z;
        к[o + 10] = b.angularVelocity.x; к[o + 11] = b.angularVelocity.y; к[o + 12] = b.angularVelocity.z;
        к[o + 13] = b.sleepState === CANNON.Body.SLEEPING ? 1 : 0;
      });
      кадры.push(к);
    };
    записать();
    const макс = Math.round(П.симуляцияМакс / П.шаг);
    let пинков = 0, тихо = 0;
    for (let n = 0; n < макс; n++) {
      тела.forEach((b, н) => { const ф = физ(кости[номера[н]]); if (ф.тяжесть !== 1 && b.sleepState !== CANNON.Body.SLEEPING) b.force.y -= (ф.тяжесть - 1) * П.гравитация * b.mass; });
      мир.step(П.шаг);
      // взрывы: соседей отбрасывает и переворачивает (тяжёлых — слабее; призрака не задевает)
      for (const вз of ждутВзрыва.splice(0)) {
        события.push({ кадр: кадры.length, сила: 30, вид: "взрыв", стена: -1, x: вз.x, y: вз.y, z: вз.z });
        тела.forEach((b, н) => {
          if (н === вз.н || кости[номера[н]].мат === "ghost") return;
          const dx = b.position.x - вз.x, dz = b.position.z - вз.z, d = Math.hypot(dx, dz) || 0.01;
          if (d > ОЭ().взрывРадиус) return;
          // у края радиуса слабее, но подбрасывает всегда — чтобы кость успела перевернуться (и у самого барьера)
          const лёгкость = 1 / Math.pow(b.mass, 0.6), k = (0.5 + 0.5 * (1 - d / ОЭ().взрывРадиус)) * лёгкость;
          b.wakeUp();
          b.velocity.x = b.velocity.x * 0.3 + (dx / d) * ОЭ().взрывСила * k; b.velocity.z = b.velocity.z * 0.3 + (dz / d) * ОЭ().взрывСила * k;
          b.velocity.y = Math.max(b.velocity.y, 0) + Math.min(17, ОЭ().взрывПодброс * k);
          const кр = ОЭ().взрывКручение * Math.min(1.6, k);
          b.angularVelocity.set((Math.random() < 0.5 ? -1 : 1) * кр * (0.6 + Math.random() * 0.4), (Math.random() - 0.5) * кр * 0.3, (Math.random() < 0.5 ? -1 : 1) * кр * (0.6 + Math.random() * 0.4));
        });
        const сам = тела[вз.н]; сам.wakeUp(); сам.velocity.y = Math.max(сам.velocity.y, 0) + 4;
      }
      // страховка: кость не может оказаться за барьером
      for (const b of тела) if (!внутри(b.position, 0.3) || b.position.y < 0) {
        наПлощадку(b.position, 0.55); b.position.y = Math.max(П.размер / 2, b.position.y);
        b.velocity.x *= -0.4; b.velocity.z *= -0.4;
      }
      записать();
      // кость мелко дрожит (лежит на другой, упёрлась в барьер) и не засыпает — все тихие 0,35 с подряд: легли
      const тихие = тела.every((b) => b.sleepState === CANNON.Body.SLEEPING || (b.velocity.length() < 0.4 && b.angularVelocity.length() < 0.8));
      тихо = тихие ? тихо + 1 : 0;
      if (тихо > 42 && n > 1.5 / П.шаг) тела.forEach((b) => b.sleep());
      if (тела.every((b) => b.sleepState === CANNON.Body.SLEEPING)) {
        // кость встала на ребро или легла на другую — лёгкий толчок, пусть ляжет ровно (всё ещё внутри просчёта)
        const кривые = тела.filter((b) => граньВверх(b.quaternion).ровно < 0.97 || b.position.y > П.размер * 0.8);
        if (кривые.length && пинков < 4) {
          пинков++; тихо = 0;
          for (const b of кривые) { b.wakeUp(); b.velocity.set((Math.random() - 0.5) * 2, 3.5, (Math.random() - 0.5) * 2); b.angularVelocity.set((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6); }
          continue;
        }
        // феникс лёг черепом: все кости с черепом (и он сам) вспыхивают, подпрыгивают и переворачиваются
        const нф = номера.indexOf(брошенная);
        if (сгорит && возрождение < 0 && нф >= 0) {
          возрождение = кадры.length;
          тела.forEach((b, н) => {
            const череп = н === нф || ЗНАЧЕНИЯ[граньВверх(new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w).multiply(итоговая(кости[номера[н]]))).грань] === 1;
            if (!череп) return;
            события.push({ кадр: кадры.length, сила: н === нф ? 25 : 18, вид: "феникс", стена: -1, x: b.position.x, y: b.position.y, z: b.position.z });
            const л = 1 / Math.pow(b.mass, 0.35);
            b.wakeUp(); b.velocity.set((Math.random() - 0.5) * 3, ОЭ().фениксПодброс * л, (Math.random() - 0.5) * 3);
            b.angularVelocity.set((Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 8), (Math.random() - 0.5) * 6, (Math.random() < 0.5 ? -1 : 1) * (12 + Math.random() * 8));
          });
          // пока феникс лежал черепом, он для игры ещё «в полёте» — иначе итог посчитается раньше времени
          for (let k = кадры.length - 1; k >= 0 && кадры[k][нф * ЧИСЕЛ + 13] > 0; k--) кадры[k][нф * ЧИСЕЛ + 13] = 0;
          пинков = 0; тихо = 0;
          continue;
        }
        break;
      }
    }
    const последний = кадры[кадры.length - 1];
    for (let н = 0; н < номера.length; н++) последний[н * ЧИСЕЛ + 13] = 1; // к концу просчёта все лежат
    return { кадры, номера, события, касания, возрождение };
  }

  // ---------- Рука и бросок ----------
  let можноБросать = false, держим: { i: number; id: number; touch: boolean } | null = null;
  const след: { p: THREE.Vector3; t: number; py: number }[] = [];
  const цельРуки = new THREE.Vector3();
  function вРуку(x: number, y: number) {
    const p = точкаНаЗемле(x, y, П.высотаРуки);
    p.x = THREE.MathUtils.clamp(p.x, -р.bx - 2, р.bx + 2); p.z = THREE.MathUtils.clamp(p.z, р.zT - 2, р.лотокZ + 6); // ниже лотка — можно, для разгона
    return p;
  }
  const наЭкране = (e: { clientX: number; clientY: number }) => { const r = холст.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  function взять(x: number, y: number, id: number, touch: boolean) {
    // берётся ближайшая к пальцу кость из лотка
    let лучш = -1, мин = Infinity;
    кости.forEach((к, i) => {
      if (к.где !== "лоток") return;
      const э = к.поз.clone().project(камера), d = Math.hypot(э.x - ((x / холст.clientWidth) * 2 - 1), э.y - (-(y / холст.clientHeight) * 2 + 1));
      if (d < мин) { мин = d; лучш = i; }
    });
    if (лучш < 0) return false;
    const к = кости[лучш];
    к.где = "рука"; держим = { i: лучш, id, touch };
    цельРуки.copy(вРуку(x, y)); след.length = 0; след.push({ p: цельРуки.clone(), t: performance.now(), py: y });
    с.onВзяли?.(лучш);
    return true;
  }
  function тап(x: number, y: number) {
    const луч = new THREE.Raycaster(); луч.setFromCamera(new THREE.Vector2((x / холст.clientWidth) * 2 - 1, -(y / холст.clientHeight) * 2 + 1), камера);
    const видимые = кости.filter((к) => к.меш.visible);
    const hit = луч.intersectObjects(видимые.map((к) => к.меш), false)[0];
    let i = hit ? кости.findIndex((к) => к.меш === hit.object) : -1;
    if (i < 0) {
      // мимо — ближайшая кость в пределах пальца
      let мин = 0.12;
      кости.forEach((к, j) => { if (!к.меш.visible) return; const э = к.поз.clone().project(камера), d = Math.hypot(э.x - ((x / холст.clientWidth) * 2 - 1), э.y - (-(y / холст.clientHeight) * 2 + 1)); if (d < мин) { мин = d; i = j; } });
    }
    if (i >= 0 && кости[i].где === "лоток") {
      // тап по кости в лотке — она подпрыгивает и чуть проворачивается (отклик: «тебя заметили»)
      const к = кости[i]; к.скор.y = 5.5;
      к.кв.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9)));
    }
    с.onТап?.(i, i < 0 ? "пусто" : кости[i].где === "стол" ? "стол" : "лоток");
  }
  function отпустили(x: number, y: number, отмена: boolean) {
    const д = держим; if (!д) return;
    держим = null;
    const к = кости[д.i];
    const тек = performance.now(), свежие = след.filter((s) => тек - s.t < 110), ф = физ(к);
    const v = new THREE.Vector3();
    if (свежие.length >= 2) {
      const а = свежие[0], б = свежие[свежие.length - 1], dt = Math.max(0.016, (б.t - а.t) / 1000);
      v.copy(б.p).sub(а.p).divideScalar(dt);
    }
    // выше лотка — бросок, как бы ни бросили; в лотке и ниже — только если резко повели вверх (разгон), иначе кость вернулась
    if (отмена || (y > р.лотокВерхPx - 6 && v.z > -П.разгон)) { к.где = "лоток"; return; }
    v.multiplyScalar(П.силаБроска * ф.бросок);
    v.y = 0;
    if (v.length() > П.максСкорость * ф.бросок) v.setLength(П.максСкорость * ф.бросок);
    const скорость = v.length(), резко = скорость > П.порогРезко * ф.бросок;
    const k = THREE.MathUtils.clamp((скорость - 6) / (П.порогРезко - 6), 0, 1);
    к.поз.copy(к.меш.position); наПлощадку(к.поз, 0.6); к.поз.y = П.высотаРуки;
    к.скор.set(v.x, THREE.MathUtils.lerp(П.подъёмМедленно, П.подъёмРезко, k) * (скорость < 2 ? 0.3 : 1), v.z);
    const ось = скорость > 0.5 ? ВВЕРХ.clone().cross(v).normalize().multiplyScalar(скорость * П.вращение * ф.вращение) : new THREE.Vector3();
    const r = () => (Math.random() - 0.5) * 9 * ф.вращение;
    к.угл.set(ось.x + r(), r() * 1.2, ось.z + r());
    if (к.мат === "duplicate") {
      // дубликат нельзя просто положить на нужную кость: отпустили — резко закручивается и отскакивает в сторону
      const а = Math.random() * Math.PI * 2, кр = 28 + Math.random() * 10;
      к.скор.x += Math.cos(а) * 4.5; к.скор.z += Math.sin(а) * 4.5; к.скор.y = Math.max(к.скор.y, 6);
      к.угл.set((Math.random() < 0.5 ? -1 : 1) * кр, (Math.random() - 0.5) * 12, (Math.random() < 0.5 ? -1 : 1) * кр);
    }
    к.кв.copy(к.меш.quaternion);
    к.где = "стол"; к.лежит = false; к.знач = null; к.поправка = безПоправки();
    // значение выбирается заранее (по весам материала): у феникса череп запускает перерождение
    const заранее = к.мат === "duplicate" ? null : с.значение?.(д.i, к.мат!) ?? null;
    const сгорит = к.мат === "phoenix" && заранее === 1;
    const нов = просчитать(д.i, сгорит);
    // Какая грань окажется сверху — известно; рисунок доворачивается к нужному значению, пока кость высоко и крутится
    const н = нов.номера.indexOf(д.i), посл = нов.кадры.length - 1;
    const кв = (кадр: number, нн: number) => { const f = нов.кадры[кадр].subarray(нн * ЧИСЕЛ); return new THREE.Quaternion(f[3], f[4], f[5], f[6]); };
    const доворот = (знач: number, грань: number) => {
      const jd = ЗНАЧЕНИЯ.indexOf(знач);
      const подходят = ГРУППА.filter((g) => НОРМАЛИ[jd].clone().applyQuaternion(g).dot(НОРМАЛИ[грань]) > 0.99);
      return подходят[Math.floor(Math.random() * подходят.length)].clone();
    };
    const вМс = (кадр: number) => тек + кадр * П.шаг * 1000;
    /** Окно, где кость высоко в воздухе (с кадра от): [начало, конец]. */
    const окноВысоко = (нн: number, от: number): [number, number] => {
      let a = от; while (a < посл && a - от < 20 && нов.кадры[a][нн * ЧИСЕЛ + 1] <= 1.25) a++;
      let b = a; while (b < посл && b - a < 30 && нов.кадры[b][нн * ЧИСЕЛ + 1] > 1.25) b++;
      return [a, b];
    };
    /** Окно, где кость быстро кувыркается (для сбитого дубликата). */
    const окноКувырка = (нн: number): [number, number] | null => {
      for (let a = 0; a < посл; a++) {
        const f = нов.кадры[a]; if (Math.hypot(f[нн * ЧИСЕЛ + 10], f[нн * ЧИСЕЛ + 11], f[нн * ЧИСЕЛ + 12]) < 7) continue;
        let b = a; while (b < посл && b - a < 30) { const g = нов.кадры[b]; if (Math.hypot(g[нн * ЧИСЕЛ + 10], g[нн * ЧИСЕЛ + 11], g[нн * ЧИСЕЛ + 12]) < 7) break; b++; }
        if (b - a >= 6) return [a, b];
        a = b;
      }
      return null;
    };
    const ЧЕРЕП_1 = 1;
    if (к.мат !== "duplicate" || !нов.касания.has(н)) {
      const хочу = заранее ?? с.значение?.(д.i, к.мат!) ?? ЗНАЧЕНИЯ[граньВверх(кв(посл, н)).грань];
      if (нов.возрождение > 0) {
        // феникс: ложится черепом, вспыхивает и подпрыгивает вместе с остальными черепами — дальше честная физика
        const R1 = доворот(ЧЕРЕП_1, граньВверх(кв(нов.возрождение - 1, н)).грань), [a1, b1] = окноВысоко(н, 0);
        к.поправка = [{ от: ЕД.clone(), до: R1, t0: вМс(a1), t1: вМс(b1) }];
      } else {
        const [a, b] = окноВысоко(н, 0);
        к.поправка = [{ от: ЕД.clone(), до: доворот(хочу, граньВверх(кв(посл, н)).грань), t0: вМс(a), t1: вМс(b) }];
      }
    }
    // дубликаты: выпадает то же, что у кости, которой коснулись последней (её итог уже известен)
    for (const [нн, цель] of нов.касания) {
      const кд = кости[нов.номера[нн]], нц = нов.номера.indexOf(цель);
      if (нц < 0) continue;
      const знач = ЗНАЧЕНИЯ[граньВверх(кв(посл, нц).multiply(итоговая(кости[цель]))).грань];
      const окно = нов.номера[нн] === д.i ? окноВысоко(нн, 0) : окноКувырка(нн);
      if (!окно) continue; // не кувыркалась — подменить незаметно нельзя, остаётся как легла
      const R = доворот(знач, граньВверх(кв(посл, нн)).грань);
      кд.поправка = [...кд.поправка.filter((п) => п.t1 <= вМс(окно[0])), { от: итоговая(кд).clone(), до: R, t0: вМс(окно[0]), t1: вМс(окно[1]) }];
    }
    // остальные кости продолжают с того же места — их записи заменяет новая (физика та же)
    for (const i of нов.номера) if (i !== д.i) { const кз = кадрЗаписи(i); if (кз) { кости[i].поз.set(кз[0], кз[1], кз[2]); кости[i].кв.set(кз[3], кз[4], кз[5], кз[6]); } }
    запись = нов; началоЗаписи = тек; прошлыйКадр = 0;
    с.onБросок?.(д.i, резко, скорость);
  }

  // Палец ведём по touch-событиям (pointercancel на iOS прилетает посреди свайпа), мышь — по pointer
  const вниз = (e: PointerEvent) => {
    if (держим) return;
    const { x, y } = наЭкране(e);
    if (можноБросать) {
      if (взять(x, y, e.pointerId, e.pointerType === "touch")) { e.preventDefault(); try { холст.setPointerCapture(e.pointerId); } catch { /* нет */ } }
    } else тап(x, y);
  };
  const ведём = (x: number, y: number) => {
    цельРуки.copy(вРуку(x, y));
    след.push({ p: цельРуки.clone(), t: performance.now(), py: y }); if (след.length > 12) след.shift();
  };
  const двигМышь = (e: PointerEvent) => { if (держим && !держим.touch && e.pointerId === держим.id) { const { x, y } = наЭкране(e); ведём(x, y); } };
  const вверхМышь = (e: PointerEvent) => { if (держим && !держим.touch && e.pointerId === держим.id) { const { x, y } = наЭкране(e); отпустили(x, y, e.type === "pointercancel"); } };
  const двигПалец = (e: TouchEvent) => { if (!держим?.touch) return; e.preventDefault(); const t = e.touches[0]; if (t) { const { x, y } = наЭкране(t); ведём(x, y); } };
  const вверхПалец = (e: TouchEvent) => {
    if (!держим?.touch || e.touches.length) return;
    const t = e.changedTouches[0], п = след[след.length - 1];
    const { x, y } = t ? наЭкране(t) : { x: 0, y: п?.py ?? 0 };
    отпустили(x, y, e.type === "touchcancel");
  };
  холст.addEventListener("pointerdown", вниз);
  addEventListener("pointermove", двигМышь); addEventListener("pointerup", вверхМышь); addEventListener("pointercancel", вверхМышь);
  addEventListener("touchmove", двигПалец, { passive: false }); addEventListener("touchend", вверхПалец); addEventListener("touchcancel", вверхПалец);

  // ---------- Цикл ----------
  let прошлый = performance.now(), кадрыFps = 0, замер = прошлый, жив = true;
  const v3 = new THREE.Vector3(), q3 = new THREE.Quaternion();
  function кадр(тек: number) {
    if (!жив) return;
    const dt = Math.min(0.05, (тек - прошлый) / 1000); прошлый = тек;
    // проигрываем просчитанный бросок
    if (запись) {
      const n = Math.min(запись.кадры.length - 1, Math.floor(времяЗаписи() / П.шаг));
      for (const соб of запись.события) if (соб.кадр > прошлыйКадр && соб.кадр <= n) {
        if (соб.вид === "барьер" && соб.сила > 1.5) импульс(соб.стена, соб.x, соб.y, соб.z, соб.сила);
        if (соб.вид === "взрыв") { вспышка(соб.x, соб.y, соб.z, ["#fff3b0", "#ffb030", "#ff5a1f", "#c41f12", "#2a0a05"], 90, 11); волна(соб.x, соб.z, "#ff8a2a", ОЭ().взрывРадиус, 0.22); }
        if (соб.вид === "копия") столп(соб.стена);
        if (соб.вид === "феникс") { вспышка(соб.x, соб.y, соб.z, ["#fff8d0", "#ffd23a", "#ff8a1f", "#ff4a1a"], соб.сила > 20 ? 60 : 30, 6); волна(соб.x, соб.z, "#ffb03a", соб.сила > 20 ? 2.4 : 1.4, соб.сила > 20 ? 0.08 : 0); }
        if (соб.сила > 2.5 && соб.вид !== "копия") с.onУдар?.(соб.сила, соб.вид);
      }
      прошлыйКадр = n;
    }
    кости.forEach((к, i) => {
      if (к.где === "нет") { к.меш.visible = false; к.пятно.visible = false; return; }
      к.меш.visible = true; к.пятно.visible = true;
      const ф = физ(к);
      if (к.где === "стол") {
        const кз = кадрЗаписи(i);
        if (кз) {
          к.поз.set(кз[0], кз[1], кз[2]); к.кв.set(кз[3], кз[4], кз[5], кз[6]);
          const лежит = кз[13] > 0;
          if (лежит !== к.лежит) {
            к.лежит = лежит;
            if (лежит) { к.знач = выпало(к, тек); подсветить(к, тек); с.onЛегла?.(i, к.знач); } else { к.знач = null; с.onСдвинулась?.(i); }
          }
        }
        к.меш.position.copy(к.поз); к.меш.quaternion.copy(видимыйПоворот(к, тек));
        if (МАТЕРИАЛЫ[к.мат!]?.блеск) { /* перелив — ниже, общий для материала */ }
      } else {
        // лоток и рука: пружина к месту; тяжёлая кость тянется за пальцем с запаздыванием
        const рука = к.где === "рука", цель = рука ? цельРуки : гнездо(i);
        const жёст = рука ? 160 / ф.масса + 40 : 60, гаш = рука ? 2 * Math.sqrt(жёст) * 0.75 : 14;
        к.скор.addScaledVector(v3.copy(цель).sub(к.поз).multiplyScalar(жёст).addScaledVector(к.скор, -гаш), dt);
        к.поз.addScaledVector(к.скор, dt);
        if (рука) {
          // трясут — кость раскручивается от движения руки
          к.угл.x += к.скор.z * 2.2 * ф.вращение * dt * 10; к.угл.z -= к.скор.x * 2.2 * ф.вращение * dt * 10;
          к.угл.multiplyScalar(Math.pow(0.25, dt));
          к.угл.y = 1.5;
          const w = к.угл.length();
          if (w > 0.001) к.кв.premultiply(q3.setFromAxisAngle(v3.copy(к.угл).normalize(), w * dt));
        } else {
          к.кв.slerp(ровно(к.кв), Math.min(1, dt * 8)); к.угл.set(0, 0, 0);
          if (к.поз.y < П.размер / 2) { к.поз.y = П.размер / 2; к.скор.y = Math.abs(к.скор.y) * 0.3; }
        }
        к.кв.normalize();
        к.меш.position.copy(к.поз); к.меш.quaternion.copy(к.кв);
      }
      // засчитанная грань светится, пока кость лежит на столе (сбили — гаснет, легла — загорается на новой)
      const свет = к.где === "стол" && к.лежит;
      const мп = к.подсветка.material as THREE.MeshBasicMaterial;
      const ud = к.подсветка.userData as { k?: number };
      ud.k = свет ? Math.min(1, (ud.k ?? 0) + dt * 3) : Math.max(0, (ud.k ?? 0) - dt * 6);
      мп.opacity = ud.k * (0.72 + 0.13 * Math.sin(тек / 320));
      к.подсветка.visible = мп.opacity > 0.01;
      // контактная тень: темнее и меньше у самого стола
      const h = Math.max(0, к.меш.position.y - П.размер / 2);
      к.пятно.position.set(к.меш.position.x, 0.006, к.меш.position.z);
      к.пятно.scale.setScalar(1.55 + h * 0.35); (к.пятно.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 - h * 0.28);
    });
    // искры: летят, падают, гаснут
    for (let k = 0; k < ИСКР; k++) {
      const и = искра[k];
      if (и.жизнь > 0) { и.жизнь -= dt; и.v.y -= 16 * dt; и.v.multiplyScalar(Math.pow(0.35, dt)); и.p.addScaledVector(и.v, dt); if (и.p.y < 0.05) { и.p.y = 0.05; и.v.y *= -0.3; } }
      const я = Math.max(0, и.жизнь / и.срок);
      искрыПоз[k * 3] = и.p.x; искрыПоз[k * 3 + 1] = я > 0 ? и.p.y : -99; искрыПоз[k * 3 + 2] = и.p.z;
      искрыЦвет[k * 3] = и.ц.r * я; искрыЦвет[k * 3 + 1] = и.ц.g * я; искрыЦвет[k * 3 + 2] = и.ц.b * я;
    }
    искрыГеом.attributes.position.needsUpdate = true; искрыГеом.attributes.color.needsUpdate = true;
    свет.intensity = тек < светДо ? 26 * ((светДо - тек) / 420) : 0;
    // особые кости светятся: взрывная пульсирует, феникс мерцает, призрак «дышит»
    const t = тек / 1000;
    for (const м of кэшМатериалов.get("explosive") ?? []) м.emissiveIntensity = 0.35 + 0.3 * Math.max(0, Math.sin(t * 5));
    for (const м of кэшМатериалов.get("phoenix") ?? []) м.emissiveIntensity = 0.5 + 0.15 * Math.sin(t * 13) + 0.1 * Math.sin(t * 7.3);
    for (const м of кэшМатериалов.get("ghost") ?? []) { м.opacity = 0.55 + 0.12 * Math.sin(t * 2); }
    for (const м of кэшМатериалов.get("duplicate") ?? []) м.iridescenceThicknessRange = [150 + Math.sin(t * 1.3) * 120, 700 + Math.sin(t * 0.8) * 250];
    // перелив обсидиана «дышит»
    for (const м of кэшМатериалов.get("obsidian") ?? []) м.iridescenceThicknessRange = [220 + Math.sin(t * 0.9) * 120, 650 + Math.sin(t * 0.6 + 1) * 200];
    for (const ст of стены) { ст.флеш.value = Math.max(0, ст.флеш.value - dt * 2.2); (ст.меш.material as THREE.ShaderMaterial).uniforms.uTime.value = t; }
    for (const к of кольца) {
      if (!к.м.visible) continue;
      const tt = (тек - к.т0) / 650;
      if (tt >= 1) { к.м.visible = false; continue; }
      к.м.scale.setScalar((0.4 + tt * 2.2) * к.сила); (к.м.material as THREE.MeshBasicMaterial).opacity = (1 - tt) * (1 - tt);
    }
    атмосфераКадр(dt, тек / 1000); столпыКадр(тек);
    // волны: кольцо быстро расходится до радиуса взрыва и гаснет, шар света вспыхивает и тает
    for (const в of волны) {
      if (!в.кольцо.visible) continue;
      const tt = (тек - в.т0) / 520;
      if (tt >= 1) { в.кольцо.visible = false; в.шар.visible = false; continue; }
      const e = 1 - Math.pow(1 - tt, 3);
      в.кольцо.scale.setScalar(0.3 + e * в.радиус * 1.05); (в.кольцо.material as THREE.MeshBasicMaterial).opacity = (1 - tt) * 1.2;
      const ш = Math.min(1, tt * 4); в.шар.scale.setScalar(0.5 + ш * в.радиус * 0.9); в.шар.material.opacity = Math.max(0, 1 - tt * 2.2);
    }
    // счёт на сукне: проявляется, при смене числа — толчок
    счётПоказ += ((счётСейчас ? 0.5 : 0) - счётПоказ) * Math.min(1, dt * 6);
    (табло.material as THREE.MeshBasicMaterial).opacity = счётПоказ; табло.visible = счётПоказ > 0.01;
    const уд = Math.max(0, 1 - (тек - счётУд) / 380), шТ = р.bx * 2 * 0.98 * (1 + 0.06 * уд * уд);
    табло.scale.set(шТ, шТ, 1);
    // встряска камеры от взрыва
    const тряска = тек < тряскаДо ? тряскаСила * ((тряскаДо - тек) / 380) : 0;
    const камБыла = камера.position.clone();
    if (тряска > 0) камера.position.add(new THREE.Vector3((Math.random() - 0.5) * тряска, (Math.random() - 0.5) * тряска * 0.5, (Math.random() - 0.5) * тряска));
    рендер.render(сцена, камера);
    камера.position.copy(камБыла);
    кадрыFps++; if (тек - замер > 1000) { с.onКадры?.(кадрыFps); кадрыFps = 0; замер = тек; }
    requestAnimationFrame(кадр);
  }
  requestAnimationFrame(кадр);

  const сменить = (к: Кость, мат: string) => { к.мат = мат; к.меш.material = материалыКубика(мат); к.меш.castShadow = мат !== "ghost"; };
  return {
    положить: (i, мат) => {
      const к = кости[i];
      if (!мат) { к.где = "нет"; к.мат = null; return; }
      const была = к.где === "лоток" || к.где === "рука";
      сменить(к, мат);
      if (!была) { к.поз.copy(гнездо(i)).setY(3.2); к.скор.set(0, -4, 0); к.кв.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6)); }
      else к.скор.y += 6; // в лотке сменили материал — подпрыгнула
      к.где = "лоток"; к.лежит = true; к.знач = null;
    },
    наСтол: (i, мат, знач) => {
      const к = кости[i];
      сменить(к, мат);
      const jd = ЗНАЧЕНИЯ.indexOf(знач);
      const g = ГРУППА.find((x) => НОРМАЛИ[jd].clone().applyQuaternion(x).dot(ВВЕРХ) > 0.99)!;
      к.кв.setFromAxisAngle(ВВЕРХ, (Math.random() - 0.5) * 0.8).multiply(g);
      const zc = (р.zT + р.zB) / 2;
      к.поз.set((i - 1.5) * 1.7 + (Math.random() - 0.5) * 0.4, П.размер / 2, zc + (Math.random() - 0.5) * 1.2);
      к.скор.set(0, 0, 0); к.угл.set(0, 0, 0);
      к.поправка = безПоправки();
      к.где = "стол"; к.лежит = true; к.знач = знач; подсветить(к);
      if (запись) { const н = запись.номера.indexOf(i); if (н >= 0) запись.номера[н] = -1; }
    },
    вЛоток: (номера) => {
      for (const i of номера) {
        const к = кости[i]; if (к.где !== "стол") continue;
        к.кв.copy(видимыйПоворот(к, Infinity)); к.поправка = безПоправки();
        к.скор.set(0, 7, 0); к.где = "лоток"; к.лежит = true; к.знач = null;
        if (запись) { const н = запись.номера.indexOf(i); if (н >= 0) запись.номера[н] = -1; }
      }
    },
    материал: (i, мат) => сменить(кости[i], мат),
    броски: (можно) => { можноБросать = можно; if (!можно && держим) { кости[держим.i].где = "лоток"; держим = null; } },
    поля: (сверху, снизу) => { if (о.сверху === сверху && о.снизу === снизу) return; о.сверху = сверху; о.снизу = снизу; разметка(); },
    лотокВерх: () => р.лотокВерхPx,
    счёт: (сумма, нужно) => {
      const было = счётСейчас;
      счётСейчас = сумма == null ? null : { сумма, нужно };
      if (сумма != null && (было?.сумма !== сумма || было?.нужно !== нужно)) { if (было && было.сумма !== сумма) счётУд = performance.now(); нарисоватьСчёт(); }
    },
    тема: (т) => {
      тема = ТЕМЫ[т]; ключТемы = т; if (счётСейчас) нарисоватьСчёт(); атмосфера();
      сцена.background = new THREE.Color(тема.фон); (сцена.fog as THREE.Fog).color.set(тема.фон);
      небо.intensity = тема.небо; сцена.environmentIntensity = тема.окружение;
      лампа.color.set(тема.лампа); лампа.intensity = тема.силаЛампы; лампаЛотка.color.set(тема.лоток);
      (сукно.material as THREE.MeshStandardMaterial).color.set(тема.сукно);
      кольца.forEach((к) => (к.м.material as THREE.MeshBasicMaterial).color.set(тема.барьер));
      кости.forEach((к) => (к.подсветка.material as THREE.MeshBasicMaterial).color.set(тема.барьер));
      разметка();
    },
    уничтожить: () => {
      жив = false; removeEventListener("resize", разметка);
      холст.removeEventListener("pointerdown", вниз);
      removeEventListener("pointermove", двигМышь); removeEventListener("pointerup", вверхМышь); removeEventListener("pointercancel", вверхМышь);
      removeEventListener("touchmove", двигПалец); removeEventListener("touchend", вверхПалец); removeEventListener("touchcancel", вверхПалец);
      окружение.dispose(); pmrem.dispose(); рендер.dispose();
    },
  };
}
