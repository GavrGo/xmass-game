// СТЕНД: честные 3D-кости — three.js (картинка) + cannon-es (физика). Пока не в игре, проба ощущений.
// Экран в игре — src/screens/DiceLab.tsx (/lab/dice3d, кнопка в админке), отдельная страница — dice-lab.html (dev).
// 4 кости по очереди: зажать где угодно, вести по всему экрану, бросить свайпом в любую сторону над площадкой.
// Стол бесконечный, площадка — шестиугольник из энергетического барьера: удар даёт импульс в месте касания.
// Медленно — дугой, резко — низко и быстро. Отпустили вне площадки — кость возвращается в руку.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import * as CANNON from "cannon-es";

// ---------- Числа стенда (крутить здесь) ----------
export const П = {
  размер: 1,            // ребро кубика
  гравитация: 32,       // сильнее земной — бросок бодрее (масштаб «стола» крупный)
  трение: 0.32, упругость: 0.38,
  гашениеЛин: 0.12, гашениеУгл: 0.18,
  радиус: 5.4,          // шестиугольник площадки: от центра до вершины (вершины сверху и снизу)
  костей: 4,
  высотаРуки: 2.2,      // на какой высоте кость «в руке»
  силаБроска: 0.9, максСкорость: 38,
  подъёмМедленно: 9, подъёмРезко: 2.5, порогРезко: 22, // вертикальная скорость: медленный бросок — дугой, резкий — низко
  вращение: 1.1,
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

type Мат = { имя: string; фон: (c: CanvasRenderingContext2D, грань: number) => void; точки: string; череп: string; дыры?: string;
  свойства: THREE.MeshPhysicalMaterialParameters; блеск?: boolean };
export const МАТЕРИАЛЫ: Record<string, Мат> = {
  wood: { имя: "Дерево", фон: полосыДерева, точки: "#2b1606", череп: "#f3e2c8", свойства: { metalness: 0, roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.5 } },
  gold: { имя: "Золото", фон: (c) => градиент(c, "#fff8d6", "#f7d76a", "#e3b23c", "#fff0b0"), точки: "#5a3600", череп: "#fffbe8",
    свойства: { metalness: 1, roughness: 0.14, clearcoat: 0.4, clearcoatRoughness: 0.1, envMapIntensity: 3 } },
  // на светлом кристалле точки и череп тёмные (как на золоте), глазницы черепа — светлые
  emerald: { имя: "Изумруд", фон: (c, г) => кристалл(c, 11 + г * 7), точки: "#04301b", череп: "#053620", дыры: "#a8f0c8",
    свойства: { metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.57, specularIntensity: 1, envMapIntensity: 2.2,
      emissive: new THREE.Color("#0b6a3c"), emissiveIntensity: 0.35 } },
  plastic: { имя: "Пластик", фон: (c) => градиент(c, "#ff7a7a", "#e0192c", "#a50a1b"), точки: "#ffffff", череп: "#ffffff", свойства: { metalness: 0, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 } },
  obsidian: { имя: "Обсидиан", фон: (c, г) => обсидиан(c, 3 + г * 13), точки: "#d9b8ff", череп: "#eadcff", блеск: true,
    // перелив — иридисценция (плёнка, как бензин на воде): цвет бликов зависит от угла и «дышит» во времени
    свойства: { metalness: 0.35, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [250, 700], envMapIntensity: 3.6 } },
};
const ТОЧКИ: Record<number, [number, number][]> = {
  2: [[28, 28], [72, 72]], 3: [[26, 26], [50, 50], [74, 74]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]], 6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};
// тот же череп, что на гранях в игре (DiceParts.tsx)
const ЧЕРЕП = "M50 6C27 6 9 23 9 45c0 9 2.5 15 6 19.5-2.6 4.6-1.3 10.6 3.6 12.4 4.4 1.6 9.4 1.4 12.4 3.6V89c0 2.8 2.2 5 5 5h28c2.8 0 5-2.2 5-5v-8.5c3-2.2 8-2 12.4-3.6 4.9-1.8 6.2-7.8 3.6-12.4C88.5 60 91 54 91 45 91 23 73 6 50 6z";
const ЧЕРЕП_ДЫРЫ = "M28 49h10a6 6 0 0 1 6 6v.5a6 6 0 0 1-6 6H28a6 6 0 0 1-6-6V55a6 6 0 0 1 6-6zM62 49h10a6 6 0 0 1 6 6v.5a6 6 0 0 1-6 6H62a6 6 0 0 1-6-6V55a6 6 0 0 1 6-6zM50 66.5c1.4 0 2.4.8 3.1 2l3.5 6.4c.9 1.7-.3 3.6-2.2 3.6h-8.8c-1.9 0-3.1-1.9-2.2-3.6l3.5-6.4c.7-1.2 1.7-2 3.1-2zM40.5 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2zM48.4 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2zM56.3 85.5a1.6 1.6 0 0 1 3.2 0V95h-3.2z";

