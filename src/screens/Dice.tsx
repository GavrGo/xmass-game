// Кости (/games/dice), раз в час 4 кости. Два вида (src/lib/dice.ts):
//  • «Кости торговца» — проклятые, пока идёт «Месть торговца» (вход из обменника): ставка — текущая выходка;
//  • «Бросок удачи» — спокойная настольная игра после «Мести», в списке мини-игр: бонус к фишкам мини-игр на час.
// Логика — src/game/dice.ts, состояние игрока — src/lib/dice.ts, кубик и карты материалов — src/components/DiceParts.tsx,
// числа — ИВЕНТЫ.кости, тексты — Т.кости, стили — «БРОСОК УДАЧИ» в index.css.
//
// Как устроено: стол — наклонённая CSS 3D-плоскость, физика костей идёт вживую (кадр за кадром). Кости собираются по одной
// (материал — картами), потом уходят «в руку» вниз экрана: кость берут пальцем, трясут (крутится с инерцией) и бросают на стол.
// Грань решается в момент броска по весам материала, вращение в конце сводится к ней. Кость, в которую врезались, сбивается
// и выпадает заново. Бросок пишется в базу в момент начала — выйти и перебросить нельзя.
// 3D-стол (проба, включается в админке на устройстве — костиВ3D): вместо CSS-стола и руки — сцена three.js + cannon-es
// (src/lab/diceLab.ts, грузится отдельным куском): кости ждут в лотке внизу, бросок считается честной физикой.
import { журнал } from "../lib/activity";
import Эм from "../components/Emoji";
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import ОбучениеКостей, { обучениеПройдено } from "../components/DiceOnboarding";
import { useNavigate } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { ИВЕНТЫ } from "../config";
import { добавитьПрогресс } from "../lib/merchant";
import { Т } from "../texts";
import { getSafeTop } from "../lib/telegram";
import { useИвенты, сейчас, состояние } from "../lib/events";
import { свойстваМатериала, ОСОБЫЕ, МАТЕРИАЛЫ as ВСЕ_ОБЫЧНЫЕ, бросить, итог, сумма, шансы, type Материал, type Итог } from "../game/dice";
import type { Стол } from "../lab/diceLab";
import { костиВ3D, открытыеОсобые, порогПроклятья, бросокИгрока, записатьБросок, можноПеребросить, доСледующего, осталосьДействия, режимКостей, полный, дозаполнить, шаг as шагБроска, type Бросок, type РежимКостей } from "../lib/dice";
import { трясти, хаптикСерия, меньшеДвижения, useСчётчик } from "../lib/juice";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { useNoSwipes } from "../lib/useNoSwipes";
import { Кубик, ВыборМатериала, тени, поворотДля, ГРАНИ } from "../components/DiceParts";
import Модалка from "../components/Modal";

const К = ИВЕНТЫ.кости;
const имяВыходкиЛенты = (вид?: string) => (вид ? Т.ивенты.набеги[вид as keyof typeof Т.ивенты.набеги] ?? "" : "");
const ТК = Т.кости;
const S = 50;        // кость на столе, px
const HS = 56;       // кость в руке, px
const H = 300;       // глубина стола, px (до наклона)
const ГРАВИТАЦИЯ = 2600;
const КЛЮЧ_ШАГА = "100hp_dice_step";

type Где = "нет" | "рука" | "держим" | "стол";
interface Кость {
  м: Материал | null; где: Где; знач: number; покой: boolean;
  место: number;      // какая грань (место на кубике) смотрит вверх, когда кость легла
  скользит: boolean;  // её толкнули несильно — едет, не переворачиваясь
  x: number; y: number; z: number; vx: number; vy: number; vz: number;   // на столе
  rx: number; ry: number; rz: number; wx: number; wy: number; wz: number; // поворот и вращение, град и град/с
  садится: null | { от: [number, number, number]; до: [number, number, number]; t0: number };
  hx: number; hy: number; hvx: number; hvy: number;                     // в руке (экран)
}
const новая = (): Кость => ({ м: null, где: "нет", знач: 6, покой: true, место: 6, скользит: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, садится: null, hx: 0, hy: 0, hvx: 0, hvy: 0 });
type Фаза = "сбор" | "ставка" | "бросок" | "итог";
type Драфт = { i: number; причина: "сбор" | "смена" | "переброс" };
const случ = (а: number, б: number) => а + Math.random() * (б - а);
const мм = (мс: number) => { const с = Math.ceil(мс / 1000); return `${Math.floor(с / 60)}:${String(с % 60).padStart(2, "0")}`; };
// Вибрация от ударов: не чаще раза в 60 мс, иначе на телефоне сливается в гул
let последнийУдар = 0;
function удар(стиль: Parameters<typeof хаптик>[0]) {
  const t = performance.now();
  if (t - последнийУдар < 60) return;
  последнийУдар = t; хаптик(стиль);
}
const местоВРяду = (W: number, i: number) => ({ x: W / 2 + (i - 1.5) * S * 1.35, y: H * 0.6 });

