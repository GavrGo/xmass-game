// «Лут казны» (в коде — starfall) — розыгрыш «Рождественской казны» (событие treasury). Логика — game/starfall.ts,
// казна и попытки — lib/treasury.ts (сервер списывает попытку на старте и сам начисляет фишки).
// Числа — ЗВЕЗДОПАД в config.ts, тексты — Т.ивенты.казна. Падают символы слота: фишка, коробка фишек, бомба.
import { сокращённо } from "../lib/format";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Т } from "../texts";
import { ЗВЕЗДОПАД, путьКартинкиСимвола } from "../config";
import { useNoSwipes } from "../lib/useNoSwipes";
import { useИвенты } from "../lib/events";
import { сила } from "../lib/economy";
import { useКазна, начатьПопытку, закончитьПопытку, type ОтветКазны } from "../lib/treasury";
import { новаяИгра, шаг, параметры, ЛИНИЯ_ЛОВЦА, РАДИУС, type Состояние, type ВидПредмета } from "../game/starfall";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { журнал } from "../lib/activity";
import { трясти } from "../lib/juice";
import { getSafeTop } from "../lib/telegram";
import ExitButton from "../components/ExitButton";
import { Иконка } from "../components/Icon";

const ТК = Т.ивенты.казна;
const ТЗ = ТК.звездопад;
const ч = (n: number) => Math.round(n).toLocaleString("ru-RU");
const проц = (n: number) => (Math.round(n * 100) / 100).toLocaleString("ru-RU");

type Фаза = "старт" | "игра" | "итог";
type Всплеск = { x: number; y: number; текст: string; цвет: string; t: number };
type Искра = { x: number; y: number; vx: number; vy: number; t: number; жизнь: number; цвет: string; r: number };
type Внутри = { вид: ВидПредмета; dx: number; t: number };
type Картинка = { img: CanvasImageSource; url: string; ok: boolean };
type Картинки = Record<ВидПредмета, Картинка>;

const ВИДЫ: ВидПредмета[] = ["chip", "bag", "coal"];
const путьПредмета = (вид: ВидПредмета) => "/" + путьКартинкиСимвола(ЗВЕЗДОПАД.символы[вид]);
const ПУТЬ_СЕРДЦА = "/" + путьКартинкиСимвола("heart");
/** Размер картинки предмета относительно радиуса (коробка и бомба крупнее фишки). */
const МАСШТАБ: Record<ВидПредмета, number> = { chip: 2.1, bag: 2.5, coal: 2.4 };
// Куча фишек в корзине (только вид): мест в куче и при скольких % казны корзина полная
const МЕСТ_В_КУЧЕ = 25;
const ПОЛНАЯ_КОРЗИНА_ПРОЦ = 35;

/**
 * Бомба из слота синяя и сливается с небом — перекрашиваем в тёмный графит с высоким контрастом.
 * Тёплые пиксели (искра фитиля) не трогаем.
 */
function затемнитьБомбу(img: HTMLImageElement): HTMLCanvasElement {
  const к = document.createElement("canvas");
  к.width = img.naturalWidth; к.height = img.naturalHeight;
  const c = к.getContext("2d")!;
  c.drawImage(img, 0, 0);
  const д = c.getImageData(0, 0, к.width, к.height);
  const п = д.data;
  for (let i = 0; i < п.length; i += 4) {
    if (!п[i + 3]) continue;
    const r = п[i], g = п[i + 1], b = п[i + 2];
    if (r > b + 40 && r > 120) continue; // искра фитиля
    const ярк = 0.3 * r + 0.59 * g + 0.11 * b;
    const v = Math.max(0, Math.min(255, ((ярк - 130) * 1.8 + 130) * 0.42));
    п[i] = v * 0.95; п[i + 1] = v * 0.95; п[i + 2] = v * 1.08;
  }
  c.putImageData(д, 0, 0);
  return к;
}