function текстураГрани(м: Мат, n: number, грань: number): THREE.CanvasTexture {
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
const материалыКубика = (ключ: string) => ЗНАЧЕНИЯ.map((n, г) => {
  const м = МАТЕРИАЛЫ[ключ];
  return new THREE.MeshPhysicalMaterial({ map: текстураГрани(м, n, г), ...м.свойства });
});

/** Мягкая «контактная» тень прямо под кубиком — чтобы он стоял на столе, а не парил. */
function текстураПятна() {
  const { cv, c } = холстик();
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(0,0,0,.75)"); g.addColorStop(0.45, "rgba(0,0,0,.45)"); g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(cv);
}
/** Кольцо импульса барьера. */
function текстураКольца() {
  const { cv, c } = холстик();
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(255,230,160,.0)"); g.addColorStop(0.55, "rgba(255,215,120,.15)"); g.addColorStop(0.8, "rgba(255,225,150,.95)"); g.addColorStop(1, "rgba(255,200,90,0)");
  c.fillStyle = g; c.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(cv);
}
/** Сукно: мелкий ворс (шум), чтобы под светом стол не был пластиковым. */
function текстураСукна() {
  const { cv, c } = холстик();
  const img = c.createImageData(S, S), r = случ(5);
  for (let i = 0; i < S * S; i++) { const v = 128 + (r() - 0.5) * 34; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  c.putImageData(img, 0, 0);
  const т = new THREE.CanvasTexture(cv); т.wrapS = т.wrapT = THREE.RepeatWrapping; т.repeat.set(40, 40);
  return т;
}

// Энергетический барьер: снизу светящаяся кромка, вверх — прозрачный градиент, бегущие полосы; вспышка от удара
const ШЕЙДЕР_БАРЬЕРА = {
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform vec3 uColor; uniform float uTime; uniform float uFlash; varying vec2 vUv;
    void main() {
      float edge = smoothstep(0.08, 0.0, vUv.y);                          // яркая кромка у стола
      float wall = pow(1.0 - vUv.y, 2.2) * 0.16;                          // лёгкая «стена» вверх
      float bands = (0.5 + 0.5 * sin(vUv.y * 40.0 - uTime * 3.0)) * pow(1.0 - vUv.y, 3.0) * 0.08;
      float sides = smoothstep(0.0, 0.04, vUv.x) * smoothstep(1.0, 0.96, vUv.x);
      float a = (edge * 0.55 + wall + bands) * sides * (1.0 + uFlash * 2.5);
      gl_FragColor = vec4(uColor * (1.0 + uFlash), a);
    }`,
};

export type Стенд = { собрать: () => void; материал: (ключ: string) => void; уничтожить: () => void };
export type СобытияСтенда = {
  onИтог?: (значения: number[] | null) => void;        // все кости легли — что выпало (null — снова собраны)
  onХод?: (брошено: number, всего: number) => void;     // сколько костей уже брошено
  onБросок?: (резко: boolean, скорость: number) => void;
  onУдар?: (сила: number) => void;                       // для вибрации
  onКадры?: (fps: number) => void;
};

type Кость = { тело: CANNON.Body; меш: THREE.Mesh; пятно: THREE.Mesh; где: "стойка" | "рука" | "стол"; место: THREE.Vector3; мат: string };

export function создатьСтенд(холст: HTMLCanvasElement, с: СобытияСтенда = {}): Стенд {
  const R = П.радиус, АП = R * Math.cos(Math.PI / 6); // апофема — от центра до стороны
  const рендер = new THREE.WebGLRenderer({ canvas: холст, antialias: true });
  рендер.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  рендер.shadowMap.enabled = true; рендер.shadowMap.type = THREE.PCFSoftShadowMap;
  рендер.toneMapping = THREE.ACESFilmicToneMapping; рендер.toneMappingExposure = 1;
  const сцена = new THREE.Scene();
  const ТЬМА = "#0a0705";
  сцена.background = new THREE.Color(ТЬМА);
  сцена.fog = new THREE.Fog(ТЬМА, 20, 34); // стол без краёв — уходит в темноту (дальность — в подогнать)
  // окружение комнаты — только для бликов на золоте и стекле
  const pmrem = new THREE.PMREMGenerator(рендер);
  const окружение = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  сцена.environment = окружение; сцена.environmentIntensity = 0.3;
  const камера = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  const подогнать = () => {
    const w = холст.clientWidth || innerWidth, h = холст.clientHeight || innerHeight;
    рендер.setSize(w, h, false); камера.aspect = w / h;
    const дальность = 21 / Math.min(1, камера.aspect / 0.62);
    камера.position.set(0, дальность * 0.86, дальность * 0.58); камера.lookAt(0, 0, 0.9);
    // туман начинается за площадкой — сама площадка чистая, бесконечный стол уходит в темноту
    const туман = сцена.fog as THREE.Fog; туман.near = дальность * 1.08; туман.far = дальность * 1.7;
    камера.updateProjectionMatrix();
  };
  подогнать(); addEventListener("resize", подогнать);

  // свет как над покерным столом: лампа сверху, яркий круг в центре, к краям — темнота
  сцена.add(new THREE.HemisphereLight("#fff3dc", "#1a120a", 0.06));
  const лампа = new THREE.SpotLight("#ffe9c4", 5, 0, 0.36, 1, 0);
  лампа.position.set(0, 17, 1.2); лампа.target.position.set(0, 0, 0.4);
  лампа.castShadow = true; лампа.shadow.mapSize.set(1024, 1024); лампа.shadow.radius = 5; лампа.shadow.bias = -0.0004; лампа.shadow.normalBias = 0.02;
  лампа.shadow.camera.near = 6; лампа.shadow.camera.far = 30;
  сцена.add(лампа, лампа.target);

  const сукно = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: "#1d6038", roughness: 0.96, bumpMap: текстураСукна(), bumpScale: 0.6, envMapIntensity: 0.05 }));
  сукно.rotation.x = -Math.PI / 2; сукно.receiveShadow = true; сцена.add(сукно);

  // ---------- Физика ----------
  const мир = new CANNON.World({ gravity: new CANNON.Vec3(0, -П.гравитация, 0) });
  мир.allowSleep = true;
  const матСтола = new CANNON.Material("стол"), матКости = new CANNON.Material("кость"), матБарьера = new CANNON.Material("барьер");
  мир.addContactMaterial(new CANNON.ContactMaterial(матСтола, матКости, { friction: П.трение, restitution: П.упругость }));
  мир.addContactMaterial(new CANNON.ContactMaterial(матБарьера, матКости, { friction: 0.05, restitution: 0.55 }));
  мир.addContactMaterial(new CANNON.ContactMaterial(матКости, матКости, { friction: 0.25, restitution: 0.45 }));
  const пол = new CANNON.Body({ mass: 0, material: матСтола, shape: new CANNON.Plane() });
  пол.quaternion.setFromEuler(-Math.PI / 2, 0, 0); мир.addBody(пол);

  // ---------- Барьер-шестиугольник ----------
  // вершины сверху и снизу (вытянут по высоте экрана); стороны: внешняя нормаль под углом 30°+60°·i
  const стены: { тело: CANNON.Body; норм: THREE.Vector3; флеш: { value: number } }[] = [];
  const ТОЛЩ = 2, ВЫС = 1.3;
  for (let i = 0; i < 6; i++) {
    const у = (i * Math.PI) / 3; // нормали сторон через 60° от оси X — вершины сверху и снизу
    const норм = new THREE.Vector3(Math.cos(у), 0, Math.sin(у));
    const тело = new CANNON.Body({ mass: 0, material: матБарьера, shape: new CANNON.Box(new CANNON.Vec3(R / 2 + 1, 12, ТОЛЩ / 2)) });
    тело.position.set(норм.x * (АП + ТОЛЩ / 2), 12, норм.z * (АП + ТОЛЩ / 2));
    тело.quaternion.setFromEuler(0, -у + Math.PI / 2, 0);
    мир.addBody(тело);
    const флеш = { value: 0 };
    const м = new THREE.Mesh(new THREE.PlaneGeometry(R, ВЫС), new THREE.ShaderMaterial({
      ...ШЕЙДЕР_БАРЬЕРА, uniforms: { uColor: { value: new THREE.Color("#ffc965") }, uTime: { value: 0 }, uFlash: флеш },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
    м.position.set(норм.x * АП, ВЫС / 2, норм.z * АП); м.rotation.y = -у + Math.PI / 2;
    сцена.add(м);
    стены.push({ тело, норм, флеш });
  }
  const внутри = (p: { x: number; z: number }, запас = 0.6) => стены.every((ст) => ст.норм.x * p.x + ст.норм.z * p.z <= АП - запас);

  // импульсы: кольца в месте удара
  const текКольца = текстураКольца();
  const кольца = Array.from({ length: 8 }, () => {
    const м = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: текКольца, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0 }));
    м.visible = false; сцена.add(м); return { м, т0: -1e9, сила: 1 };
  });
  let следКольцо = 0;
  function импульс(ст: (typeof стены)[number], где: CANNON.Vec3, сила: number) {
    const к = кольца[следКольцо++ % кольца.length];
    const d = АП - (ст.норм.x * где.x + ст.норм.z * где.z);
    к.м.position.set(где.x + ст.норм.x * d, Math.max(0.35, где.y), где.z + ст.норм.z * d);
    к.м.lookAt(к.м.position.x - ст.норм.x, к.м.position.y, к.м.position.z - ст.норм.z);
    к.т0 = performance.now(); к.сила = Math.min(1.6, 0.6 + сила / 12); к.м.visible = true;
    ст.флеш.value = Math.min(1, ст.флеш.value + 0.3 + сила / 30);
  }

  // ---------- Кости ----------
  const геом = new RoundedBoxGeometry(П.размер, П.размер, П.размер, 4, 0.12);
  const текПятна = текстураПятна();
  const НА_СТОЙКЕ = new CANNON.Quaternion(); НА_СТОЙКЕ.setFromEuler(0, 0, -Math.PI / 2); // на стойке — пятёркой вверх
  // стойка — ряд за нижней вершиной площадки, оттуда кости берутся по очереди
  const стойка = (i: number) => new THREE.Vector3((i - (П.костей - 1) / 2) * 1.35, П.размер / 2, R + 0.9);
  const кости: Кость[] = Array.from({ length: П.костей }, (_, i) => {
    const тело = new CANNON.Body({ mass: 1, material: матКости, shape: new CANNON.Box(new CANNON.Vec3(П.размер / 2, П.размер / 2, П.размер / 2)),
      linearDamping: П.гашениеЛин, angularDamping: П.гашениеУгл, sleepSpeedLimit: 0.15, sleepTimeLimit: 0.4, type: CANNON.Body.KINEMATIC });
    const место = стойка(i); тело.position.set(место.x, место.y, место.z); тело.quaternion.copy(НА_СТОЙКЕ); мир.addBody(тело);
    const меш = new THREE.Mesh(геом, материалыКубика("wood")); меш.castShadow = true; сцена.add(меш);
    const пятно = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: текПятна, transparent: true, depthWrite: false }));
    пятно.rotation.x = -Math.PI / 2; пятно.position.y = 0.006; сцена.add(пятно);
    const к: Кость = { тело, меш, пятно, где: "стойка", место, мат: "wood" };
    тело.addEventListener("collide", (e: any) => {
      if (к.где !== "стол") return;
      const сила = Math.abs(e.contact.getImpactVelocityAlongNormal());
      const ст = стены.find((x) => x.тело === e.body);
      if (ст && сила > 1.5) импульс(ст, тело.position, сила);
      if (сила > 3) с.onУдар?.(сила);
    });
    return к;
  });

  // ---------- Рука и бросок ----------
  let текущая = 0, указатель: number | null = null, итогПоказан = false, тихоС = 0;
  const след: { p: THREE.Vector3; t: number }[] = [];
  const ДОМ = new THREE.Vector3(0, П.высотаРуки, R - 1.6); // где кость ждёт в руке
  const луч = new THREE.Raycaster(), плоскость = new THREE.Plane(new THREE.Vector3(0, 1, 0), -П.высотаРуки);
  function точка(x: number, y: number) {
    const r = холст.getBoundingClientRect();
    луч.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), камера);
    const p = new THREE.Vector3();
    if (!луч.ray.intersectPlane(плоскость, p)) return ДОМ.clone();
    // за площадку уносить можно, но не бесконечно далеко
    p.x = THREE.MathUtils.clamp(p.x, -R - 3, R + 3); p.z = THREE.MathUtils.clamp(p.z, -R - 3, R + 5);
    return p;
  }
  const вРуке = () => кости.find((к) => к.где === "рука");
  function взятьСледующую(): Кость | null {
    const к = кости[текущая];
    if (!к) return null;
    к.где = "рука"; к.место.copy(ДОМ); к.тело.type = CANNON.Body.KINEMATIC; к.тело.wakeUp();
    return к;
  }
  function собрать() {
    кости.forEach((к, i) => { к.где = "стойка"; к.место.copy(стойка(i)); к.тело.type = CANNON.Body.KINEMATIC; к.тело.velocity.setZero(); к.тело.angularVelocity.setZero(); к.тело.wakeUp(); });
    текущая = 0; итогПоказан = false; с.onИтог?.(null); с.onХод?.(0, П.костей);
  }

  const вниз = (e: PointerEvent) => {
    if (указатель !== null) return;
    if (итогПоказан) { собрать(); return; } // все легли — тап собирает кости
    const к = вРуке() ?? взятьСледующую();
    if (!к) return;
    указатель = e.pointerId; try { холст.setPointerCapture(e.pointerId); } catch { /* нет */ }
    к.место.copy(точка(e.clientX, e.clientY)); след.length = 0; след.push({ p: к.место.clone(), t: performance.now() });
  };
  const двиг = (e: PointerEvent) => {
    const к = вРуке(); if (e.pointerId !== указатель || !к) return;
    к.место.copy(точка(e.clientX, e.clientY));
    след.push({ p: к.место.clone(), t: performance.now() }); if (след.length > 12) след.shift();
  };
  const вверх = (e: PointerEvent) => {
    if (e.pointerId !== указатель) return;
    указатель = null;
    const к = вРуке(); if (!к) return;
    const тек = performance.now(), свежие = след.filter((s) => тек - s.t < 110);
    // бросок только над площадкой; иначе — кость возвращается в руку
    if (свежие.length < 2 || !внутри(к.место)) { к.место.copy(ДОМ); return; }
    const а = свежие[0], б = свежие[свежие.length - 1], dt = Math.max(0.016, (б.t - а.t) / 1000);
    const v = б.p.clone().sub(а.p).divideScalar(dt).multiplyScalar(П.силаБроска);
    v.y = 0;
    if (v.length() < 3) return; // не бросили (просто отпустили) — кость висит, можно взять снова
    if (v.length() > П.максСкорость) v.setLength(П.максСкорость);
    const резко = v.length() > П.порогРезко;
    const k = THREE.MathUtils.clamp((v.length() - 6) / (П.порогРезко - 6), 0, 1);
    к.тело.position.set(к.место.x, к.место.y, к.место.z); // из точки пальца (кость могла чуть отстать)
    к.тело.type = CANNON.Body.DYNAMIC; к.тело.wakeUp(); к.где = "стол";
    к.тело.velocity.set(v.x, THREE.MathUtils.lerp(П.подъёмМедленно, П.подъёмРезко, k), v.z);
    // кувырок по направлению броска + немного случайного
    const ось = new THREE.Vector3(0, 1, 0).cross(v).normalize().multiplyScalar(v.length() * П.вращение);
    к.тело.angularVelocity.set(ось.x + (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 10, ось.z + (Math.random() - 0.5) * 8);
    текущая++; тихоС = тек;
    с.onБросок?.(резко, v.length()); с.onХод?.(текущая, П.костей);
  };
  const отмена = (e: PointerEvent) => { if (e.pointerId === указатель) { указатель = null; вРуке()?.место.copy(ДОМ); } };
  холст.addEventListener("pointerdown", вниз); холст.addEventListener("pointermove", двиг);
  холст.addEventListener("pointerup", вверх); холст.addEventListener("pointercancel", отмена);

  function выпало(меш: THREE.Mesh): number {
    let лучшая = 0, макс = -2;
    НОРМАЛИ.forEach((н, i) => { const y = н.clone().applyQuaternion(меш.quaternion).y; if (y > макс) { макс = y; лучшая = i; } });
    return ЗНАЧЕНИЯ[лучшая];
  }

  // ---------- Цикл ----------
  let прошлый = performance.now(), кадры = 0, замер = прошлый, тряска = 0, жив = true;
  function кадр(тек: number) {
    if (!жив) return;
    const dt = Math.min(0.05, (тек - прошлый) / 1000); прошлый = тек;
    тряска += dt;
    for (const к of кости) {
      if (к.где === "стол") continue;
      // в руке тянется за пальцем и покачивается; на стойке — стоит ровно
      const рука = к.где === "рука", жёсткость = рука ? (указатель !== null ? 18 : 8) : 7;
      const т = к.тело;
      т.velocity.set((к.место.x - т.position.x) * жёсткость, (к.место.y + (рука ? Math.sin(тряска * 9) * 0.04 : 0) - т.position.y) * жёсткость, (к.место.z - т.position.z) * жёсткость);
      if (рука) т.angularVelocity.set(Math.sin(тряска * 3) * 1.5, 1.2, Math.cos(тряска * 2.5) * 1.5);
      else { т.angularVelocity.setZero(); т.quaternion.slerp(НА_СТОЙКЕ, Math.min(1, dt * 6), т.quaternion); }
    }
    мир.step(1 / 120, dt, 8);
    for (const к of кости) {
      const т = к.тело;
      // страховка: кость на столе не может оказаться за барьером
      if (к.где === "стол" && (!внутри(т.position, 0.2) || т.position.y < -1)) {
        const l = Math.hypot(т.position.x, т.position.z) || 1, k2 = Math.min(1, (АП - 0.8) / l);
        т.position.set(т.position.x * k2, Math.max(1, т.position.y), т.position.z * k2); т.velocity.set(-т.velocity.x * 0.4, т.velocity.y, -т.velocity.z * 0.4);
      }
      к.меш.position.copy(т.position as unknown as THREE.Vector3); к.меш.quaternion.copy(т.quaternion as unknown as THREE.Quaternion);
      // контактная тень: темнее и меньше у самого стола
      const h = Math.max(0, т.position.y - П.размер / 2);
      к.пятно.position.x = т.position.x; к.пятно.position.z = т.position.z;
      к.пятно.scale.setScalar(1.55 + h * 0.35); (к.пятно.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 - h * 0.28);
      if (МАТЕРИАЛЫ[к.мат].блеск) {
        const t = тек / 1000;
        for (const м of к.меш.material as THREE.MeshPhysicalMaterial[]) м.iridescenceThicknessRange = [220 + Math.sin(t * 0.9) * 120, 650 + Math.sin(t * 0.6 + 1) * 200];
      }
    }
    // барьер: бегущие полосы и затухание вспышек
    for (const ст of стены) ст.флеш.value = Math.max(0, ст.флеш.value - dt * 2.2);
    сцена.traverse((o) => { const u = (o as THREE.Mesh).material as THREE.ShaderMaterial; if (u?.uniforms?.uTime) u.uniforms.uTime.value = тек / 1000; });
    for (const к of кольца) {
      if (!к.м.visible) continue;
      const t = (тек - к.т0) / 650;
      if (t >= 1) { к.м.visible = false; continue; }
      к.м.scale.setScalar((0.4 + t * 2.2) * к.сила); (к.м.material as THREE.MeshBasicMaterial).opacity = (1 - t) * (1 - t);
    }
    // все брошены и все легли — итог
    if (!итогПоказан && текущая >= П.костей) {
      const тихо = кости.every((к) => к.тело.sleepState === CANNON.Body.SLEEPING || (к.тело.velocity.length() < 0.08 && к.тело.angularVelocity.length() < 0.08));
      if (!тихо) тихоС = тек;
      else if (тек - тихоС > 500) { итогПоказан = true; с.onИтог?.(кости.map((к) => выпало(к.меш))); }
    }
    рендер.render(сцена, камера);
    кадры++; if (тек - замер > 1000) { с.onКадры?.(кадры); кадры = 0; замер = тек; }
    requestAnimationFrame(кадр);
  }
  requestAnimationFrame(кадр);
  с.onХод?.(0, П.костей);

  return {
    собрать,
    /** Материал всех костей; "mix" — четыре разных. */
    материал: (ключ) => {
      const МИКС = ["wood", "gold", "emerald", "obsidian"];
      кости.forEach((к, i) => {
        к.мат = ключ === "mix" ? МИКС[i % МИКС.length] : ключ;
        (к.меш.material as THREE.MeshPhysicalMaterial[]).forEach((x) => { x.map?.dispose(); x.dispose(); });
        к.меш.material = материалыКубика(к.мат);
      });
    },
    уничтожить: () => {
      жив = false; removeEventListener("resize", подогнать);
      холст.removeEventListener("pointerdown", вниз); холст.removeEventListener("pointermove", двиг);
      холст.removeEventListener("pointerup", вверх); холст.removeEventListener("pointercancel", отмена);
      окружение.dispose(); pmrem.dispose(); рендер.dispose();
    },
  };
}