export default function Dice() {
  const { user, change } = useUser();
  const navigate = useNavigate();
  const { набег } = useИвенты(1000); // таймеры — налету
  // Вид костей выбирается при входе: во время «Мести торговца» — проклятые против выходок, после — бросок удачи
  const режим = useMemo<РежимКостей>(() => режимКостей() ?? "удача", []);
  const торговец = режим === "торговец";
  const куда = торговец ? "/exchange" : "/games";
  const top = getSafeTop();
  const W = Math.min(window.innerWidth - 32, 420);
  const [, перерисовать] = useReducer((x: number) => x + 1, 0);
  const [s, setS] = useState(() => {
    const с = localStorage.getItem(КЛЮЧ_ШАГА), n = Number(с);
    return с !== null && Number.isInteger(n) && n >= 0 && n < К.шкала.length ? n : К.шагПоУмолчанию;
  });
  const [вспышка, setВспышка] = useState<{ вид: Итог; k: number } | null>(null);
  const [правила, setПравила] = useState(false);
  const [обучение, setОбучение] = useState(() => !обучениеПройдено()); // первый вход — обучение, потом по «Как играть?»
  // 3D-кадры костей для обучения не отрисовались (слабый WebGL) — через 3 с показать обучение с плоскими костями
  const [безКадров, setБезКадров] = useState(false);
  useEffect(() => { const т = setTimeout(() => setБезКадров(true), 3000); return () => clearTimeout(т); }, []);
  const [подсказка, setПодсказка] = useState(true);
  const [счёт, setСчёт] = useState(0); // сумма легших костей во время броска
  // Тренировка: бросок «понарошку» — в базу не пишется, награды нет; доступна всегда (и когда попытка часа потрачена)
  const [тренировка, setТренировкаState] = useState(false);
  const тренировкаRef = useRef(false);
  // В тренировке цель всегда одна — ИВЕНТЫ.кости.порогТренировки (24, максимум); в зачёт — порог проклятья или ставки удачи
  const порогБроска = (б: Бросок) => (тренировкаRef.current ? К.порогТренировки : шагБроска(б).порог);
  /** Можно ли перебросить — по тому же порогу, что на экране (в тренировке 24, а не порог ставки). */
  const можноПереброс = (б: Бросок) => полный(б) && б.r > 0 && итог(б.v, порогБроска(б)) !== "успех";
  const setТренировка = (да: boolean) => { тренировкаRef.current = да; setТренировкаState(да); };
  // Режим тренировки: включил — до выхода с экрана костей все броски тренировочные (одна кнопка «Бросить кости», цель 24);
  // зашёл снова — опять выбор: зачётный бросок или тренировка
  const [режимТрен, setРежимТрен] = useState(false);
  const userRef = useRef(user); userRef.current = user;
  // Таймер до следующего броска на кнопке и под ставкой — раз в секунду, пока есть что ждать
  useEffect(() => {
    let было = 0;
    const т = setInterval(() => { const н = доСледующего(бросокИгрока(userRef.current, режим)); if (н > 0 || было > 0) перерисовать(); было = н; }, 1000);
    return () => clearInterval(т);
  }, []);
  const счётRef = useRef(0);

  // Состояние костей — в ref (60 кадров в секунду без React); React перерисовывается, когда кость меняет место
  const кости = useRef<Кость[]>([новая(), новая(), новая(), новая()]);
  const бросок = useRef<Бросок | null>(null); // текущий бросок (то, что записано в базу)
  const [фаза, setФазаState] = useState<Фаза>("сбор");
  const фазаRef = useRef<Фаза>("сбор");
  const setФаза = (ф: Фаза) => { фазаRef.current = ф; setФазаState(ф); };
  const [драфт, setДрафт] = useState<Драфт | null>(null);

  const элКуб = useRef<(HTMLDivElement | null)[]>([]);
  const элГрани = useRef<(HTMLDivElement | null)[][]>([[], [], [], []]);
  const элТень = useRef<(HTMLDivElement | null)[]>([]);
  const элХит = useRef<(HTMLDivElement | null)[]>([]);
  const стол = useRef<HTMLDivElement>(null);
  const тряска = useRef<HTMLDivElement>(null);
  const указатель = useRef<{ i: number; id: number; x: number; y: number; история: { x: number; y: number; t: number }[] } | null>(null);
  useNoSwipes(); // иначе свайп вверх/вниз ловит Telegram и отменяет касание
  const трёхмерно = useMemo(костиВ3D, []);
  const холст3D = useRef<HTMLCanvasElement>(null);
  const стол3D = useRef<Стол | null>(null);
  const [спрайты, setСпрайты] = useState<Record<string, string> | null>(null);
  // 3D: площадка встаёт между шапкой и окном ставки — по его настоящей высоте (у броска удачи окно выше, чем у проклятья)
  const окноСтавки = useRef<HTMLDivElement>(null);
  const снизу3D = useRef(0);
  const [лотокВерх, setЛотокВерх] = useState(0);
  // 3D: счётчик и итог — по событиям стола (кость легла / её сбили)
  const проверить3D = () => {
    const все = кости.current;
    const сум = все.reduce((с, к) => с + (к.где === "стол" && к.покой ? к.знач : 0), 0);
    if (сум !== счётRef.current) { счётRef.current = сум; setСчёт(сум); }
    if (фазаRef.current === "бросок" && все.every((к) => к.где === "стол" && к.покой)) { фазаRef.current = "итог"; итогRef.current(); }
  };
  useEffect(() => {
    if (!трёхмерно) return;
    let жив = true, ст: Стол | null = null;
    import("../lab/diceLab").then((m) => {
      if (!жив || !холст3D.current) return;
      ст = m.создатьСтол(холст3D.current, { тема: торговец ? "торговец" : "удача", сверху: top + 60, снизу: снизу3D.current || (торговец ? 286 : 336), события: {
        значение: (i) => бросить(кости.current[i].м ?? "wood"),
        onВзяли: () => хаптик("light"),
        onБросок: (i, резко) => { Object.assign(кости.current[i], { где: "стол", покой: false }); setПодсказка(false); хаптик(резко ? "heavy" : "medium"); перерисовать(); },
        onЛегла: (i, n) => { Object.assign(кости.current[i], { знач: n, покой: true }); удар("rigid"); проверить3D(); },
        onСдвинулась: (i) => { кости.current[i].покой = false; проверить3D(); },
        onТап: (i) => { if (i >= 0) тапКостиRef.current(i); },
        onУдар: (сила) => удар(сила > 12 ? "heavy" : сила > 6 ? "medium" : "light"),
      } });
      стол3D.current = ст;
      setЛотокВерх(ст.лотокВерх());
      setTimeout(() => { if (жив) m.спрайтыКубиков([...ВСЕ_ОБЫЧНЫЕ, ...ОСОБЫЕ], (к) => { if (жив) setСпрайты(к); }); }, 0);
      // что уже есть (вернулись к прошлому броску или кости собраны) — на стол
      кости.current.forEach((к, i) => { if (!к.м) return; if (к.где === "стол" && фазаRef.current === "итог") ст!.наСтол(i, к.м, к.знач); else ст!.положить(i, к.м); });
      ст.броски(фазаRef.current === "бросок");
    }).catch(() => {});
    return () => { жив = false; ст?.уничтожить(); стол3D.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { стол3D.current?.броски(фаза === "бросок"); }, [фаза]);
  useLayoutEffect(() => {
    if (!трёхмерно || фаза !== "ставка" || !окноСтавки.current) return;
    const нужно = Math.ceil(window.innerHeight - окноСтавки.current.getBoundingClientRect().top + 14);
    if (нужно <= снизу3D.current) return; // только растёт: площадка не прыгает между ставкой и итогом
    снизу3D.current = нужно;
    const ст = стол3D.current; if (!ст) return;
    ст.поля(top + 60, нужно); setЛотокВерх(ст.лотокВерх());
  });
  // 3D: крупный счёт на сукне — во время броска (сумма легших) и в итоге
  useEffect(() => {
    if (!трёхмерно) return;
    const б = бросок.current;
    стол3D.current?.счёт(б && (фаза === "бросок" || фаза === "итог") ? (фаза === "итог" ? сумма(б.v) : счёт) : null, б ? порогБроска(б) : undefined);
  });

  useEffect(() => { try { localStorage.setItem(КЛЮЧ_ШАГА, String(s)); } catch {} }, [s]);

  // ---------- Старт экрана: прошлый бросок (результат в силе) или сбор новых костей ----------
  useEffect(() => {
    let б = бросокИгрока(user, режим);
    if (б && !полный(б)) { б = дозаполнить(б); записатьБросок(change, б, режим).catch(() => {}); } // вышли посреди броска
    if (б && (доСледующего(б) > 0 || (осталосьДействия(б) > 0 && можноПеребросить(б)))) {
      const бб = б;
      бросок.current = бб;
      кости.current = бб.m.map((м, i) => { const п = местоВРяду(W, i); const [rx, ry, место] = поворотДля(м, бб.v[i]); return { ...новая(), м, где: "стол" as Где, знач: бб.v[i], место, x: п.x, y: п.y, rx, ry, rz: (i - 1.5) * 9 }; });
      setФаза("итог");
      перерисовать();
    } else начатьСбор();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Этот вид костей закрыт (кости торговца — только во время «Мести», бросок удачи — после неё) — назад
  useEffect(() => { if (режимКостей() !== режим) navigate(куда, { replace: true }); });

  function начатьСбор() {
    дописатьRef.current();
    кости.current = [новая(), новая(), новая(), новая()];
    бросок.current = null;
    if (трёхмерно) [0, 1, 2, 3].forEach((i) => стол3D.current?.положить(i, null));
    setВспышка(null);
    setТренировка(false);
    setФаза("сбор");
    setДрафт({ i: 0, причина: "сбор" });
    перерисовать();
  }

  // Кость падает на стол на своё место (при сборе и смене материала)
  function уронить(i: number, м: Материал) {
    const к = кости.current[i], п = местоВРяду(W, i);
    if (трёхмерно) { Object.assign(к, { м, где: "рука", покой: true, знач: бросить(м) }); стол3D.current?.положить(i, м); return; } // 3D: кость — в лоток
    Object.assign(к, {
      м, где: "стол", покой: false, скользит: false, садится: null, знач: бросить(м), x: п.x + случ(-6, 6), y: п.y + случ(-6, 6), z: 170, vx: 0, vy: 0, vz: 0,
      wx: случ(-500, 500), wy: случ(-500, 500), wz: случ(-120, 120),
    });
  }

  const выбранМатериал = (м: Материал, откуда: DOMRect | null) => {
    const д = драфт; if (!д) return;
    if (д.причина === "сбор" && трёхмерно) {
      // 3D: карта → кость сразу в лоток
      уронить(д.i, м); хаптик("light"); перерисовать();
      if (д.i < 3) setДрафт({ i: д.i + 1, причина: "сбор" });
      else { setДрафт(null); setTimeout(() => setФаза("ставка"), 450); }
      return;
    }
    if (д.причина === "сбор") {
      // карта → кость сразу в руку; после четвёртой все четыре падают на стол
      const к = кости.current[д.i];
      Object.assign(к, { м, где: "рука", покой: true, садится: null, hx: откуда ? откуда.left + откуда.width / 2 : window.innerWidth / 2, hy: откуда ? откуда.top + откуда.height / 2 : window.innerHeight / 2,
        hvx: 0, hvy: 0, wx: случ(-400, 400), wy: случ(-400, 400) });
      перерисовать();
      if (д.i < 3) { setДрафт({ i: д.i + 1, причина: "сбор" }); return; }
      setДрафт(null);
      setTimeout(() => {
        [0, 1, 2, 3].forEach((i) => setTimeout(() => { уронить(i, кости.current[i].м!); перерисовать(); хаптик("light"); }, i * 110));
        setTimeout(() => setФаза("ставка"), 700);
      }, 350);
      return;
    }
    setДрафт(null);
    if (д.причина === "переброс") {
      const б = бросок.current; if (!б || б.r <= 0) return;
      const нов: Бросок = { ...б, m: б.m.map((x, j) => (j === д.i ? м : x)), v: б.v.map((x, j) => (j === д.i ? 0 : x)), r: б.r - 1 };
      бросок.current = нов;
      if (выбор.current?.t === б.t) выбор.current.переброс.push(м);
      if (!тренировкаRef.current) записатьБросок(change, нов, режим).catch(() => {});
      вРуку([д.i], м);
      return;
    }
    уронить(д.i, м); // смена материала до броска
    хаптик("light");
    перерисовать();
  };

  // Кости уходят «в руку»: с того места на экране, где они сейчас, вниз к игроку
  function вРуку(номера: number[], новыйМатериал?: Материал) {
    if (трёхмерно) {
      for (const i of номера) { const к = кости.current[i]; if (новыйМатериал) к.м = новыйМатериал; к.где = "рука"; к.покой = true; }
      стол3D.current?.вЛоток(номера);
      if (новыйМатериал) номера.forEach((i) => стол3D.current?.положить(i, новыйМатериал));
      проверить3D();
      setВспышка(null); setФаза("бросок"); перерисовать();
      return;
    }
    for (const i of номера) {
      const к = кости.current[i], r = элКуб.current[i]?.getBoundingClientRect();
      Object.assign(к, { где: "рука", покой: true, садится: null, hx: r ? r.left + r.width / 2 : window.innerWidth / 2, hy: r ? r.top + r.height / 2 : window.innerHeight / 2, hvx: 0, hvy: 0 });
      if (новыйМатериал) к.м = новыйМатериал;
    }
    setВспышка(null);
    setФаза("бросок");
    перерисовать();
  }

  const броситьКости = (трен = false) => {
    дописатьRef.current();
    if (трен) setРежимТрен(true);
    if (фазаRef.current !== "ставка" || !user || режимКостей() !== режим) return;
    if (!трен && доСледующего(бросокИгрока(user, режим)) > 0) return;
    if (!кости.current.every((к) => к.м)) return;
    // кости торговца: ставка — выходка, что идёт прямо сейчас
    const н = торговец ? состояние().набег : null;
    if (торговец && !н && !трен) return;
    const нов: Бросок = { t: Math.round(сейчас()), s: торговец ? 0 : s, m: кости.current.map((к) => к.м!), v: [0, 0, 0, 0], r: К.перебросов, ...(н ? { н: н.id, вн: н.вид } : торговец ? { н: "" } : {}) }; // торговец без проклятья (тест) — н пустой: порог по умолчанию, пишется как кости торговца
    бросок.current = нов;
    выбор.current = { t: нов.t, старт: [...нов.m], переброс: [] };
    setТренировка(трен);
    if (!трен) записатьБросок(change, нов, режим).catch(() => {});
    хаптик("medium");
    вРуку([0, 1, 2, 3]);
  };

  // ---------- Рука: взять кость, трясти, бросить ----------
  const взять = (i: number, e: React.PointerEvent) => {
    const к = кости.current[i];
    if (!к || к.где !== "рука" || фазаRef.current !== "бросок" || указатель.current) return;
    e.preventDefault();
    к.где = "держим";
    указатель.current = { i, id: e.pointerId, x: e.clientX, y: e.clientY, история: [{ x: e.clientX, y: e.clientY, t: performance.now() }] };
    хаптик("light");
  };
  // Взять можно из любого места нижней зоны — берётся ближайшая кость (по самой кости попасть трудно, она крутится)
  const взятьИзЗоны = (e: React.PointerEvent) => {
    let лучш = -1, мин = Infinity;
    кости.current.forEach((к, i) => {
      if (к.где !== "рука") return;
      const d = Math.hypot(к.hx - e.clientX, (к.hy - e.clientY) * 0.6);
      if (d < мин) { мин = d; лучш = i; }
    });
    if (лучш >= 0 && мин < 110) взять(лучш, e);
  };
  useEffect(() => {
    // На телефоне кость ведём по touch-событиям: их браузер не отменяет (pointercancel на iOS прилетает посреди свайпа),
    // и прокрутку/жесты Telegram гасим preventDefault. Мышь — по pointer-событиям.
    const точка = (x: number, y: number) => {
      const у = указатель.current; if (!у) return;
      у.x = x; у.y = y;
      у.история.push({ x, y, t: performance.now() });
      if (у.история.length > 10) у.история.shift();
    };
    const ведём = (e: PointerEvent) => { const у = указатель.current; if (у && e.pointerType !== "touch" && e.pointerId === у.id) точка(e.clientX, e.clientY); };
    const ведёмПалец = (e: TouchEvent) => {
      if (!указатель.current) return;
      e.preventDefault();
      const t = e.touches[0]; if (t) точка(t.clientX, t.clientY);
    };
    const отпустилиМышь = (e: PointerEvent) => { const у = указатель.current; if (у && e.pointerType !== "touch" && e.pointerId === у.id) отпустили(e.type === "pointercancel"); };
    const отпустилиПалец = (e: TouchEvent) => { if (указатель.current && e.touches.length === 0) отпустили(e.type === "touchcancel"); };
    // Бросок — только когда палец отпустили. Отмена касания системой — кость возвращается в руку.
    const отпустили = (отмена: boolean) => {
      const у = указатель.current; if (!у) return;
      указатель.current = null;
      const к = кости.current[у.i];
      if (отмена) { к.где = "рука"; return; }
      const тек = performance.now();
      const свеж = у.история.filter((т) => тек - т.t < 100);
      const a = свеж[0] ?? у.история[у.история.length - 1], b = у.история[у.история.length - 1];
      const dt = Math.max(16, b.t - a.t), vx = (b.x - a.x) / dt, vy = (b.y - a.y) / dt; // px/мс
      const ст = стол.current?.getBoundingClientRect();
      if (vy < -0.15 && ст && к.м) {
        // Бросок: кость входит в стол с ближнего края там, где её отпустили, и летит туда, куда смахнули.
        // Резкий свайп — быстро и почти по прямой (отскакивает от бортов, сбивает кости); медленный — высокой дугой и недалеко.
        const мт = свойстваМатериала(к.м);
        const x = Math.max(S, Math.min(W - S, ((к.hx - ст.left) / ст.width) * W));
        const скорость = Math.hypot(vx, vy), резкость = Math.max(0, Math.min(1, (скорость - 0.4) / 2));
        const наСтоле = 260 + 1300 * Math.pow(резкость, 0.85);
        Object.assign(к, {
          где: "стол", покой: false, скользит: false, садится: null, знач: бросить(к.м),
          x, y: H - S * 0.7, z: 40, vx: (vx / скорость) * наСтоле, vy: (vy / скорость) * наСтоле,
          vz: 950 - 690 * резкость,
          wx: к.wx + случ(-300, 300) * мт.вращение, wy: к.wy + случ(-300, 300) * мт.вращение, wz: к.wz + случ(-120, 120),
        });
        setПодсказка(false);
        хаптик(резкость > 0.6 ? "heavy" : резкость > 0.25 ? "medium" : "light");
        перерисовать();
      } else к.где = "рука"; // не бросили — вернулась в руку
    };
    window.addEventListener("pointermove", ведём);
    window.addEventListener("pointerup", отпустилиМышь);
    window.addEventListener("pointercancel", отпустилиМышь);
    window.addEventListener("touchmove", ведёмПалец, { passive: false });
    window.addEventListener("touchend", отпустилиПалец);
    window.addEventListener("touchcancel", отпустилиПалец);
    return () => {
      window.removeEventListener("pointermove", ведём); window.removeEventListener("pointerup", отпустилиМышь); window.removeEventListener("pointercancel", отпустилиМышь);
      window.removeEventListener("touchmove", ведёмПалец); window.removeEventListener("touchend", отпустилиПалец); window.removeEventListener("touchcancel", отпустилиПалец);
    };
  }, [W]);

  // ---------- Итог ----------
  const итогRef = useRef<() => void>(() => {});
  const засчитано = useRef(new Set<number>());
  // Лента админки: бросок (и тренировка — title «тренировка») — один раз, когда он окончен
  const вЛенте = useRef(new Set<number>());
  // Какие кости выбрали на бросок и на перебросы — для статистики админки (пишется в opponent: «старт|перебросы»)
  const выбор = useRef<{ t: number; старт: string[]; переброс: string[] } | null>(null);
  const ждётЛенты = useRef<{ б: Бросок; и: Итог } | null>(null);
  const дописатьВЛенту = () => { const ж = ждётЛенты.current; ждётЛенты.current = null; if (ж) вЛенту(ж.б, ж.и); };
  const дописатьRef = useRef(дописатьВЛенту); дописатьRef.current = дописатьВЛенту;
  useEffect(() => {
    // ушли с экрана или свернули игру, не перебросив, — бросок всё равно попадает в ленту
    const скрыли = () => { if (document.visibilityState === "hidden") дописатьRef.current(); };
    document.addEventListener("visibilitychange", скрыли);
    return () => { document.removeEventListener("visibilitychange", скрыли); дописатьRef.current(); };
  }, []);
  const вЛенту = (б: Бросок, и: Итог) => {
    if (вЛенте.current.has(б.t)) return;
    вЛенте.current.add(б.t);
    журнал({ вид: "кости", игра: торговец ? "dice-curse" : "dice", очки: сумма(б.v), ставка: порогБроска(б),
      соперник: выбор.current?.t === б.t ? `${выбор.current.старт.join(",")}|${выбор.current.переброс.join(",")}` : `${б.m.join(",")}|`,
      результат: и === "успех" ? "win" : и === "крах" ? "crash" : "lose", текст: тренировкаRef.current ? "тренировка" : торговец ? имяВыходкиЛенты(б.вн) : "" });
  }; // броски тренировки, уже засчитанные в задание залога
  итогRef.current = () => {
    const б = бросок.current; if (!б) return;
    const v = кости.current.map((к) => к.знач);
    const нов: Бросок = { ...б, v, m: кости.current.map((к) => к.м!) };
    бросок.current = нов;
    if (!тренировкаRef.current) записатьБросок(change, нов, режим).catch(() => {});
    // Задание залога «Месть торговца»: выбросить 24 в тренировке (один бросок засчитывается один раз, и с перебросами)
    if (тренировкаRef.current && сумма(v) >= ИВЕНТЫ.торговец.задания.кости.сумма && !засчитано.current.has(б.t)) {
      засчитано.current.add(б.t);
      const доб = добавитьПрогресс(user, "kc", 1);
      if (доб) change({}, доб).catch(() => {});
    }
    const и = итог(v, порогБроска(нов));
    // В ленту — когда бросок окончен: успех или перебросов не осталось — сразу; иначе ждём: игрок может перебросить,
    // а может и не перебрасывать (новый бросок, «К ставке», выход) — тогда пишется последний итог (дописатьВЛенту)
    if (и === "успех" || нов.r <= 0) { ждётЛенты.current = null; вЛенту(нов, и); } else ждётЛенты.current = { б: нов, и };
    setВспышка({ вид: и, k: Date.now() });
    if (и === "успех") { хаптикУведомление("success"); хаптикСерия(["medium", "heavy", "light"], 120); }
    else if (и === "крах") { трясти(тряска.current, 14, 700); хаптикСерия(["heavy", "heavy", "heavy", "medium"], 110); хаптикУведомление("error"); }
    else хаптикУведомление("warning");
    setФаза("итог");
  };
  const оставить = () => {
    const б = бросок.current; if (!б) return;
    const нов = { ...б, r: 0 }; бросок.current = нов;
    if (!тренировкаRef.current) записатьБросок(change, нов, режим).catch(() => {});
    if (полный(нов)) { ждётЛенты.current = null; вЛенту(нов, итог(нов.v, порогБроска(нов))); }
    перерисовать();
  };
  /** После тренировки — снова к ставке с теми же костями. */
  const кСтавке = () => {
    дописатьRef.current();
    бросок.current = null; setТренировка(false); setВспышка(null);
    if (трёхмерно) { стол3D.current?.вЛоток([0, 1, 2, 3]); кости.current.forEach((к) => Object.assign(к, { где: "рука", покой: true })); проверить3D(); }
    else кости.current.forEach((к, i) => уронить(i, к.м!));
    setФаза("ставка"); перерисовать();
  };

  const тапКостиRef = useRef<(i: number) => void>(() => {});
  тапКостиRef.current = (i) => тапКости(i);
  const тапКости = (i: number) => {
    const ф = фазаRef.current;
    if (ф === "сбор" || ф === "ставка") { if (кости.current[i].м) { хаптик("light"); setДрафт((д) => д ?? { i, причина: "смена" }); } }
    else if (ф === "итог" && бросок.current && можноПереброс(бросок.current)) setДрафт({ i, причина: "переброс" });
  };

  // ---------- Физика и отрисовка: каждый кадр ----------
  useEffect(() => {
    if (трёхмерно) return; // 3D: физику и картинку ведёт стол
    let кадр = 0, пред = performance.now();
    const шагФизики = (dt: number, тек: number) => {
      const r = S / 2 + 10;
      const все = кости.current;
      const вРуке = все.map((x, j) => ({ x, j })).filter((o) => o.x.где === "рука" || o.x.где === "держим");
      for (let i = 0; i < 4; i++) {
        const к = все[i];
        if (к.где === "рука" || к.где === "держим") {
          // в руке: пружина к месту (или к пальцу); тряска раскручивает кость
          const k = вРуке.findIndex((o) => o.j === i);
          const у = указатель.current;
          const цель = к.где === "держим" && у ? { x: у.x, y: у.y - 10 } : { x: window.innerWidth / 2 + (k - (вРуке.length - 1) / 2) * 82, y: window.innerHeight - 90 };
          const жёст = к.где === "держим" ? 260 : 90, гаш = к.где === "держим" ? 20 : 14;
          к.hvx += ((цель.x - к.hx) * жёст - к.hvx * гаш) * dt;
          к.hvy += ((цель.y - к.hy) * жёст - к.hvy * гаш) * dt;
          const былоX = к.hvx;
          к.hx += к.hvx * dt; к.hy += к.hvy * dt;
          if (к.где === "держим" && Math.sign(былоX) !== Math.sign(к.hvx) && Math.abs(былоX) > 350) удар("soft"); // трясут в руке — постукивает
          const вр = к.м ? свойстваМатериала(к.м).вращение : 1;
          к.wx += к.hvy * 4 * вр * dt; к.wy -= к.hvx * 4 * вр * dt;
          к.wx *= Math.pow(0.15, dt); к.wy *= Math.pow(0.15, dt); к.wz *= Math.pow(0.2, dt);
          const покачивание = к.где === "рука" ? 1 : 0;
          к.rx += (к.wx + 14 * покачивание) * dt; к.ry += (к.wy + 22 * покачивание) * dt; к.rz += к.wz * dt;
          continue;
        }
        if (к.где !== "стол" || к.покой) continue;
        if (к.садится) {
          const t = Math.min(1, (тек - к.садится.t0) / 260), e = 1 - Math.pow(1 - t, 3);
          к.rx = к.садится.от[0] + (к.садится.до[0] - к.садится.от[0]) * e;
          к.ry = к.садится.от[1] + (к.садится.до[1] - к.садится.от[1]) * e;
          к.rz = к.садится.от[2] + (к.садится.до[2] - к.садится.от[2]) * e;
          if (t >= 1) { к.садится = null; к.покой = true; удар("rigid"); }
          continue;
        }
        const мт = свойстваМатериала(к.м!);
        к.vz -= ГРАВИТАЦИЯ * dt;
        к.x += к.vx * dt; к.y += к.vy * dt; к.z += к.vz * dt;
        if (к.z <= 0) {
          к.z = 0;
          if (к.vz < -110) {
            const сила = -к.vz;
            к.vz = сила * мт.отскок; к.vx *= 0.8; к.vy *= 0.8;
            к.wx = к.wx * 0.7 + случ(-200, 200) * мт.вращение; к.wy = к.wy * 0.7 + случ(-200, 200) * мт.вращение;
            if (сила > 650) { трясти(тряска.current, 4, 220); удар("heavy"); } else if (сила > 300) удар("medium"); else удар("light");
          } else {
            к.vz = 0;
            const v = Math.hypot(к.vx, к.vy), торм = (900 + (1 - мт.отскок) * 900) * dt;
            if (v <= торм) { к.vx = 0; к.vy = 0; } else { к.vx *= (v - торм) / v; к.vy *= (v - торм) / v; }
            // катится: вращение следует за движением (скользящая — не вращается)
            const к10 = Math.min(1, 10 * dt);
            if (к.скользит) { к.wx = 0; к.wy = 0; к.wz *= Math.pow(0.05, dt); }
            else { к.wx += (к.vy * 2.3 - к.wx) * к10; к.wy += (-к.vx * 2.3 - к.wy) * к10; к.wz *= Math.pow(0.1, dt); }
          }
        }
        к.rx += к.wx * dt; к.ry += к.wy * dt; к.rz += к.wz * dt;
        // борта: удар о борт тоже чувствуется
        const бортом = (v: number) => { if (Math.abs(v) > 500) удар("medium"); else if (Math.abs(v) > 150) удар("light"); };
        if (к.x < r) { к.x = r; бортом(к.vx); к.vx = Math.abs(к.vx) * 0.55; }
        if (к.x > W - r) { к.x = W - r; бортом(к.vx); к.vx = -Math.abs(к.vx) * 0.55; }
        if (к.y < r) { к.y = r; бортом(к.vy); к.vy = Math.abs(к.vy) * 0.55; }
        if (к.y > H - r) { к.y = H - r; бортом(к.vy); к.vy = -Math.abs(к.vy) * 0.55; }
        if (к.z === 0 && к.vz === 0 && Math.hypot(к.vx, к.vy) < 25) {
          к.vx = 0; к.vy = 0;
          if (к.скользит) { к.скользит = false; к.покой = true; continue; } // отъехала, не переворачиваясь
          // остановилась — доворачивается до выпавшей грани
          const [tx, ty, место] = поворотДля(к.м!, к.знач);
          const ближе = (от: number, до: number) => до + 360 * Math.round((от - до) / 360);
          к.место = место;
          к.садится = { от: [к.rx, к.ry, к.rz], до: [ближе(к.rx, tx), ближе(к.ry, ty), к.rz], t0: тек };
        }
      }
      // Столкновения на столе: подвижная кость сбивает лежащую — та подпрыгивает и выпадает заново
      for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        const a = все[i], b = все[j];
        if (a.где !== "стол" || b.где !== "стол") continue;
        const aДвиж = !a.покой && !a.садится, bДвиж = !b.покой && !b.садится;
        if (!aДвиж && !bДвиж) continue;
        if (Math.abs(a.z - b.z) > S) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
        const МИН = S * 1.12; // с запасом на углы: кубики не проходят друг сквозь друга
        if (d >= МИН) continue;
        const nx = dx / d, ny = dy / d, заход = МИН - d;
        const отн = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        // Сильный удар — кость переворачивается и выпадает заново; слабый — просто отъезжает
        const сбить = (жертва: Кость, удар: number, знак: number) => {
          if (!жертва.покой || !жертва.м) return;
          const мт = свойстваМатериала(жертва.м);
          if (удар >= К.сбитьСкорость) {
            Object.assign(жертва, {
              покой: false, скользит: false, садится: null, знач: бросить(жертва.м), vz: 220 + удар * 0.35 * (0.6 + мт.отскок),
              wx: случ(-500, 500) * мт.вращение, wy: случ(-500, 500) * мт.вращение, wz: случ(-150, 150),
            });
            жертва.vx += знак * nx * удар * 0.6; жертва.vy += знак * ny * удар * 0.6;
            трясти(тряска.current, 3, 160); хаптик("heavy");
          } else {
            Object.assign(жертва, { покой: false, скользит: true, садится: null, vz: 0, wx: 0, wy: 0, wz: случ(-60, 60) });
            жертва.vx += знак * nx * удар * 0.8; жертва.vy += знак * ny * удар * 0.8;
            if (удар > 60) хаптик(удар > 250 ? "medium" : "soft");
          }
        };
        if (aДвиж && bДвиж) {
          a.x -= nx * заход / 2; a.y -= ny * заход / 2; b.x += nx * заход / 2; b.y += ny * заход / 2;
          if (отн < 0) { const и = -(1.6 * отн) / 2; a.vx -= и * nx; a.vy -= и * ny; b.vx += и * nx; b.vy += и * ny; if (-отн > 120) удар(-отн > 500 ? "heavy" : "medium"); }
        } else if (aДвиж) {
          a.x -= nx * заход; a.y -= ny * заход;
          if (отн < 0) { сбить(b, -отн, 1); a.vx += 0.9 * отн * nx; a.vy += 0.9 * отн * ny; }
        } else {
          b.x += nx * заход; b.y += ny * заход;
          if (отн < 0) { сбить(a, -отн, -1); b.vx -= 0.9 * отн * nx; b.vy -= 0.9 * отн * ny; }
        }
      }
      // Счётчик во время броска: сумма костей, что уже легли
      if (фазаRef.current === "бросок") {
        const сум = все.reduce((с, к) => с + (к.где === "стол" && к.покой ? к.знач : 0), 0);
        if (сум !== счётRef.current) { счётRef.current = сум; setСчёт(сум); }
      }
      // Все кости на столе и легли — итог
      if (фазаRef.current === "бросок" && все.every((к) => к.где === "стол" && к.покой)) { фазаRef.current = "итог"; итогRef.current(); }
    };
    // Пишем в DOM только то, что изменилось: лежащие кости не трогаем вовсе, тень двигается transform-ом (без пересчёта размеров),
    // свет граней обновляется шагами по 0.02 — иначе телефон каждый кадр перерисовывает 24 грани.
    const было = new Map<object, string>();
    const задать = (эл: HTMLElement, ключ: string, знач: string, как: (эл: HTMLElement, з: string) => void) => {
      const id = эл as unknown as object;
      const k = ключ + знач; if (было.get(id) === k) return;
      было.set(id, k); как(эл, знач);
    };
    const нарисовать = () => {
      кости.current.forEach((к, i) => {
        const эл = элКуб.current[i], тень = элТень.current[i], хит = элХит.current[i];
        const наСтоле = к.где === "стол";
        if (тень) задать(тень, "d", наСтоле ? "" : "none", (э, з) => { э.style.display = з; });
        if (хит) задать(хит, "d", наСтоле ? "" : "none", (э, з) => { э.style.display = з; });
        if (!эл || к.где === "нет") return;
        const r = (n: number) => n.toFixed(1);
        if (наСтоле) {
          задать(эл, "t", `translate3d(${r(к.x - S / 2)}px, ${r(к.y - S / 2)}px, ${r(к.z + S / 2)}px) rotateZ(${r(к.rz)}deg) rotateX(${r(к.rx)}deg) rotateY(${r(к.ry)}deg)`, (э, з) => { э.style.transform = з; });
          if (тень) {
            const k = 1 + к.z / 160;
            задать(тень, "t", `translate3d(${r(к.x - S * 0.65)}px, ${r(к.y - S * 0.55)}px, 0.5px) scale(${k.toFixed(3)})`, (э, з) => { э.style.transform = з; });
            задать(тень, "o", Math.max(0.15, 0.9 - к.z / 260).toFixed(2), (э, з) => { э.style.opacity = з; });
          }
          if (хит) задать(хит, "t", `translate3d(${r(к.x - S)}px, ${r(к.y - S)}px, 1px)`, (э, з) => { э.style.transform = з; });
        } else {
          задать(эл, "t", `translate3d(${r(к.hx - HS / 2)}px, ${r(к.hy - HS / 2)}px, 0) rotateZ(${r(к.rz)}deg) rotateX(${r(к.rx)}deg) rotateY(${r(к.ry)}deg)`, (э, з) => { э.style.transform = з; });
        }
        const т = тени(к.rx, к.ry, к.rz);
        const подсветить = наСтоле && к.покой && фазаRef.current === "итог"; // в итогах верхняя грань светится — видно, что выпало
        элГрани.current[i].forEach((г, j) => {
          if (!г) return;
          задать(г, "s", (Math.round(т[j] * 50) / 50).toFixed(2), (э, з) => { э.style.setProperty("--shade", з); });
          задать(г, "c", подсветить && ГРАНИ[j].n === к.место ? "1" : "0", (э, з) => { э.classList.toggle("die-top", з === "1"); });
        });
      });
    };
    const цикл = (тек: number) => {
      const dt = Math.min(1 / 30, (тек - пред) / 1000); пред = тек;
      шагФизики(dt / 2, тек); шагФизики(dt / 2, тек);
      нарисовать();
      кадр = requestAnimationFrame(цикл);
    };
    кадр = requestAnimationFrame(цикл);
    return () => cancelAnimationFrame(кадр);
  }, [W]);

  // ---------- Разметка ----------
  const б = бросок.current;
  const ш = режимТрен ? { порог: К.порогТренировки, бонус: 1 } : торговец ? { порог: порогПроклятья(набег?.вид), бонус: 1 } : К.шкала[s];
  const все4 = кости.current.every((к) => к.м);
  const шанс = все4 && фаза === "ставка" ? шансы(кости.current.map((к) => к.м!), ш.порог, ш.бонус) : null;
  const ТР = ТК.торговец;
  const имяВыходки = (вид?: string) => (вид ? Т.ивенты.набеги[вид as keyof typeof Т.ивенты.набеги] : "");
  const итогБр: Итог | null = б && полный(б) ? итог(б.v, порогБроска(б)) : null;
  const бонусПроц = б ? Math.round(шагБроска(б).бонус * 100) : 0;
  const счётчик = useСчётчик(вспышка?.вид === "успех" ? бонусПроц : 0, { мс: 900, задержка: 200 });
  const ждать = доСледующего(б);
  const броскаИдёт = фаза === "бросок";
  const потрачено = !!user && доСледующего(бросокИгрока(user, режим)) > 0; // попытка часа потрачена — в зачёт нельзя, тренировка можно

  return (
    <div className={`dice-screen ${торговец ? "" : "dice-calm"} ${трёхмерно ? "dice-3d" : ""}`} style={броскаИдёт ? { overflow: "hidden" } : undefined}>
      {трёхмерно && <canvas ref={холст3D} className="dice-3d-canvas" />}
      {вспышка?.вид === "успех" && !меньшеДвижения() && <div key={вспышка.k} className="dice-flash-win" />}
      {вспышка?.вид === "крах" && <div key={вспышка.k} className="dice-flash-crit" />}
      <div className="relative z-[2] mx-auto max-w-md px-4 pb-8" style={{ paddingTop: top + 10 }}>
        <div className={`dice-head flex items-center justify-between transition-opacity duration-300 ${броскаИдёт ? "pointer-events-none opacity-0" : ""}`}>
          <button onClick={() => navigate(куда)} className="rounded-full border border-white/15 bg-[#1E1F24]/85 px-3.5 py-2 text-[12px] font-bold text-white/80 active:scale-95">{Т.общее.выйтиИзЗабега}</button>
          <div className="dice-title min-w-0 flex-1 truncate px-1 text-center" style={{ fontSize: 15, letterSpacing: ".02em" }}>{торговец ? ТР.заголовок : ТК.заголовок}</div>
          <button onClick={() => setОбучение(true)} className="dice-howto">{ТК.какИграть}</button>
        </div>

        {/* Стол: во время броска крупнее и ниже (интерфейс убран) */}
        {!трёхмерно && <div className="dice-stage" style={{ transform: броскаИдёт ? `translateY(${Math.round(window.innerHeight * 0.1)}px) scale(1.12)` : "none" }}>
          <div ref={тряска}>
            <div className="dice-camera mt-4" style={{ height: H * 0.9 }}>
              <div className="dice-spot" />
              {вспышка?.вид === "успех" && <div className="dice-rays" />}
              <div ref={стол} className="dice-table" style={{ width: W, height: H, position: "absolute", left: 0, right: 0, bottom: 0 }}>
                <div className="dice-sigil" />
                {[0, 1, 2, 3].map((i) => <div key={"т" + i} ref={(эл) => { элТень.current[i] = эл; }} className="die-shadow" style={{ display: "none", width: S * 1.3, height: S * 1.1 }} />)}
                {[0, 1, 2, 3].map((i) => <div key={"х" + i} ref={(эл) => { элХит.current[i] = эл; }} className="die-hit" style={{ width: S * 2, height: S * 2, display: "none" }} onClick={() => тапКости(i)} />)}
                {кости.current.map((к, i) => к.где === "стол" && к.м && (
                  <Кубик key={"с" + i + к.м} м={к.м} s={S} onClick={() => тапКости(i)}
                    refКуба={(эл) => { элКуб.current[i] = эл; }} refГрани={(j, эл) => { элГрани.current[i][j] = эл; }} />
                ))}
              </div>
            </div>
          </div>
        </div>}

        <div ref={окноСтавки} className={трёхмерно && фаза === "ставка" ? "dice-3d-bottom" : ""}>
        {фаза === "ставка" && режимТрен && (
          <div className="dice-panel dice-pop mt-6 text-center">
            {!трёхмерно && <div className="dice-swap-hint mb-2">{ТК.заменить}</div>}
            <div className="text-[12px] font-black uppercase tracking-wider text-sky-200/80">{ТК.тренировкаЗаголовок}</div>
            <div className="mt-1 text-[12px] text-white/50">{ТК.тренировкаПодпись}</div>
            <div className="mt-4 flex justify-between text-[12px] font-bold">
              <span className="text-white/60">{ТК.нужно(ш.порог)}</span>
              {шанс && <span className="text-rose-200/80">{ТК.шанс(Math.round(шанс.успех * 100))}</span>}
            </div>
            <button className="dice-throw mt-5 w-full" onClick={() => броситьКости(true)}>{ТК.бросить}</button>
          </div>
        )}

        {фаза === "ставка" && !режимТрен && торговец && (
          <div className="dice-panel dice-pop mt-6 text-center">
            {!трёхмерно && <div className="dice-swap-hint mb-2">{ТК.заменить}</div>}
            <div className="text-[12px] font-bold uppercase tracking-wider text-white/45">{ТР.ставка}</div>
            <div className="dice-raid mt-1">{набег ? имяВыходки(набег.вид) : ТР.нетВыходки}</div>
            <div className="mt-4 flex justify-between text-[12px] font-bold">
              <span className="text-white/60">{ТК.нужно(ш.порог)}</span>
              {шанс && <span className="text-rose-200/80">{ТК.шанс(Math.round(шанс.успех * 100))}</span>}
            </div>
            <div className="mt-5 flex gap-2">
              <button className="dice-ghost dice-train" onClick={() => броситьКости(true)}>{ТК.тренировка}</button>
              <button className="dice-throw flex-1" disabled={!набег || потрачено} onClick={() => броситьКости()}>{ТК.бросить}</button>
            </div>
            <div className="mt-2.5 text-[11px] leading-snug text-white/40">{ТР.риск(Math.round(К.торговец.усилениеКраха * 100 - 100))}</div>
          </div>
        )}

        {фаза === "ставка" && !режимТрен && !торговец && (
          <div className="dice-panel dice-pop mt-6 text-center">
            {!трёхмерно && <div className="dice-swap-hint mb-2">{ТК.заменить}</div>}
            <div className="dice-reward">{ТК.награда(Math.round(ш.бонус * 100))}</div>
            <div className="mt-1 text-[12px] text-white/50">{ТК.наЧас}</div>
            <input type="range" min={0} max={К.шкала.length - 1} step={1} value={s} className="dice-range mt-5"
              onChange={(e) => { setS(Number(e.target.value)); хаптик("light"); }} />
            <div className="mt-3 flex justify-between text-[12px] font-bold">
              <span className="text-white/60">{ТК.нужно(ш.порог)}</span>
              {шанс && <span className="text-rose-200/80">{ТК.шанс(Math.round(шанс.успех * 100))}</span>}
            </div>
            <div className="mt-5 flex gap-2">
              <button className="dice-ghost dice-train" onClick={() => броситьКости(true)}>{ТК.тренировка}</button>
              <button className="dice-throw flex-1" disabled={потрачено} onClick={() => броситьКости()}>{ТК.бросить}</button>
            </div>
            <div className="mt-2.5 text-[11px] text-white/35">{потрачено ? ТК.ждать(мм(доСледующего(бросокИгрока(user, режим)))) : ТК.разВЧас}</div>
          </div>
        )}
        </div>

        {фаза === "итог" && б && итогБр && (
          <div className={трёхмерно ? "dice-3d-bottom" : ""}>
          <div className="dice-panel mt-6 text-center">
            <div key={вспышка?.k ?? 0} className="dice-pop">
              <div className="dice-sum">{сумма(б.v)}<span className="ml-1.5 text-xl text-white/35">/ {порогБроска(б)}</span></div>
              {тренировка && <div className="mt-1 text-[12px] font-black uppercase tracking-wider text-sky-200/80">{ТК.тренировкаИтог}</div>}
              {итогБр === "успех" && тренировка && <div className="dice-win-text mt-2 text-xl font-black">{ТК.успех}</div>}
              {итогБр === "успех" && !тренировка && <><div className="dice-win-text mt-2 text-xl font-black">{торговец ? ТР.снята : ТК.успех}</div><div className="mt-1 text-sm font-bold text-amber-100/90">{торговец ? ТР.снятаПодпись(имяВыходки(б.вн)) : ТК.успехПодпись(вспышка?.вид === "успех" ? счётчик : бонусПроц)}</div></>}
              {итогБр === "провал" && <div className="mt-2 text-xl font-black text-white/80">{ТК.провал}</div>}
              {итогБр === "крах" && тренировка && <div className="dice-crit-text mt-2 text-2xl font-black">{ТК.крах}</div>}
              {итогБр === "крах" && !тренировка && <><div className="dice-crit-text mt-2 text-2xl font-black">{ТК.крах}</div><div className="mt-1 text-sm font-bold text-rose-200">{торговец ? (б.r > 0 ? ТР.крахМожно : ТР.крахПодпись(имяВыходки(б.вн), Math.round(К.торговец.усилениеКраха * 100 - 100))) : ТК.крахПодпись(Math.round(К.штрафКраха * 100))}</div></>}
            </div>
            {можноПереброс(б) ? (
              <div className={трёхмерно ? "mt-2 space-y-2" : "mt-5 space-y-3"}>
                <div className="text-[13px] font-bold text-amber-100/90">{ТК.перебросов(б.r)}</div>
                <button className="dice-ghost" onClick={оставить}>{ТК.забрать}</button>
              </div>
            ) : тренировка ? (
              <button className="dice-throw mt-3 w-full" onClick={кСтавке}>{ТК.кСтавке}</button>
            ) : (
              // зачётный бросок окончен: слева — тренировка, справа — новый бросок (пока не прошёл час — с таймером и не нажимается)
              <div className="mt-3 flex items-center gap-2">
                <button className="dice-ghost dice-train" onClick={() => { setРежимТрен(true); кСтавке(); }}>{ТК.тренировка}</button>
                <button className="dice-throw flex-1" disabled={ждать > 0} onClick={() => { setРежимТрен(false); начатьСбор(); }}>
                  {ждать > 0 ? ТК.бросокЧерез(мм(ждать)) : ТК.снова}
                </button>
              </div>
            )}
          </div>
          </div>
        )}
      </div>

      {/* Счётчик во время броска (в 3D — крупно на сукне) */}
      {броскаИдёт && б && !трёхмерно && (
        <div className="dice-counter" style={{ top: top + 18 }}>
          <span key={счёт} className={счёт > 0 ? "dice-pop" : ""}>{счёт}</span><span className="dice-counter-of">/ {порогБроска(б)}</span>
        </div>
      )}

      {/* Рука: кости внизу экрана, их берут пальцем и бросают на стол */}
      {трёхмерно && броскаИдёт && подсказка && <div className="dice-3d-hint">{ТК.возьмите}</div>}
      {трёхмерно && фаза === "ставка" && !драфт && лотокВерх > 0 && <div className="dice-3d-swap" style={{ top: лотокВерх - 44 }}>{ТК.заменить}</div>}
      {!трёхмерно && (броскаИдёт || фаза === "сбор") && (
        <div className="dice-hand" style={фаза === "сбор" ? { zIndex: 80 } : undefined}>
          {броскаИдёт && <div className="dice-hand-zone" onPointerDown={взятьИзЗоны} />}
          {броскаИдёт && подсказка && <div className="dice-hand-hint">{ТК.возьмите}</div>}
          {кости.current.map((к, i) => (к.где === "рука" || к.где === "держим") && к.м && (
            <Кубик key={"р" + i + к.м} м={к.м} s={HS} className="die-hand" onPointerDown={(e) => взять(i, e)}
              refКуба={(эл) => { элКуб.current[i] = эл; }} refГрани={(j, эл) => { элГрани.current[i][j] = эл; }} />
          ))}
        </div>
      )}

      {драфт && (
        <ВыборМатериала key={драфт.причина === "сбор" ? "сбор" : драфт.i + драфт.причина} остаётся={драфт.причина === "сбор"}
          заголовок={драфт.причина === "сбор" ? ТК.костьИз(драфт.i + 1) : драфт.причина === "переброс" ? ТК.переброс : ТК.сменить}
          текущий={драфт.причина === "сбор" ? null : кости.current[драфт.i].м}
          спокойно={!торговец}
          спрайты={спрайты}
          особые={трёхмерно}
          закрыты={трёхмерно ? ОСОБЫЕ.filter((м) => !открытыеОсобые(user?.artifacts).includes(м)) : []}
          выбраны={драфт.причина === "сбор" ? кости.current.map((к) => к.м) : []}
          onВыбор={выбранМатериал}
          onОтмена={драфт.причина === "сбор" ? undefined : () => setДрафт(null)} />
      )}

      {обучение && (!трёхмерно || спрайты?.plastic || безКадров) && <ОбучениеКостей спокойно={!торговец} спрайты={трёхмерно ? спрайты : null} onГотово={() => setОбучение(false)} onПравила={() => { setОбучение(false); setПравила(true); }} />}

      {правила && (
        <Модалка onClose={() => setПравила(false)}>
          <div className="text-lg font-black">{торговец ? ТР.заголовок : ТК.заголовок}</div>
          <div className="mt-4 space-y-2.5 text-left">
            {(торговец ? ТР.правилаТекст : ТК.правилаТекст).map((п) => (
              <div key={п.заголовок} className="flex items-start gap-3 rounded-xl bg-black/25 px-3 py-2.5">
                <span className="text-xl leading-none"><Эм размер={22}>{п.значок}</Эм></span>
                <div><div className="text-[13px] font-black">{п.заголовок}</div><div className="mt-0.5 text-[12px] leading-snug text-white/70">{п.текст}</div></div>
              </div>
            ))}
          </div>
        </Модалка>
      )}
    </div>
  );
}