// Картинки грузим и декодируем заранее, один раз: раньше предметы падали чёрными, пока картинка не загрузилась
let обещаниеКартинок: Promise<Картинки> | null = null;
function загрузитьКартинки(): Promise<Картинки> {
  if (!обещаниеКартинок) {
    обещаниеКартинок = Promise.all(ВИДЫ.map(async (вид) => {
      if (вид === "coal") {
        const готовая = new Image();
        готовая.src = "/" + ЗВЕЗДОПАД.картинкаБомбы;
        try { await готовая.decode(); } catch { /* нет файла — перекрасим бомбу слота */ }
        if (готовая.naturalWidth > 0) return [вид, { img: готовая, url: готовая.src, ok: true }] as const;
      }
      const img = new Image();
      img.src = путьПредмета(вид);
      try { await img.decode(); } catch { /* нет файла — нарисуем заглушку */ }
      const ok = img.naturalWidth > 0;
      if (вид === "coal" && ok) {
        try { const к = затемнитьБомбу(img); return [вид, { img: к, url: к.toDataURL(), ok }] as const; } catch { /* без перекраски */ }
      }
      return [вид, { img, url: img.src, ok }] as const;
    })).then((пары) => Object.fromEntries(пары) as Картинки);
  }
  return обещаниеКартинок;
}

// ---------- Небо с облаками ----------
// Облака: несколько форм (кучевое, высокое, вытянутое, клочок, двугорбое), каждая — «шапки» поверх скруглённого
// основания. Низ темнее (градиент), свет сверху, мягкие блики на верхних шапках. Формы можно отражать по горизонтали.
type ФормаОблака = { шапки: [number, number, number][]; основа: [number, number, number] }; // основа: левый край, правый край, высота
const ФОРМЫ: Record<string, ФормаОблака> = {
  кучевое: { шапки: [[-70, -10, 26], [-42, -28, 34], [-6, -42, 44], [34, -30, 36], [64, -14, 26], [-88, -4, 16], [86, -5, 16]], основа: [-96, 96, 24] },
  высокое: { шапки: [[-40, -14, 26], [-12, -40, 36], [22, -54, 40], [52, -24, 28], [-62, -5, 16], [70, -6, 16]], основа: [-74, 80, 22] },
  вытянутое: { шапки: [[-92, -10, 20], [-52, -22, 30], [-8, -28, 34], [38, -22, 30], [80, -10, 20]], основа: [-110, 108, 22] },
  клочок: { шапки: [[-22, -10, 18], [2, -22, 24], [26, -10, 16]], основа: [-38, 40, 14] },
  двугорбое: { шапки: [[-60, -16, 30], [-24, -30, 30], [12, -18, 22], [46, -36, 32], [78, -14, 22], [-82, -5, 16]], основа: [-94, 98, 22] },
};
// [форма, x, y (низ облака), масштаб, отразить] — в полосе 800 по ширине; облака не выходят за края полосы (бесшовный повтор)
type МестоОблака = [keyof typeof ФОРМЫ, number, number, number, boolean?];

function Облако({ форма, x, y, s, отразить, id }: { форма: ФормаОблака; x: number; y: number; s: number; отразить?: boolean; id: string }) {
  const [лев, прав, h] = форма.основа;
  const тело = () => (
    <>
      <rect x={лев} y={-h} width={прав - лев} height={h} rx={h / 2} />
      {форма.шапки.map(([cx, cy, r], i) => <circle key={i} cx={cx} cy={cy} r={r} />)}
    </>
  );
  // блики — на самых высоких шапках, чуть левее и выше центра
  const блики = [...форма.шапки].sort((a, b) => a[1] - a[2] - (b[1] - b[2])).slice(0, 3);
  return (
    <g transform={`translate(${x} ${y}) scale(${отразить ? -s : s} ${s})`}>
      <g fill={`url(#${id}-тело)`}>{тело()}</g>
      <g fill="#fff" opacity={0.75} filter={`url(#${id}-мягко)`}>
        {блики.map(([cx, cy, r], i) => <circle key={i} cx={cx - r * 0.2} cy={cy - r * 0.3} r={r * 0.55} />)}
      </g>
    </g>
  );
}

function СлойОблаков({ id, облака, высота, className }: { id: string; облака: МестоОблака[]; высота: number; className: string }) {
  const svg = (k: number) => (
    <svg key={k} viewBox={`0 0 800 ${высота}`} aria-hidden>
      <defs>
        <linearGradient id={`${id}-тело`} gradientUnits="userSpaceOnUse" x1="0" y1="-90" x2="0" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#eef3ff" />
          <stop offset="1" stopColor="#c3d0f0" />
        </linearGradient>
        <filter id={`${id}-мягко`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" /></filter>
      </defs>
      {облака.map(([ф, x, y, s, отр], i) => <Облако key={i} форма={ФОРМЫ[ф]} x={x} y={y} s={s} отразить={отр} id={id} />)}
    </svg>
  );
  // две одинаковые полосы подряд: слой едет на половину ширины и незаметно повторяется
  return <div className={`loot-layer ${className}`}>{svg(0)}{svg(1)}</div>;
}

/** Небо: градиент, звёзды и четыре слоя облаков — от мелких дальних до крупных ближних, с разной скоростью. */
function Небо() {
  return (
    <div className="loot-sky pointer-events-none absolute inset-0">
      <div className="loot-stars" />
      <СлойОблаков id="cx" className="loot-layer-horizon" высота={500} облака={[
        ["клочок", 90, 140, 0.6], ["вытянутое", 330, 260, 0.5], ["кучевое", 600, 180, 0.55, true], ["клочок", 720, 420, 0.5],
      ]} />
      <СлойОблаков id="cf" className="loot-layer-far" высота={650} облака={[
        ["высокое", 130, 260, 0.95], ["клочок", 560, 170, 0.9], ["вытянутое", 360, 560, 0.8, true], ["двугорбое", 650, 420, 0.95], ["клочок", 120, 620, 0.7],
      ]} />
      <СлойОблаков id="cm" className="loot-layer-mid" высота={600} облака={[
        ["двугорбое", 170, 250, 1.35, true], ["клочок", 440, 120, 1], ["вытянутое", 560, 500, 1.1], ["высокое", 680, 300, 1, true],
      ]} />
      <СлойОблаков id="cn" className="loot-layer-near" высота={300} облака={[
        ["кучевое", 170, 290, 1.6], ["высокое", 520, 298, 1.9, true], ["клочок", 730, 250, 1.2],
      ]} />
      <div className="loot-vignette" />
    </div>
  );
}

/** Строка правил с иконкой символа слота. */
function Правило({ картинки, виды, текст }: { картинки: Картинки | null; виды: ВидПредмета[]; текст: string }) {
  return (
    <li className="flex items-center gap-2">
      <span className="flex shrink-0 gap-0.5">
        {виды.map((в) => <img key={в} src={картинки?.[в].url ?? путьПредмета(в)} alt="" className="h-7 w-7 object-contain" draggable={false} />)}
      </span>
      <span>{текст}</span>
    </li>
  );
}

/** Сейф казны над окном: плавно парит, за ним падают фишки. Нет картинки сейфа — коробка фишек. */
function СейфКазны() {
  const [сейф, setСейф] = useState(true);
  const фишки = useRef(Array.from({ length: 14 }, (_, i) => ({
    x: 8 + ((i * 37) % 84), d: 1.6 + ((i * 13) % 10) / 10, з: -((i * 0.29) % 2.4), s: 16 + ((i * 7) % 12), r: (i * 53) % 360,
  }))).current;
  return (
    <div className="loot-safe-stage">
      <div className="loot-safe-rain">
      {фишки.map((ф, i) => (
        <img key={i} src={путьПредмета("chip")} alt="" draggable={false} className="loot-safe-chip"
          style={{ left: `${ф.x}%`, width: ф.s, height: ф.s, animationDuration: `${ф.d}s`, animationDelay: `${ф.з}s`, ["--r" as string]: `${ф.r}deg` }} />
      ))}
      </div>
      {сейф
        ? <img src={"/" + ЗВЕЗДОПАД.картинкаСейфа} alt="" draggable={false} className="loot-safe" onError={() => setСейф(false)} />
        : <img src={путьПредмета("bag")} alt="" draggable={false} className="loot-safe loot-safe-small" />}
    </div>
  );
}

export default function Starfall() {
  useNoSwipes();
  const navigate = useNavigate();
  const { текущий } = useИвенты();
  const казна = useКазна();
  const [фаза, setФаза] = useState<Фаза>("старт");
  const [ошибка, setОшибка] = useState("");
  const [занят, setЗанят] = useState(false);
  const [итог, setИтог] = useState<ОтветКазны | null>(null);
  const [hud, setHud] = useState({ процент: 0, жизни: ЗВЕЗДОПАД.жизней });
  const [картинки, setКартинки] = useState<Картинки | null>(null);

  const холст = useRef<HTMLCanvasElement>(null);
  const поле = useRef<HTMLDivElement>(null);
  const игра = useRef<Состояние | null>(null);
  const попытка = useRef(0);
  const ловец = useRef(0.5);
  const всплески = useRef<Всплеск[]>([]);
  const закрыта = useRef(false);

  useEffect(() => { let жив = true; загрузитьКартинки().then((к) => { if (жив) setКартинки(к); }); return () => { жив = false; }; }, []);

  const идёт = текущий?.id === "treasury";
  const банк = казна.банк ?? 0;
  const использовано = казна.попытки.length;
  const осталось = Math.max(0, ЗВЕЗДОПАД.попыток - использовано);
  // последняя попытка может ещё не дойти до списка (казна перечитывается) — досчитываем её из ответа сервера
  const свежая = итог?.ok && !итог.test && итог.attempt && !казна.попытки.some((п) => п.attempt === итог.attempt && п.finished) ? итог : null;
  const забрано = казна.попытки.reduce((а, п) => а + п.chips, 0) + (свежая?.chips ?? 0);
  const собраноПроц = казна.попытки.reduce((а, п) => а + п.percent, 0) + (свежая?.percent ?? 0);
  // все попытки сыграны — итоговое окно
  const все = фаза !== "игра" && ((казна.загружено && осталось === 0) || (фаза === "итог" && !!итог?.ok && !итог.test && итог.left === 0));
  // в игре счётчик продолжается с того, что собрано в прошлых попытках (скорость — заново)
  const базаПроц = useRef(0);

  // ---------- Старт и конец попытки ----------
  const начать = async () => {
    if (!картинки) return;
    setОшибка("");
    setЗанят(true);
    const о = await начатьПопытку();
    setЗанят(false);
    if (!о.ok) {
      setОшибка(о.reason === "no_attempts" ? ТЗ.нетПопыток : о.reason === "draw_closed" ? ТЗ.закрыто : ТЗ.ошибка(о.reason ?? ""));
      return;
    }
    попытка.current = о.attempt ?? 0;
    базаПроц.current = собраноПроц;
    игра.current = новаяИгра();
    закрыта.current = false;
    всплески.current = [];
    ловец.current = 0.5;
    setHud({ процент: 0, жизни: ЗВЕЗДОПАД.жизней });
    setИтог(null);
    setФаза("игра");
    хаптик("medium");
  };

  const закончить = async () => {
    const с = игра.current;
    if (!с || закрыта.current) return;
    закрыта.current = true;
    с.конец = true;
    setФаза("итог");
    хаптикУведомление("success");
    const о = await закончитьПопытку(попытка.current, с.процент);
    setИтог(о);
    if (о.ok && !о.test) журнал({ вид: "игра", игра: "starfall", очки: Math.round((о.percent ?? 0) * 100), фишки: о.chips ?? 0 });
    казна.обновить();
  };
  // Ушёл со страницы посреди попытки — засчитать то, что успел поймать
  useEffect(() => () => { if (игра.current && !закрыта.current && фазаRef.current === "игра") закончить(); }, []);
  const фазаRef = useRef(фаза);
  фазаRef.current = фаза;

  // ---------- Игровой цикл ----------
  useEffect(() => {
    if (фаза !== "игра" || !картинки) return;
    const к = холст.current!;
    const ctx = к.getContext("2d")!;
    const п = параметры(сила());
    let кадр = 0, прошлое = performance.now(), hudМетка = 0;

    // Корзина: пружина (просадка от удара), наклон от движения, засветка
    const корз = { смещ: 0, скор: 0, наклон: 0, вспышка: 0, цвет: "255,214,90", прошлыйX: ловец.current };
    let искры: Искра[] = [];
    let внутри: Внутри[] = [];
    // Места в куче фишек: ряды снизу вверх, в ряду — от центра к краям; немного случайного разброса
    const места = (() => {
      const м: { dx: number; ряд: number; дрожь: number; угол: number }[] = [];
      for (let ряд = 0; ряд < 5; ряд++) {
        const n = 7 - ряд, ширРяда = 0.84 - ряд * 0.14;
        const рядМест = Array.from({ length: n }, (_, k) => ({ dx: ((k + 0.5) / n - 0.5) * ширРяда, ряд, дрожь: (Math.random() - 0.5) * 0.03, угол: (Math.random() - 0.5) * 0.5 }));
        рядМест.sort((a, b) => Math.abs(a.dx) - Math.abs(b.dx));
        м.push(...рядМест);
      }
      return м;
    })();

    const размер = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      к.width = к.clientWidth * dpr; к.height = к.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    размер();
    window.addEventListener("resize", размер);

    const предмет = (вид: ВидПредмета, x: number, y: number, р: number, угол: number) => {
      const к = картинки[вид];
      const s = р * МАСШТАБ[вид];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(угол);
      if (вид === "coal") {
        // красный ореол — опасность видно сразу
        const г = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, s * 0.72);
        г.addColorStop(0, "rgba(255,70,40,.55)"); г.addColorStop(1, "rgba(255,70,40,0)");
        ctx.fillStyle = г; ctx.beginPath(); ctx.arc(0, 0, s * 0.72, 0, 7); ctx.fill();
      }
      if (к.ok) ctx.drawImage(к.img, -s / 2, -s / 2, s, s);
      else { ctx.fillStyle = вид === "coal" ? "#222" : "#FFD000"; ctx.beginPath(); ctx.arc(0, 0, р, 0, 7); ctx.fill(); }
      ctx.restore();
    };

    const рисоватьКорзину = (cx: number, верх: number, шир: number, р: number, с: Состояние) => {
      const rimH = шир * 0.22, низ = шир * 0.5, обод = Math.max(5, шир * 0.075);
      const сж = Math.max(-0.12, Math.min(0.12, корз.смещ * 0.007));
      ctx.save();
      ctx.translate(cx, верх + корз.смещ);
      ctx.rotate(корз.наклон);
      ctx.scale(1 + сж, 1 - сж);

      // засветка вокруг корзины
      if (корз.вспышка > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const г = ctx.createRadialGradient(0, 0, 0, 0, 0, шир * 0.95);
        г.addColorStop(0, `rgba(${корз.цвет},${0.55 * корз.вспышка})`);
        г.addColorStop(1, `rgba(${корз.цвет},0)`);
        ctx.fillStyle = г;
        ctx.fillRect(-шир, -шир, шир * 2, шир * 2);
        ctx.restore();
      }

      // задняя половина обода и тёмное нутро
      ctx.lineWidth = обод;
      ctx.strokeStyle = "#C48A00";
      ctx.beginPath(); ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, Math.PI, Math.PI * 2); ctx.stroke();
      const нутро = ctx.createLinearGradient(0, -rimH / 2, 0, rimH / 2);
      нутро.addColorStop(0, "#2a1a02"); нутро.addColorStop(1, "#5c3d06");
      ctx.fillStyle = нутро;
      ctx.beginPath(); ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, 0, Math.PI * 2); ctx.fill();
      if (корз.вспышка > 0.01) { ctx.fillStyle = `rgba(${корз.цвет},${0.6 * корз.вспышка})`; ctx.fill(); }

      // куча собранных фишек — растёт с процентом
      const всего = базаПроц.current + с.процент;
      const заполнено = всего > 0 ? Math.max(1, Math.round(МЕСТ_В_КУЧЕ * Math.min(1, всего / ПОЛНАЯ_КОРЗИНА_ПРОЦ))) : 0;
      const фишка = картинки.chip;
      if (фишка.ok) {
        const cs = шир * 0.21;
        // ряды рисуем снизу вверх, чтобы верхние лежали поверх
        const видимые = места.slice(0, заполнено).sort((a, b) => a.ряд - b.ряд || a.dx - b.dx);
        for (const м of видимые) {
          const x = (м.dx + м.дрожь) * шир, y = rimH * 0.12 - м.ряд * шир * 0.075;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(м.угол * 0.3);
          ctx.drawImage(фишка.img, -cs / 2, -cs * 0.3, cs, cs * 0.6);
          ctx.restore();
        }
      }

      // пойманное проваливается внутрь (видно только в горловине)
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, -rimH, шир / 2, rimH * 1.5, 0, 0, Math.PI * 2); ctx.clip();
      for (const в of внутри) {
        const k = (с.t - в.t) / 0.28;
        ctx.globalAlpha = 1 - k;
        предмет(в.вид, в.dx, -р * 0.6 + k * р * 1.6, р * (1 - k * 0.3), 0);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // корпус: гладкая золотая чаша с цилиндрическим светом
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, 0, Math.PI);
      ctx.bezierCurveTo(-шир / 2, низ * 0.55, -шир * 0.36, низ, 0, низ);
      ctx.bezierCurveTo(шир * 0.36, низ, шир / 2, низ * 0.55, шир / 2, 0);
      ctx.closePath();
      const тело = ctx.createLinearGradient(-шир / 2, 0, шир / 2, 0);
      тело.addColorStop(0, "#FFE9A0"); тело.addColorStop(0.28, "#FFD23A"); тело.addColorStop(0.65, "#F0A800"); тело.addColorStop(1, "#A86A00");
      ctx.fillStyle = тело;
      ctx.fill();
      ctx.clip();
      const тень = ctx.createLinearGradient(0, 0, 0, низ);
      тень.addColorStop(0, "rgba(120,60,0,0)"); тень.addColorStop(1, "rgba(120,60,0,.4)");
      ctx.fillStyle = тень;
      ctx.fillRect(-шир / 2, 0, шир, низ);
      // блик-полоса слева
      const блик = ctx.createLinearGradient(-шир * 0.38, 0, -шир * 0.2, 0);
      блик.addColorStop(0, "rgba(255,255,255,0)"); блик.addColorStop(0.5, "rgba(255,255,255,.55)"); блик.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = блик;
      ctx.fillRect(-шир * 0.38, 0, шир * 0.18, низ);
      // поясок под ободом
      ctx.strokeStyle = "rgba(150,85,0,.35)";
      ctx.lineWidth = Math.max(1.5, шир * 0.012);
      ctx.beginPath(); ctx.ellipse(0, rimH * 0.55, шир / 2, rimH / 2, 0, 0, Math.PI); ctx.stroke();
      ctx.restore();

      // передняя половина обода
      const г = ctx.createLinearGradient(0, -обод / 2, 0, rimH / 2 + обод / 2);
      г.addColorStop(0, "#FFF6C8"); г.addColorStop(0.45, "#FFCC33"); г.addColorStop(1, "#B87800");
      ctx.lineWidth = обод;
      ctx.lineCap = "round";
      ctx.strokeStyle = г;
      ctx.beginPath(); ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = корз.вспышка > 0.01 ? `rgba(255,255,255,${0.5 + 0.5 * корз.вспышка})` : "rgba(255,255,255,.5)";
      ctx.lineWidth = Math.max(1.5, обод * 0.25);
      ctx.beginPath(); ctx.ellipse(0, -обод * 0.22, шир / 2, rimH / 2, 0, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      ctx.restore();
    };

    const рисовать = () => {
      const W = к.clientWidth, H = к.clientHeight, с = игра.current!;
      ctx.clearRect(0, 0, W, H);
      const р = Math.max(14, РАДИУС * W);
      for (const пр of с.предметы) {
        // фишки крутятся, коробки и бомбы покачиваются
        const угол = пр.вид === "chip" ? с.t * 2.2 + пр.id : Math.sin(с.t * 3 + пр.id) * 0.25;
        предмет(пр.вид, пр.x * W, пр.y * H, р, угол);
      }
      рисоватьКорзину(ловец.current * W, ЛИНИЯ_ЛОВЦА * H, ЗВЕЗДОПАД.ширинаЛовца * W, р, с);
      // искры от удара
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const и of искры) {
        const k = (с.t - и.t) / и.жизнь;
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.fillStyle = и.цвет;
        ctx.beginPath(); ctx.arc(и.x, и.y, и.r * (1 - k * 0.5), 0, 7); ctx.fill();
      }
      ctx.restore();
      // всплески «+0,18%»
      ctx.textAlign = "center"; ctx.font = "800 16px system-ui";
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,.45)";
      всплески.current = всплески.current.filter((в) => с.t - в.t < 0.8);
      for (const в of всплески.current) {
        const k = (с.t - в.t) / 0.8;
        ctx.globalAlpha = 1 - k; ctx.fillStyle = в.цвет;
        ctx.strokeText(в.текст, в.x * W, в.y * H - k * 40);
        ctx.fillText(в.текст, в.x * W, в.y * H - k * 40);
      }
      ctx.globalAlpha = 1;
    };

    const удар = (вид: ВидПредмета, xДоли: number) => {
      const W = к.clientWidth, H = к.clientHeight, с = игра.current!;
      const бомба = вид === "coal";
      корз.скор += бомба ? 420 : вид === "bag" ? 320 : 170;
      корз.вспышка = бомба || вид === "bag" ? 1 : 0.7;
      корз.цвет = бомба ? "255,70,40" : "255,214,90";
      if (!бомба) внутри.push({ вид, dx: (xДоли - ловец.current) * W, t: с.t });
      const n = бомба ? 16 : вид === "bag" ? 12 : 7;
      for (let i = 0; i < n; i++) {
        const угол = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
        const v = (бомба ? 260 : 170) + Math.random() * 180;
        искры.push({
          x: xДоли * W, y: ЛИНИЯ_ЛОВЦА * H, vx: Math.cos(угол) * v, vy: Math.sin(угол) * v, t: с.t,
          жизнь: 0.35 + Math.random() * 0.3, r: 1.5 + Math.random() * 2.5,
          цвет: бомба ? (i % 2 ? "#ff5a2a" : "#ffb03a") : i % 3 ? "#FFE27A" : "#FFFFFF",
        });
      }
    };

    const цикл = (сейчас: number) => {
      const dt = Math.min(0.05, (сейчас - прошлое) / 1000);
      прошлое = сейчас;
      const с = игра.current!;
      const W = к.clientWidth;
      const события = шаг(с, dt, ловец.current, п);
      for (const е of события) {
        if (е.тип === "поймал" && е.вид !== "coal") {
          всплески.current.push({ x: е.x, y: ЛИНИЯ_ЛОВЦА - 0.04, текст: `+${проц(е.процент)}%`, цвет: е.вид === "bag" ? "#FFD54A" : "#fff", t: с.t });
          удар(е.вид, е.x);
          хаптик(е.вид === "bag" ? "medium" : "light");
        } else if (е.тип === "поймал") {
          всплески.current.push({ x: е.x, y: ЛИНИЯ_ЛОВЦА - 0.04, текст: "−1", цвет: "#ff5a4a", t: с.t });
          удар("coal", е.x);
          хаптикУведомление("error");
          трясти(поле.current, 8, 260);
        } else {
          всплески.current.push({ x: е.x, y: 0.97, текст: "−1", цвет: "#ff5a4a", t: с.t });
          хаптикУведомление("error");
          трясти(поле.current, 6, 220);
        }
      }
      // физика корзины: пружина, наклон за пальцем, затухание засветки
      корз.скор += (-520 * корз.смещ - 18 * корз.скор) * dt;
      корз.смещ += корз.скор * dt;
      const vx = dt > 0 ? ((ловец.current - корз.прошлыйX) * W) / dt : 0;
      корз.прошлыйX = ловец.current;
      const цельНаклона = Math.max(-0.22, Math.min(0.22, vx * 0.00035));
      корз.наклон += (цельНаклона - корз.наклон) * Math.min(1, dt * 10);
      корз.вспышка = Math.max(0, корз.вспышка - dt * 3);
      for (const и of искры) { и.vy += 700 * dt; и.x += и.vx * dt; и.y += и.vy * dt; }
      искры = искры.filter((и) => с.t - и.t < и.жизнь);
      внутри = внутри.filter((в) => с.t - в.t < 0.28);

      рисовать();
      if (сейчас - hudМетка > 120 || события.length) { hudМетка = сейчас; setHud({ процент: с.процент, жизни: с.жизни }); }
      if (с.конец) { закончить(); return; }
      кадр = requestAnimationFrame(цикл);
    };
    кадр = requestAnimationFrame(цикл);
    return () => { cancelAnimationFrame(кадр); window.removeEventListener("resize", размер); };
  }, [фаза, картинки]);

  // Корзина едет за пальцем (касание в любом месте поля)
  const вести = (e: React.PointerEvent) => {
    const r = поле.current!.getBoundingClientRect();
    ловец.current = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };

  const top = getSafeTop();

  // ---------- Экран ----------
  if (фаза === "игра") {
    return (
      <div ref={поле} className="fixed inset-0 z-50 select-none overflow-hidden bg-[#16245a]"
        style={{ touchAction: "none" }} onPointerDown={вести} onPointerMove={вести}>
        <Небо />
        <canvas ref={холст} className="absolute inset-0 h-full w-full" />
        <ExitButton onClick={закончить} safeTop={top} />
        {/* HUD — сверху по центру, полупрозрачный: % казны, фишки, жизни-хэпэшки */}
        <div className="loot-hud pointer-events-none absolute left-1/2 z-40 -translate-x-1/2 text-center" style={{ top: top + 8 }}>
          <div className="text-[24px] font-black leading-none text-yellow-300 tabular-nums">{проц(базаПроц.current + hud.процент)}%</div>
          <div className="mt-1 flex items-center justify-center gap-1 text-xs font-bold text-white/90 tabular-nums">
            {ч((банк * (базаПроц.current + hud.процент)) / 100)} <Иконка имя="фишки" размер={14} />
          </div>
          <div className="mt-1 flex items-center justify-center gap-0.5">
            {Array.from({ length: ЗВЕЗДОПАД.жизней }, (_, i) => (
              <img key={i} src={ПУТЬ_СЕРДЦА} alt="" draggable={false}
                className={`h-5 w-5 object-contain transition-all duration-300 ${i < hud.жизни ? "" : "scale-75 opacity-25 grayscale"}`} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#16245a] p-5">
      <Небо />
      <div className="relative w-full max-w-sm rounded-3xl bg-[#0b1433]/75 p-5 text-center ring-1 ring-yellow-300/25 backdrop-blur-sm">
        <СейфКазны />
        <h1 className="mt-1 text-2xl font-black text-yellow-200">
          {все ? ТЗ.сборОкончен : фаза === "итог" && итог?.ok ? ТЗ.попытка(итог.attempt ?? попытка.current, ЗВЕЗДОПАД.попыток) : фаза === "итог" ? ТЗ.итог : ТЗ.название}
        </h1>

        {все ? (
              // Итог всех попыток: сколько всего собрано из казны
              <>
                <p className="mt-3 text-sm text-white/70">{ТЗ.всегоСобрано}</p>
                <div className="mt-1 flex items-center justify-center gap-1 text-3xl font-black text-yellow-300">{ч(забрано)} <Иконка имя="фишки" размер={28} /></div>
                <p className="mt-1 text-sm font-bold text-white/70">{ТЗ.изВозможных(проц(собраноПроц))} · {сокращённо(банк)} <Иконка имя="фишки" размер={14} className="inline-block align-[-2px]" /></p>
              </>
        ) : фаза === "итог" ? (
          итог === null ? <p className="mt-3 text-sm text-white/60">…</p>
          : итог.ok ? (
            (
              <>
                <p className="mt-3 text-sm text-white/70">{ТЗ.заПопытку}</p>
                <div className="mt-1 flex items-center justify-center gap-1 text-3xl font-black text-yellow-300">+{ч(итог.chips ?? 0)} <Иконка имя="фишки" размер={28} /></div>
                <p className="mt-1 text-sm font-bold text-white/70">{ТЗ.забрали(проц(итог.percent ?? 0))}</p>
              </>
            )
          ) : <p className="mt-3 text-sm text-red-300">{ТЗ.ошибка(итог.reason ?? "")}</p>
        ) : (
          <>
            <ul className="mt-3 space-y-1.5 text-left text-sm text-white/85">
              <Правило картинки={картинки} виды={["chip", "bag"]} текст={ТЗ.правилоЛовить} />
              <Правило картинки={картинки} виды={["coal"]} текст={ТЗ.правилоБомба} />
            </ul>
            <p className="mt-3 rounded-xl bg-red-500/15 px-3 py-2 text-sm font-extrabold text-red-400 ring-1 ring-red-400/50">{ТЗ.попыткиВсего(ЗВЕЗДОПАД.попыток)}</p>
          </>
        )}

        {итог?.test && <p className="mt-1 text-xs text-white/50">{ТЗ.тест}</p>}
        {!все && <div className="mt-4 rounded-2xl bg-white/5 p-3">
          <div className="text-xs text-white/55">{ТК.наКону}</div>
          <div className="flex items-center justify-center gap-1 text-2xl font-black text-yellow-200">
            {казна.банк === null ? (казна.загружено ? "—" : "…") : сокращённо(банк)} <Иконка имя="фишки" размер={22} />
          </div>
          <div className="mt-1 text-xs text-white/55">{ТК.попыток(осталось, ЗВЕЗДОПАД.попыток)}</div>
          {забрано > 0 && <div className="mt-1 text-xs text-white/55">{ТК.выЗабрали} {ч(забрано)}</div>}
        </div>}
        {фаза === "старт" && <p className="mt-2 text-[11px] text-white/50">{ТЗ.подсказка}</p>}
        {казна.загружено && казна.банк === null && <p className="mt-2 text-xs text-red-300">{ТЗ.нетМиграции}</p>}
        {!идёт && <p className="mt-2 text-xs text-white/50">{ТЗ.закрыто}</p>}
        {ошибка && <p className="mt-2 text-xs text-red-300">{ошибка}</p>}

        {все ? (
          // все попытки сыграны (фишки сервер уже начислил) — «Забрать» ведёт на главный экран
          <button onClick={() => navigate("/")} className="mt-4 w-full rounded-2xl bg-yellow-400 py-3 text-sm font-black text-black">{ТЗ.забрать}</button>
        ) : (
          <div className="mt-4 flex gap-2">
            <button onClick={() => navigate(-1)} className="flex-1 rounded-2xl bg-white/10 py-3 text-sm font-bold">{ТЗ.выйти}</button>
            <button disabled={!картинки || занят || (фаза === "итог" && итог === null)} onClick={начать}
              className="flex-[2] rounded-2xl bg-yellow-400 py-3 text-sm font-black text-black disabled:opacity-40">
              {!картинки ? ТЗ.загрузка : использовано > 0 ? ТЗ.продолжить : ТК.играть}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
