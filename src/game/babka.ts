// Движок Babka Crash: полосы с движением, шаг вперёд по тапу, столкновения, рисование на canvas.
// Все числа берутся из config.ts (раздел БАБКА_КРАШ).
import { БАБКА_КРАШ as К, КлючПерсонажа, ЭффектЗвука, ПЛЮС_НАВЫКИ, ПРОКЛЯТЫЕ } from "../config";
import { Т } from "../texts";
import { бонусЗарплатыПроц } from "./effects";
import { видимаяРамка, видимыйПрямоугольник } from "../lib/spriteBox";
import type { ИдНавыка } from "./skills";

export type РежимБабки = "zen" | "timed";
export type ФазаБабки = "menu" | "playing" | "over";

interface Враг { x: number; вид: number; s?: number } // s — своё зерно (огонь проклятой машины не прыгает)
/** Проклятье: где горит. ход — куда едет машина (±1; у деревьев 0) — пламя клонится назад, дым тянется следом. */
interface Огонь { x: number; y: number; r: number; k: number; ход: number }
interface Полоса {
  индекс: number;
  дорога: boolean;
  номерДороги: number;
  направление: 1 | -1;
  скорость: number;
  враги: Враг[];
  накоплено: number;  // сколько проехали с последнего появления
  шаг: number;        // через сколько появится следующий противник
  деревья: { x: number; вид: number }[];
  закрыта?: boolean;
  ямы?: { x: number; dy: number; r: number }[];
  трещины?: { x: number; dy: number; r: number }[];
}

const ЗАПАС = 60; // за краем экрана противники появляются и пропадают
const случайно = (a: number, b: number) => a + Math.random() * (b - a);
const целое = (a: number, b: number) => Math.floor(случайно(a, b + 1));

const ПУТЬ_АССЕТОВ = "/assets/babka/";
const загрузить = (файл: string) => Object.assign(new Image(), { src: ПУТЬ_АССЕТОВ + файл });
const готова = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;
const бабкаИмг = загрузить("Babka.png");
const островИмг = загрузить("safe-island.png");
const таблетка = загрузить("berserk-pill.png");
const яма = загрузить("pit.png");
const трещинаИмг = загрузить("crack.png");
const конус = загрузить("cone.png");
const ДЕРЕВЬЯ = [загрузить("Tree-1.png"), загрузить("Tree-2.png"), загрузить("Bush-1.png"), загрузить("Bush-2.png")];
const ДЕРЕВЬЯ_ВЫСОТА = [46, 42, 26, 26];
const МАШИНЫ = [загрузить("Car-1.png"), загрузить("Car-2.png"), загрузить("Car-3.png"), загрузить("Car-4.png")];
const ЗАПАС_ПОЛОС = 15;
const РЕМОНТ_КАЖДЫЕ = [8, 12];
const БЕРСЕРК_СЕК = 3;
const ДОРОГ_ДО_БЕРСЕРКА = 8;
const ВСПЫШКА_ВОСКРЕШЕНИЯ_СЕК = 0.6;
const ФАЗЫ_ВОСКРЕШЕНИЯ = [0.7, 0.6, 0.9, 0.5];
// Проклятье: перекрашенные копии спрайтов (горелые машины и деревья, тёмные трещины) — считаются один раз
const ПЕРЕКРАС = new Map<string, HTMLCanvasElement>();
function перекрас(img: HTMLImageElement, цвет: string, доля: number): HTMLCanvasElement {
  const ключ = img.src + цвет + доля;
  let c = ПЕРЕКРАС.get(ключ);
  if (!c) {
    c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    x.globalCompositeOperation = "source-atop";
    x.globalAlpha = доля; x.fillStyle = цвет; x.fillRect(0, 0, c.width, c.height);
    ПЕРЕКРАС.set(ключ, c);
  }
  return c;
}
const ИСКРЫ_ЦВЕТА = ["#ffd27a", "#ff8a2b", "#fff3c4"];

// ---------- АНИМАЦИИ БАБКИ ----------
// Кадры — public/assets/babka/babka-*.png: холст 112×112 в пикселях исходного спрайта Babka.png (43×73),
// центр корпуса каждого кадра в точке (56, 60). Исходники и скрипт сведения к пикселям — design/babka-poses/.
// Babka.png остаётся для хитбокса (сложность не меняется) и как запасной рисунок, пока кадры не загрузились.
const КАДРЫ_БАБКИ = ["walk-1", "walk-2", "walk-3", "walk-4", "hit", "fallen", "getup", "berserk-1", "berserk-2"].map((n) => загрузить(`babka-${n}.png`));
const Б_ШАГ = [0, 1, 2, 3];  // левая нога, ноги вместе, правая нога, ноги вместе
const Б_УДАР = 4;            // сбила машина слева — отлетает вправо (справа — зеркально)
const Б_ЛЕЖИТ = 5;
const Б_ПОДЪЁМ = 6;
const Б_БЕРСЕРК = [7, 8];
const ХОЛСТ_КАДРА = 112;
const ОПОРА_КАДРА = { x: 56, y: 60 };
const ГОЛОВА_ЛЁЖА = { x: 54, y: 30 };          // голова на кадре «лежит» — над ней звёздочки
const ИСХОДНИК = { w: 43, h: 73, корпусX: 19.7, корпусY: 25.5, ногиY: 62 }; // Babka.png
const УДАР_ЛЕЖИТ_С = 0.3;    // через сколько после удара она уже лежит
const ОТЛЁТ_ПРИ_УДАРЕ = 24;  // на сколько её отбрасывает вбок, логические пиксели
const ТРЯСКА_С = 0.3;

const плавно = (t: number) => t * t * (3 - 2 * t);
const отрезок = (t: number, от: number, до: number) => Math.min(1, Math.max(0, (t - от) / (до - от)));

/** Поза бабки: кадр, сдвиг, подъём над землёй (тень остаётся внизу), наклон и сжатие вокруг корпуса. */
interface ПозаБабки { кадр: number; dx: number; подъём: number; угол: number; sx: number; sy: number; зеркало: boolean }
const позаБ = (кадр: number, доп: Partial<ПозаБабки> = {}): ПозаБабки => ({ кадр, dx: 0, подъём: 0, угол: 0, sx: 1, sy: 1, зеркало: false, ...доп });

function видимыйЦентрМашины(в: Враг, зеркало: boolean, ширина: number) {
  const f = видимаяРамка(МАШИНЫ[в.вид]);
  const доля = зеркало ? 1 - (f.x + f.w / 2) : f.x + f.w / 2;
  return { центр: в.x - ширина / 2 + доля * ширина, ширина: f.w * ширина };
}

/** Рисует эмодзи (cx, низ — точка внизу по центру). зеркало — развернуть по горизонтали, угол — поворот. */
function эмодзи(ctx: CanvasRenderingContext2D, символ: string, cx: number, низ: number, size: number, зеркало = false, угол = 0) {
  ctx.save();
  ctx.translate(cx, низ);
  if (угол) ctx.rotate(угол);
  if (зеркало) ctx.scale(-1, 1);
  ctx.font = `${size}px serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(символ, 0, 0);
  ctx.restore();
}

export class БабкаДвижок {
  масштаб = 1;
  мирШирина: number = К.мир.минШирина;
  мирВысота = 640;
  safeTopCss = 0;

  персонаж: КлючПерсонажа = "babka";
  проклятье = false;  // проклятая дорога: асфальт в трещинах с лавой, машины и деревья горят, пепел; машины чуть быстрее (ПРОКЛЯТЫЕ.babka)
  // Хук для звуков: экран подключает сюда звуковой менеджер (звук шага, поражения)
  событие: ((имя: ЭффектЗвука) => void) | null = null;
  полосы = new Map<number, Полоса>();
  позиция = 0;        // дробный номер полосы под персонажем (во время шага — между двумя полосами)
  полоса = 0;         // полоса, на которой стоит персонаж
  цельПолоса = 0;
  прыгает = false;
  t = 0;              // прогресс шага 0..1
  буфер = false;      // тап во время шага запоминается и выполняется сразу после

  дорог = 0;          // счёт: сколько дорог пройдено
  время = 0;
  лимит = 0;
  осталось = 0;
  закончена = false;
  причина: "crash" | "time" | null = null;
  послеКонца = 0;
  столкновение: { x: number; y: number } | null = null;
  навыки = new Set<ИдНавыка>();
  воскрешенийИспользовано = 0;
  берсеркОсталось = 0;
  дорогДоБерсерка = 0;
  вспышкаT = 999;
  отброшенные: { вид: number; x: number; полоса: number; dy: number; vx: number; vy: number; t: number; зеркало: boolean }[] = [];

  доРемонта = 0;
  предмет: { полоса: number } | null = null;
  искры: { x: number; wy: number; vx: number; vy: number; t: number; life: number; цвет: string; r: number }[] = [];
  воскрешение: { фаза: number; t: number; откуда: number; куда: number; толчок: number } | null = null;
  шагов = 0;          // сколько шагов сделано — для смены ноги
  толчокУдара = 1;    // 1 — машина слева (отлетает вправо), -1 — справа
  пыль: { x: number; wy: number; vx: number; vy: number; r: number; t: number }[] = [];

  private созданоДо = -1;
  private дорогСоздано = 0;
  private осталосьВГруппе = 0;

  constructor() { this.сброс(0, "babka"); }

  /** Подгоняем мир под экран (css-пиксели). */
  задатьРазмер(w: number, h: number, safeTop: number) {
    this.масштаб = Math.min(w / К.мир.минШирина, h / К.мир.минВысота);
    this.мирШирина = w / this.масштаб;
    this.мирВысота = h / this.масштаб;
    this.safeTopCss = safeTop;
  }

  сброс(лимитСек: number, персонаж: КлючПерсонажа) {
    this.персонаж = персонаж;
    this.полосы = new Map();
    this.позиция = 0; this.полоса = 0; this.цельПолоса = 0;
    this.прыгает = false; this.t = 0; this.буфер = false;
    this.дорог = 0; this.время = 0; this.лимит = лимитСек; this.осталось = лимитСек;
    this.закончена = false; this.причина = null; this.послеКонца = 0; this.столкновение = null;
    this.созданоДо = -1; this.дорогСоздано = 0;
    this.воскрешенийИспользовано = 0; this.берсеркОсталось = 0; this.дорогДоБерсерка = 0; this.вспышкаT = 999; this.отброшенные = []; this.доРемонта = this.интервалРемонта(); this.предмет = null; this.искры = []; this.воскрешение = null;
    this.шагов = 0; this.толчокУдара = 1; this.пыль = [];
    this.осталосьВГруппе = целое(К.группаДорог.мин, К.группаДорог.макс);
    this.создатьДо(Math.ceil(this.мирВысота / К.мир.высотаПолосы) + 8);
  }

  private врагТип() { return К.противники.машина; }
  /** Расстояние между противниками: по времени, но так, чтобы между ними всегда можно было пройти. */
  private минШаг() { return this.врагТип().ширина + К.персонажи[this.персонаж].ширина * 2 + 10; }

  private новыйШаг(скорость: number, номер: number) {
    const интервал = Math.max(К.интервал.финиш, К.интервал.старт - (номер - 1) * К.интервал.спадЗаДорогу);
    return Math.max(this.минШаг(), скорость * интервал * случайно(0.9, 1.1));
  }

  private входСвободен(л: Полоса) {
    const вход = л.направление === 1 ? -ЗАПАС : this.мирШирина + ЗАПАС;
    return л.враги.every((в) => Math.abs(в.x - вход) >= this.минШаг());
  }

  private создатьДо(индекс: number) {
    while (this.созданоДо < индекс) {
      this.созданоДо++;
      this.полосы.set(this.созданоДо, this.новаяПолоса(this.созданоДо));
    }
  }

  private новаяПолоса(i: number): Полоса {
    const W = this.мирШирина;
    let дорога = false;
    if (i > 0) {
      if (this.осталосьВГруппе > 0) { дорога = true; this.осталосьВГруппе--; }
      else { дорога = false; this.осталосьВГруппе = целое(К.группаДорог.мин, К.группаДорог.макс); }
    }
    const л: Полоса = { индекс: i, дорога, номерДороги: 0, направление: Math.random() < 0.5 ? 1 : -1, скорость: 0, враги: [], накоплено: 0, шаг: 0, деревья: [] };
    if (!дорога) {
      for (let k = 0; k < 5; k++) {
        const слева = Math.random() < 0.5;
        л.деревья.push({ x: слева ? случайно(8, 60) : W - случайно(8, 60), вид: Math.floor(Math.random() * ДЕРЕВЬЯ.length) });
      }
      return л;
    }
    this.дорогСоздано++;
    л.номерДороги = this.дорогСоздано;
    const база = К.скорость.машины;
    const рост = Math.min(К.скорость.максМножитель, 1 + К.скорость.ростЗаДорогу * this.дорогСоздано);
    л.скорость = база * рост * случайно(1 - К.скорость.разброс, 1 + К.скорость.разброс) * (this.проклятье ? ПРОКЛЯТЫЕ.babka.множительСкорости : 1);
    л.шаг = this.новыйШаг(л.скорость, л.номерДороги);
    л.накоплено = случайно(0, л.шаг);
    if (this.навыки.has("repair") && --this.доРемонта <= 0) {
      л.закрыта = true;
      const ремонт = this.создатьРемонт();
      л.ямы = ремонт.ямы;
      л.трещины = ремонт.трещины;
      this.доРемонта = this.интервалРемонта();
    }
    if (л.закрыта) return л;
    let x = -ЗАПАС + случайно(0, л.шаг);
    while (x < W + ЗАПАС) {
      л.враги.push({ x, вид: Math.floor(Math.random() * МАШИНЫ.length), s: Math.random() * 100 });
      x += this.новыйШаг(л.скорость, л.номерДороги);
    }
    return л;
  }

  /** Шаг вперёд (тап). Тап во время шага запоминается. */
  прыжок() {
    if (this.закончена) return;
    if (this.прыгает) { this.буфер = true; return; }
    this.прыгает = true;
    this.t = 0;
    this.шагов++;
    this.цельПолоса = this.полоса + 1;
    this.событие?.("ход");
  }

  /** Двигаем противников (и в меню для красоты, и в игре). */
  двигатьВрагов(dt: number) {
    const W = this.мирШирина;
    const от = Math.floor(this.позиция) - ЗАПАС_ПОЛОС - 3, до = Math.floor(this.позиция) + Math.ceil(this.мирВысота / К.мир.высотаПолосы) + ЗАПАС_ПОЛОС;
    this.создатьДо(до + 3);
    for (let i = от; i <= до; i++) {
      const л = this.полосы.get(i);
      if (!л || !л.дорога || л.закрыта) continue;
      const d = л.направление * л.скорость * dt;
      for (const в of л.враги) в.x += d;
      л.накоплено += л.скорость * dt;
      if (л.накоплено >= л.шаг && this.входСвободен(л)) {
        л.накоплено -= л.шаг;
        л.шаг = this.новыйШаг(л.скорость, л.номерДороги);
        л.враги.push({ x: л.направление === 1 ? -ЗАПАС : W + ЗАПАС, вид: Math.floor(Math.random() * МАШИНЫ.length), s: Math.random() * 100 });
      }
      л.враги = л.враги.filter((в) => в.x > -ЗАПАС * 2 && в.x < W + ЗАПАС * 2);
    }
    // забываем полосы далеко позади
    for (const k of this.полосы.keys()) if (k < Math.floor(this.позиция) - ЗАПАС_ПОЛОС - 8) this.полосы.delete(k);
  }

  обновить(dt: number) {
    if (this.закончена) return;
    if (this.воскрешение) { this.обновитьВоскрешение(dt); return; }
    this.время += dt;
    if (this.лимит > 0) {
      this.осталось = Math.max(0, this.лимит - this.время);
      if (this.осталось <= 0) { this.закончена = true; this.причина = "time"; return; }
    }

    // Шаг вперёд
    if (this.прыгает) {
      this.t += dt / (К.прыжокМс / 1000);
      if (this.t >= 1) {
        this.t = 1;
        this.прыгает = false;
        this.полоса = this.цельПолоса;
        this.позиция = this.полоса;
        this.пылить(3, 0.5);
        if (this.полосы.get(this.полоса)?.дорога) { this.дорог++; this.зарядитьБерсерк(); }
        if (this.предмет?.полоса === this.полоса) this.подобратьПредмет();
        if (this.буфер) { this.буфер = false; this.прыжок(); }
      } else {
        const e = 1 - (1 - this.t) * (1 - this.t);
        this.позиция = this.полоса + (this.цельПолоса - this.полоса) * e;
      }
    }

    this.обновитьИскры(dt);
    this.обновитьПыль(dt);
    if (this.берсеркОсталось > 0) this.искрыОгня();
    this.вспышкаT += dt;
    if (this.берсеркОсталось > 0) this.берсеркОсталось = Math.max(0, this.берсеркОсталось - dt);
    for (const f of this.отброшенные) { f.x += f.vx * dt; f.dy += f.vy * dt; f.vy += 900 * dt; f.t += dt; }
    this.отброшенные = this.отброшенные.filter((f) => f.t < 0.8);
    this.двигатьВрагов(dt);

    // Столкновения: хитбокс персонажа против хитбоксов противников на полосах, которых он касается
    const п = К.персонажи[this.персонаж];
    const вт = this.врагТип();
    const k = 1 - К.поблажкаХитбокса;
    const px = this.мирШирина / 2;
    const высотаГероя = п.высота * 1.2;
    const ширГероя = высотаГероя * (готова(бабкаИмг) ? бабкаИмг.naturalWidth / бабкаИмг.naturalHeight : п.ширина / п.высота);
    const рамкаГероя = видимаяРамка(бабкаИмг);
    const геройШир = рамкаГероя.w * ширГероя;
    const геройЦентр = px + (рамкаГероя.x + рамкаГероя.w / 2 - 0.5) * ширГероя;
    for (let i = Math.floor(this.позиция); i <= Math.ceil(this.позиция); i++) {
      const л = this.полосы.get(i);
      if (!л?.дорога) continue;
      const dy = Math.abs(i - this.позиция) * К.мир.высотаПолосы;
      if (dy >= ((п.высота + вт.высота) / 2) * k) continue;
      for (const в of л.враги) {
        const м = видимыйЦентрМашины(в, л.направление === -1, вт.ширина);
        if (Math.abs(м.центр - геройЦентр) < ((геройШир + м.ширина) / 2) * k) {
          this.взрыв(в.x, i * К.мир.высотаПолосы, 30);
          if (this.берсеркОсталось > 0) { this.отбросить(л, в); continue; }
          this.толчокУдара = м.центр < геройЦентр ? 1 : -1;
          if (this.воскрешенийИспользовано < this.лимитВоскрешений()) { this.воскрешенийИспользовано++; this.начатьВоскрешение(м.центр < геройЦентр ? 1 : -1); return; }
          this.закончена = true;
          this.причина = "crash";
          this.событие?.("поражение");
          this.столкновение = { x: (м.центр + геройЦентр) / 2, y: i };
          return;
        }
      }
    }
  }

  private отбросить(л: Полоса, в: Враг) {
    л.враги = л.враги.filter((v) => v !== в);
    this.отброшенные.push({ вид: в.вид, x: в.x, полоса: л.индекс, dy: 0, vx: (в.x < this.мирШирина / 2 ? -1 : 1) * 320, vy: -260, t: 0, зеркало: л.направление === -1 });
  }

  private лимитВоскрешений() {
    if (this.навыки.has("resurrectionPlus")) return ПЛЮС_НАВЫКИ.воскрешенийПлюс;
    return this.навыки.has("resurrection") ? 1 : 0;
  }

  private интервалРемонта() {
    const базовый = целое(РЕМОНТ_КАЖДЫЕ[0], РЕМОНТ_КАЖДЫЕ[1]);
    return this.навыки.has("repairPlus") ? Math.max(1, Math.round(базовый / ПЛЮС_НАВЫКИ.ремонтЧастотаПлюс)) : базовый;
  }

  private создатьРемонт() {
    const ямы = Array.from({ length: 6 }, () => ({ x: 0.15 + Math.random() * 0.7, dy: (Math.random() - 0.5) * 0.4, r: 8 + Math.random() * 6 }));
    const трещины = Array.from({ length: 6 }, () => ({ x: 0.1 + Math.random() * 0.8, dy: (Math.random() - 0.5) * 0.4, r: 8 + Math.random() * 6 }));
    return { ямы, трещины };
  }

  private подобратьПредмет() {
    this.предмет = null;
    this.берсеркОсталось = БЕРСЕРК_СЕК * (this.навыки.has("berserkPlus") ? ПЛЮС_НАВЫКИ.берсеркМножительПлюс : 1);
    this.взрыв(this.мирШирина / 2, this.позиция * К.мир.высотаПолосы, 40);
  }

  private положитьПредмет() {
    const верх = Math.floor(this.позиция + this.мирВысота * К.мир.якорьЭкрана / К.мир.высотаПолосы) - 1;
    this.создатьДо(верх);
    let k = верх;
    while (k > this.полоса + 1 && this.полосы.get(k)?.дорога !== false) k--;
    this.предмет = { полоса: k };
  }

  private начатьВоскрешение(толчок: number) {
    this.воскрешение = { фаза: 0, t: 0, откуда: this.позиция, куда: this.предыдущаяБезопасная(), толчок };
    this.столкновение = { x: this.мирШирина / 2 - толчок * 20, y: this.позиция };
    this.прыгает = false;
    this.буфер = false;
  }

  private предыдущаяБезопасная(): number {
    const от = Math.floor(this.позиция);
    for (let k = от; k > от - 12; k--) if (this.полосы.get(k)?.дорога === false) return k;
    return Math.max(0, от - 1);
  }

  private обновитьВоскрешение(dt: number) {
    const в = this.воскрешение!;
    в.t += dt;
    if (в.фаза === 2) {
      const p = Math.min(1, в.t / ФАЗЫ_ВОСКРЕШЕНИЯ[2]);
      this.позиция = в.откуда + (в.куда - в.откуда) * (p * p * (3 - 2 * p));
    }
    if (в.t < ФАЗЫ_ВОСКРЕШЕНИЯ[в.фаза]) return;
    if (в.фаза === 3) { this.завершитьВоскрешение(в.куда); return; }
    в.t -= ФАЗЫ_ВОСКРЕШЕНИЯ[в.фаза];
    в.фаза++;
    if (в.фаза === 1) this.столкновение = null;
  }

  private завершитьВоскрешение(куда: number) {
    this.воскрешение = null;
    this.полоса = куда;
    this.позиция = куда;
    this.цельПолоса = куда;
    this.прыгает = false;
    this.t = 0;
    this.буфер = false;
    this.вспышкаT = 0;
  }

  private серостьВоскрешения(): number {
    const в = this.воскрешение;
    if (!в) return 0;
    if (в.фаза === 0) return Math.min(1, в.t / ФАЗЫ_ВОСКРЕШЕНИЯ[0]);
    if (в.фаза === 3) return 1 - Math.min(1, в.t / ФАЗЫ_ВОСКРЕШЕНИЯ[3]);
    return 1;
  }

  private сдвигВоскрешения(): number {
    const в = this.воскрешение;
    if (!в) return 0;
    const даль = 30 * в.толчок;
    if (в.фаза === 0) {
      const p = Math.min(1, в.t / 0.25);
      return даль * (1 - (1 - p) * (1 - p));
    }
    if (в.фаза === 1) return даль * (1 - Math.min(1, в.t / ФАЗЫ_ВОСКРЕШЕНИЯ[1]));
    return 0;
  }

  private масштабВоскрешения(): number {
    const в = this.воскрешение;
    if (!в || в.фаза === 0) return 1;
    if (в.фаза === 1) return 1 + 0.6 * Math.min(1, в.t / ФАЗЫ_ВОСКРЕШЕНИЯ[1]);
    if (в.фаза === 2) return 1.6;
    return 1.6 - 0.6 * Math.min(1, в.t / ФАЗЫ_ВОСКРЕШЕНИЯ[3]);
  }

  private взрыв(x: number, wy: number, n: number) {
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2;
      const v = 120 + Math.random() * 320;
      this.искры.push({ x, wy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.45 + Math.random() * 0.4, цвет: ИСКРЫ_ЦВЕТА[k % ИСКРЫ_ЦВЕТА.length], r: 1.5 + Math.random() * 2.5 });
    }
  }

  private искрыОгня() {
    for (let k = 0; k < 2; k++) {
      this.искры.push({ x: this.мирШирина / 2 + (Math.random() - 0.5) * 36, wy: this.позиция * К.мир.высотаПолосы + Math.random() * 14, vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 140, t: 0, life: 0.6 + Math.random() * 0.5, цвет: ИСКРЫ_ЦВЕТА[Math.floor(Math.random() * ИСКРЫ_ЦВЕТА.length)], r: 2 + Math.random() * 2.5 });
    }
  }

  private обновитьИскры(dt: number) {
    for (const s of this.искры) { s.x += s.vx * dt; s.wy += s.vy * dt; s.vy -= 500 * dt; s.t += dt; }
    this.искры = this.искры.filter((s) => s.t < s.life);
  }

  private рисоватьИскры(ctx: CanvasRenderingContext2D, якорь: number) {
    for (const s of this.искры) {
      const p = 1 - s.t / s.life;
      ctx.globalAlpha = p;
      ctx.fillStyle = s.цвет;
      ctx.beginPath();
      ctx.arc(s.x, якорь - s.wy + this.позиция * К.мир.высотаПолосы, s.r * (0.5 + p), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private рисоватьПламя(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
    const r = К.персонажи[this.персонаж].высота * 0.6;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + Math.sin(this.время * 3 + k) * 0.25;
      const bx = cx + Math.cos(a) * r * 0.7;
      const by = cy + Math.sin(a) * r * 0.25 + r * 0.5;
      const h = r * (0.7 + 0.45 * Math.abs(Math.sin(this.время * 11 + k * 1.7)));
      ctx.beginPath();
      ctx.moveTo(bx - r * 0.16, by);
      ctx.quadraticCurveTo(bx - r * 0.28, by - h * 0.55, bx + Math.sin(this.время * 14 + k) * r * 0.1, by - h);
      ctx.quadraticCurveTo(bx + r * 0.28, by - h * 0.55, bx + r * 0.16, by);
      ctx.closePath();
      ctx.fillStyle = k % 2 ? "rgba(255,150,40,0.55)" : "rgba(255,210,80,0.5)";
      ctx.fill();
    }
  }

  private рисоватьРемонт(ctx: CanvasRenderingContext2D, л: Полоса, W: number, yc: number, LH: number) {
    ctx.save();
    if (готова(трещинаИмг)) {
      for (const т of л.трещины ?? []) {
        const w = т.r * 4, h = w * трещинаИмг.naturalHeight / трещинаИмг.naturalWidth;
        ctx.drawImage(трещинаИмг, W * т.x - w / 2, yc + т.dy * LH - h / 2, w, h);
      }
    }
    if (готова(яма)) {
      for (const я of л.ямы ?? []) {
        const w = я.r * 4, h = w * яма.naturalHeight / яма.naturalWidth;
        ctx.drawImage(яма, W * я.x - w / 2, yc + я.dy * LH - h / 2, w, h);
      }
    }
    ctx.restore();
    for (const x of [W * 0.07, W * 0.93]) {
      if (!готова(конус)) { эмодзи(ctx, "🚧", x, yc + LH / 2 - 4, 30); continue; }
      const h = LH * 0.8, w = h * конус.naturalWidth / конус.naturalHeight;
      ctx.drawImage(конус, x - w / 2, yc + LH / 2 - 4 - h, w, h);
    }
  }

  private рисоватьПредмет(ctx: CanvasRenderingContext2D, yc: number, W: number) {
    const p = 0.85 + 0.15 * Math.sin(this.время * 6);
    const cy = yc - 20 + Math.sin(this.время * 4) * 6;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const гл = ctx.createRadialGradient(W / 2, cy, 4, W / 2, cy, 70 * p);
    гл.addColorStop(0, "rgba(255,200,90,0.9)");
    гл.addColorStop(1, "rgba(255,160,40,0)");
    ctx.fillStyle = гл;
    ctx.beginPath(); ctx.arc(W / 2, cy, 70 * p, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    if (готова(таблетка)) {
      const hP = 64, wP = hP * таблетка.naturalWidth / таблетка.naturalHeight;
      ctx.drawImage(таблетка, W / 2 - wP / 2, cy - hP / 2, wP, hP);
    } else {
      эмодзи(ctx, "💊", W / 2, cy + 22, 44);
    }
  }

  private зарядитьБерсерк() {
    if (!this.навыки.has("berserk") || this.берсеркОсталось > 0) return;
    if (++this.дорогДоБерсерка >= ДОРОГ_ДО_БЕРСЕРКА && !this.предмет) { this.дорогДоБерсерка = 0; this.положитьПредмет(); }
  }

  обновитьКонец(dt: number) {
    const было = this.послеКонца;
    this.послеКонца += dt;
    if (this.причина === "crash" && было < УДАР_ЛЕЖИТ_С && this.послеКонца >= УДАР_ЛЕЖИТ_С) this.пылить(8, 1, ОТЛЁТ_ПРИ_УДАРЕ * this.толчокУдара);
    this.обновитьИскры(dt);
    this.обновитьПыль(dt);
  }

  /** Облачко пыли у ног (шаг, падение). сдвиг — от центра экрана по горизонтали. */
  private пылить(сколько: number, сила: number, сдвиг = 0) {
    const S = К.персонажи[this.персонаж].высота * 1.2;
    const ноги = this.позиция * К.мир.высотаПолосы - (S * 0.42 - (ИСХОДНИК.h - ИСХОДНИК.ногиY) * S / ИСХОДНИК.h);
    for (let k = 0; k < сколько; k++) {
      this.пыль.push({ x: this.мирШирина / 2 + сдвиг + случайно(-8, 8), wy: ноги + случайно(-2, 2), vx: случайно(-70, 70) * сила, vy: случайно(10, 50) * сила, r: случайно(2.5, 5), t: 0 });
    }
  }

  private обновитьПыль(dt: number) {
    for (const п of this.пыль) { п.x += п.vx * dt; п.wy += п.vy * dt; п.vx *= 0.9; п.vy *= 0.9; п.r += 12 * dt; п.t += dt; }
    this.пыль = this.пыль.filter((п) => п.t < 0.5);
  }

  /**
   * Поза бабки по состоянию игры: стоит (дышит), шагает (нога меняется каждый шаг), Берсерк (машет тростью),
   * удар и падение (после поражения и в начале воскрешения), подъём (воскрешение).
   */
  private позаБабки(): ПозаБабки {
    const в = this.воскрешение;
    if (в) {
      if (в.фаза === 0) return this.позаУдара(в.t, в.толчок, false); // вбок её уже двигает сдвигВоскрешения
      if (в.фаза <= 2) return позаБ(Б_ПОДЪЁМ);
      return позаБ(Б_ШАГ[1]);
    }
    if (this.закончена) return this.причина === "crash" ? this.позаУдара(this.послеКонца, this.толчокУдара, true) : позаБ(Б_ШАГ[1]);
    if (this.берсеркОсталось > 0) {
      const k = Math.floor(this.время / 0.12) % 2;
      return позаБ(Б_БЕРСЕРК[k], { sy: 1 + 0.03 * Math.sin(this.время * 25) });
    }
    if (this.прыгает) {
      const праваяНога = this.шагов % 2 === 0;
      return позаБ(Б_ШАГ[(праваяНога ? 2 : 0) + (this.t < 0.5 ? 0 : 1)]);
    }
    return позаБ(Б_ШАГ[1], { sy: 1 + 0.015 * Math.sin(this.время * 3) });
  }

  /** Удар машиной: сплющивает, подбрасывает и отбрасывает вбок, потом лежит с отскоком. */
  private позаУдара(t: number, толчок: number, сдвигать: boolean): ПозаБабки {
    const зеркало = толчок < 0;
    const отлёт = отрезок(t, 0.03, УДАР_ЛЕЖИТ_С);
    const dx = сдвигать ? ОТЛЁТ_ПРИ_УДАРЕ * толчок * плавно(отлёт) : 0;
    if (t < УДАР_ЛЕЖИТ_С) {
      const удар = Math.sin(отрезок(t, 0, 0.07) * Math.PI);
      return позаБ(Б_УДАР, { зеркало, dx, подъём: 16 * Math.sin(отлёт * Math.PI), угол: 0.3 * толчок * отлёт, sx: 1 - 0.18 * удар, sy: 1 + 0.08 * удар });
    }
    const отскок = Math.sin(отрезок(t, УДАР_ЛЕЖИТ_С, УДАР_ЛЕЖИТ_С + 0.14) * Math.PI);
    return позаБ(Б_ЛЕЖИТ, { зеркало, dx, подъём: 3 * отскок, sx: 1 + 0.05 * отскок, sy: 1 - 0.07 * отскок });
  }

  /** Проклятье: остывшие трещины (ассет crack.png, подкрашен) и живые лавовые разломы с ветками, пузырями и жаром. */
  private рисоватьЛаву(ctx: CanvasRenderingContext2D, i: number, W: number, yc: number, LH: number) {
    const сл = (n: number) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); };
    const t = this.время;
    ctx.save();
    // остывшие трещины асфальта — ассет, затемнённый под новый асфальт, с тлеющей кромкой
    const тр = готова(трещинаИмг) ? перекрас(трещинаИмг, "#0d0707", 0.9) : null;
    const тлеет = готова(трещинаИмг) ? перекрас(трещинаИмг, "#ff5a1e", 1) : null;
    if (тр && тлеет) for (let k = 0; k < 3; k++) {
      const w = 46 + сл(40 + k) * 46, h = w * трещинаИмг.naturalHeight / трещинаИмг.naturalWidth;
      const x = сл(30 + k) * W, y = yc + (сл(50 + k) - 0.5) * LH * 0.55;
      ctx.save();
      ctx.translate(x, y); if (сл(60 + k) > 0.5) ctx.scale(-1, 1);
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(t * 1.7 + k + i);
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(тлеет, -w * 0.53, -h * 0.56, w * 1.06, h * 1.12);
      ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 0.95;
      ctx.drawImage(тр, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
    // живые разломы: ломаная с ветками, толще в середине; свет течёт вдоль разлома
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const разломов = 1 + Math.floor(сл(9) * 2);
    for (let т = 0; т < разломов; т++) {
      const x0 = сл(т * 7) * W * 0.8, длина = W * (0.25 + сл(т * 7 + 1) * 0.35), y0 = yc + (сл(т * 7 + 2) - 0.5) * LH * 0.5;
      const точки: [number, number][] = [];
      for (let k = 0; k <= 7; k++) точки.push([x0 + (длина * k) / 7, y0 + (сл(т * 7 + k + 3) - 0.5) * LH * 0.3]);
      const ветки: [number, number, number, number][] = [];
      for (let k = 2; k <= 5; k += 3) {
        const [bx, by] = точки[k], вверх = сл(т * 11 + k) > 0.5 ? -1 : 1;
        ветки.push([bx, by, bx + (сл(т * 13 + k) - 0.3) * 22, by + вверх * (6 + сл(т * 17 + k) * 9)]);
      }
      const путь = () => {
        ctx.beginPath();
        точки.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        for (const [a, b, c, d] of ветки) { ctx.moveTo(a, b); ctx.lineTo(c, d); }
      };
      const пульс = 0.7 + 0.3 * Math.sin(t * 2 + т * 2.1 + i);
      // тёмная кромка (выломанный асфальт)
      путь(); ctx.strokeStyle = "rgba(8,3,3,0.85)"; ctx.lineWidth = 7; ctx.stroke();
      ctx.globalCompositeOperation = "lighter";
      путь(); ctx.strokeStyle = `rgba(255,60,10,${(0.22 * пульс).toFixed(3)})`; ctx.lineWidth = 14; ctx.stroke();
      путь(); ctx.strokeStyle = `rgba(255,120,30,${(0.85 * пульс).toFixed(3)})`; ctx.lineWidth = 4; ctx.stroke();
      // бегущий горячий блик вдоль разлома
      const g = ctx.createLinearGradient(x0, 0, x0 + длина, 0);
      const ф = (t * 0.35 + сл(т * 5 + 8)) % 1;
      g.addColorStop(Math.max(0, ф - 0.15), "rgba(255,230,140,0)");
      g.addColorStop(ф, "rgba(255,240,170,0.95)");
      g.addColorStop(Math.min(1, ф + 0.15), "rgba(255,230,140,0)");
      путь(); ctx.strokeStyle = g; ctx.lineWidth = 1.8; ctx.stroke();
      // пузыри лавы: вспухают и лопаются
      for (let k = 0; k < 2; k++) {
        const [bx, by] = точки[1 + Math.floor(сл(т * 19 + k) * 6)];
        const фаза = (t * 0.8 + сл(т * 23 + k) * 3) % 1;
        ctx.fillStyle = `rgba(255,200,90,${(0.8 * (1 - фаза)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(bx, by, 1 + фаза * 3.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.restore();
  }

  /** Проклятье: огонь на крышах машин (клонится против хода, за машиной — дымный след), огонь на кустах, пепел, тьма по краям. */
  private рисоватьПожар(ctx: CanvasRenderingContext2D, огни: Огонь[], W: number, H: number) {
    const t = this.время;
    ctx.save();
    // дым: у машин — шлейф назад по ходу, у деревьев — вверх
    for (const о of огни) for (let d = 0; d < 6; d++) {
      const ф = (t * 1.1 + d / 6 + о.k * 0.37) % 1;
      if (о.ход) {
        ctx.globalAlpha = 0.55 * (1 - ф);
        ctx.fillStyle = "#120d0e";
        ctx.beginPath();
        ctx.arc(о.x - о.ход * (6 + ф * о.r * 5), о.y - о.r * 0.5 - ф * о.r * 0.9 + Math.sin(о.k + d) * 2, о.r * (0.28 + ф * 0.75), 0, Math.PI * 2);
        ctx.fill();
      } else if (d < 3) {
        ctx.globalAlpha = 0.28 * (1 - ф);
        ctx.fillStyle = "#1a1214";
        ctx.beginPath(); ctx.arc(о.x + Math.sin(о.k + d * 2 + t) * 5, о.y - о.r * 0.6 - ф * о.r * 2.2, о.r * (0.3 + ф * 0.5), 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "lighter";
    for (const о of огни) {
      const наклон = о.ход ? -о.ход * 0.75 : 0; // язык пламени уносит назад по ходу машины
      const языков = о.ход ? 5 : 4;
      for (let k = 0; k < языков; k++) {
        const bx = о.x + (k - (языков - 1) / 2) * о.r * 0.26;
        const h = о.r * (0.7 + 0.5 * Math.abs(Math.sin(t * 9 + о.k + k * 1.9))) * (k === 0 || k === языков - 1 ? 0.7 : 1);
        const w = о.r * 0.22;
        const вершинаX = bx + наклон * h + Math.sin(t * 13 + k + о.k) * w * 0.5;
        ctx.beginPath();
        ctx.moveTo(bx - w, о.y);
        ctx.quadraticCurveTo(bx - w * 1.1 + наклон * h * 0.35, о.y - h * 0.55, вершинаX, о.y - h);
        ctx.quadraticCurveTo(bx + w * 1.1 + наклон * h * 0.35, о.y - h * 0.55, bx + w, о.y);
        ctx.closePath();
        ctx.fillStyle = k % 2 ? "rgba(255,110,25,0.6)" : "rgba(255,190,60,0.55)";
        ctx.fill();
      }
      // белое ядро у основания
      ctx.fillStyle = "rgba(255,235,170,0.35)";
      ctx.beginPath(); ctx.ellipse(о.x, о.y - о.r * 0.08, о.r * 0.45, о.r * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      const гл = ctx.createRadialGradient(о.x, о.y - о.r * 0.3, 0, о.x, о.y - о.r * 0.3, о.r * 1.7);
      гл.addColorStop(0, "rgba(255,110,30,0.16)"); гл.addColorStop(1, "rgba(255,60,10,0)");
      ctx.fillStyle = гл; ctx.beginPath(); ctx.arc(о.x, о.y - о.r * 0.3, о.r * 1.7, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    // пепел и искры
    for (let k = 0; k < ПРОКЛЯТЫЕ.babka.пепел; k++) {
      const x = (k * 97.3 + t * (12 + (k % 5) * 6) + Math.sin(t + k) * 14) % W;
      const y = (k * 53.7 + t * (26 + (k % 4) * 12)) % H;
      const искра = k % 4 === 0;
      ctx.globalAlpha = искра ? 0.55 + 0.4 * Math.sin(t * 6 + k) : 0.5;
      ctx.fillStyle = искра ? "#ff8a3a" : "#8a8084";
      ctx.fillRect(x, y, искра ? 2 : 2.5, искра ? 2 : 2.5);
    }
    ctx.globalAlpha = 1;
    const виньетка = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    виньетка.addColorStop(0, "rgba(40,0,0,0)"); виньетка.addColorStop(1, "rgba(50,4,2,0.6)");
    ctx.fillStyle = виньетка; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  рисовать(ctx: CanvasRenderingContext2D, фаза: ФазаБабки) {
    const W = this.мирШирина, H = this.мирВысота, LH = К.мир.высотаПолосы;
    const якорь = H * К.мир.якорьЭкрана;
    const y = (i: number) => якорь - (i - this.позиция) * LH;
    const п = К.персонажи[this.персонаж];
    const вт = this.врагТип();
    const iМакс = Math.ceil(this.позиция + якорь / LH) + ЗАПАС_ПОЛОС;
    const iМин = Math.floor(this.позиция - (H - якорь) / LH) - ЗАПАС_ПОЛОС;

    const отУдара = this.закончена && this.причина === "crash" ? this.послеКонца : this.воскрешение?.фаза === 0 ? this.воскрешение.t : 999;
    if (отУдара < ТРЯСКА_С) {
      // Тряска при ударе (экран заново ставит матрицу каждый кадр, restore не нужен)
      const сила = 6 * (1 - отУдара / ТРЯСКА_С);
      ctx.translate(Math.sin(отУдара * 90) * сила, Math.cos(отУдара * 70) * сила * 0.6);
    }

    const пр = this.проклятье;
    const огни: Огонь[] = []; // проклятье: где горит (рисуем поверх всего)
    ctx.fillStyle = пр ? "#2b2224" : "#727176";
    ctx.fillRect(-10, -10, W + 20, H + 20);

    for (let i = iМакс; i >= iМин; i--) {
      const л = this.полосы.get(i);
      if (!л?.дорога) continue;
      const yc = y(i);
      ctx.fillStyle = пр ? (i % 2 ? "#2b2224" : "#332a2b") : i % 2 ? "#727176" : "#7D7C80";
      ctx.fillRect(0, yc - LH / 2, W, LH);
      if (пр) this.рисоватьЛаву(ctx, i, W, yc, LH);
      if (л.закрыта) this.рисоватьРемонт(ctx, л, W, yc, LH);
      if (this.полосы.get(i + 1)?.дорога) {
        ctx.strokeStyle = пр ? "rgba(255,130,60,0.55)" : "#ffffff"; ctx.lineWidth = 3; ctx.setLineDash([18, 18]);
        ctx.beginPath(); ctx.moveTo(0, yc - LH / 2); ctx.lineTo(W, yc - LH / 2); ctx.stroke(); ctx.setLineDash([]);
      }
    }

    for (let i = iМакс; i >= iМин; i--) {
      const л = this.полосы.get(i);
      if (л?.дорога) continue;
      const yc = y(i);
      if (готова(островИмг)) {
        const высотаОстрова = W * островИмг.naturalHeight / островИмг.naturalWidth;
        ctx.drawImage(островИмг, 0, yc - высотаОстрова / 2, W, высотаОстрова);
        if (пр) {
          // выжженная трава
          ctx.save(); ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = "#6a3224";
          ctx.fillRect(0, yc - высотаОстрова / 2, W, высотаОстрова); ctx.restore();
        }
      } else {
        ctx.fillStyle = i % 2 ? "#4caf50" : "#43a047";
        ctx.fillRect(0, yc - LH / 2, W, LH);
      }
    }

    const рисоватьГероя = (сТенью = true) => {
      const px = W / 2 + this.сдвигВоскрешения();
      const дуга = this.прыгает ? Math.sin(this.t * Math.PI) * 10 : 0;
      const размерП = п.высота * 1.2;
      const низ = y(this.позиция) + размерП * 0.42 - дуга;
      const поза = this.позаБабки();
      const кадр = КАДРЫ_БАБКИ[поза.кадр];
      if (готова(кадр)) {
        // Один пиксель кадра = один пиксель исходного спрайта: фигура того же размера, что и раньше
        const пкс = размерП / ИСХОДНИК.h;
        const земля = y(this.позиция) + размерП * 0.42;
        const корпусX = px - (ИСХОДНИК.w / 2 - ИСХОДНИК.корпусX) * пкс + поза.dx;
        const корпусY = низ - размерП + ИСХОДНИК.корпусY * пкс - поза.подъём;
        // Тень на земле: при подъёме меньше и бледнее
        const высота = дуга + поза.подъём;
        const лёжа = поза.кадр === Б_ЛЕЖИТ;
        const тень = Math.max(0.4, 1 - высота / 40);
        if (сТенью) {
          ctx.save();
          ctx.globalAlpha *= 0.32 * тень;
          ctx.fillStyle = "#1a120c";
          ctx.beginPath();
          ctx.ellipse(корпусX, земля - (ИСХОДНИК.h - ИСХОДНИК.ногиY) * пкс - (лёжа ? 12 * пкс : 0), (лёжа ? 22 : 13) * пкс * тень, (лёжа ? 12 : 5) * пкс * тень, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.save();
        ctx.translate(корпусX, корпусY);
        if (поза.угол) ctx.rotate(поза.угол);
        ctx.scale(поза.sx * (поза.зеркало ? -1 : 1), поза.sy);
        ctx.drawImage(кадр, -ОПОРА_КАДРА.x * пкс, -ОПОРА_КАДРА.y * пкс, ХОЛСТ_КАДРА * пкс, ХОЛСТ_КАДРА * пкс);
        ctx.restore();
        if (лёжа && (this.закончена || this.воскрешение)) {
          // Звёздочки кружат над головой
          const гх = корпусX + (ГОЛОВА_ЛЁЖА.x - ОПОРА_КАДРА.x) * пкс * (поза.зеркало ? -1 : 1);
          const гу = корпусY + (ГОЛОВА_ЛЁЖА.y - ОПОРА_КАДРА.y) * пкс;
          for (let k = 0; k < 3; k++) {
            const у = (this.закончена ? this.послеКонца : this.воскрешение!.t) * 7 + k * ((Math.PI * 2) / 3);
            эмодзи(ctx, "⭐", гх + Math.cos(у) * 11, гу + Math.sin(у) * 4, 9);
          }
        }
      } else if (готова(бабкаИмг)) {
        const ширина = размерП * бабкаИмг.naturalWidth / бабкаИмг.naturalHeight;
        ctx.drawImage(бабкаИмг, px - ширина / 2, низ - размерП, ширина, размерП);
      } else {
        эмодзи(ctx, п.эмодзи, px, низ, размерП);
      }
    };

    const рисоватьМашину = (в: Враг, зеркало: boolean, yc: number) => {
      const карт = МАШИНЫ[в.вид];
      if (!готова(карт)) return;
      const ш = вт.ширина, вы = ш * карт.naturalHeight / карт.naturalWidth;
      ctx.save();
      ctx.translate(в.x, yc);
      if (зеркало) ctx.scale(-1, 1);
      ctx.drawImage(пр ? перекрас(карт, "#140908", 0.8) : карт, -ш / 2, -вы / 2, ш, вы);
      ctx.restore();
      // огонь на крыше (середина машины), клонится против хода
      if (пр) огни.push({ x: в.x, y: yc + вы * 0.08, r: вы * 0.5, k: (в.s ?? в.вид) * 9.7, ход: зеркало ? -1 : 1 });
    };

    const рисоватьДерево = (д: { x: number; вид: number }, yc: number) => {
      const img = ДЕРЕВЬЯ[д.вид];
      if (!готова(img)) return;
      const высота = ДЕРЕВЬЯ_ВЫСОТА[д.вид];
      const ширина = высота * img.naturalWidth / img.naturalHeight;
      ctx.drawImage(пр ? перекрас(img, "#140806", 0.72) : img, д.x - ширина / 2, yc + 14 - высота, ширина, высота);
      if (пр) огни.push({ x: д.x, y: yc + 14 - высота * 0.45, r: ширина * 0.42, k: д.вид * 13 + д.x * 0.37, ход: 0 });
    };

    for (const п of this.пыль) {
      ctx.save();
      ctx.globalAlpha = 0.4 * (1 - п.t / 0.5);
      ctx.fillStyle = "#d9d4cc";
      ctx.beginPath(); ctx.arc(п.x, якорь - п.wy + this.позиция * LH, п.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    for (let i = iМакс; i >= iМин; i--) {
      const л = this.полосы.get(i);
      const yc = y(i);
      if (Math.floor(this.позиция) === i && !(this.воскрешение && this.воскрешение.фаза >= 1)) рисоватьГероя();
      if (!л) continue;
      if (л.дорога) {
        for (const в of л.враги) рисоватьМашину(в, л.направление === -1, yc);
      } else {
        for (const д of л.деревья) рисоватьДерево(д, yc);
      }
    }
    for (const f of this.отброшенные) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - f.t / 0.8);
      рисоватьМашину({ x: f.x, вид: f.вид }, f.зеркало, y(f.полоса) + f.dy);
      ctx.restore();
    }
    if (this.предмет) this.рисоватьПредмет(ctx, y(this.предмет.полоса), W);
    if (пр) this.рисоватьПожар(ctx, огни, W, H);

    const hH = К.персонажи[this.персонаж].высота * 1.2;
    const cx = W / 2;
    const cy = y(this.позиция) + hH * (0.42 - 0.5) - (this.прыгает ? Math.sin(this.t * Math.PI) * 10 : 0);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    if (this.берсеркОсталось > 0) {
      const пульс = 0.85 + 0.15 * Math.sin(this.время * 12);
      const огонь = ctx.createRadialGradient(cx, cy, 10, cx, cy, 78);
      // В центре почти прозрачно, чтобы было видно позу бабки с тростью; огонь — кольцом вокруг
      огонь.addColorStop(0, `rgba(255,140,40,${(0.1 * пульс).toFixed(3)})`);
      огонь.addColorStop(0.4, `rgba(255,120,30,${(0.4 * пульс).toFixed(3)})`);
      огонь.addColorStop(0.7, `rgba(255,80,20,${(0.25 * пульс).toFixed(3)})`);
      огонь.addColorStop(1, "rgba(255,60,0,0)");
      ctx.fillStyle = огонь;
      ctx.beginPath(); ctx.arc(cx, cy, 78, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 56, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (this.берсеркОсталось / БЕРСЕРК_СЕК));
      ctx.lineWidth = 4; ctx.strokeStyle = "rgba(255,210,120,0.95)"; ctx.stroke();
    }
    if (this.берсеркОсталось > 0) this.рисоватьПламя(ctx, cx, cy);
    this.рисоватьИскры(ctx, якорь);
    if (this.берсеркОсталось > 0 && !this.воскрешение) {
      // Бабка поверх огня: видно позу с тростью, пламя — вокруг
      ctx.globalCompositeOperation = "source-over";
      рисоватьГероя(false);
      ctx.globalCompositeOperation = "lighter";
    }
    if (this.вспышкаT < ВСПЫШКА_ВОСКРЕШЕНИЯ_СЕК) {
      const p = this.вспышкаT / ВСПЫШКА_ВОСКРЕШЕНИЯ_СЕК;
      const r = 40 + 90 * p;
      const вспышка = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      вспышка.addColorStop(0, `rgba(255,230,120,${(0.95 * (1 - p)).toFixed(3)})`);
      вспышка.addColorStop(1, "rgba(255,200,60,0)");
      ctx.fillStyle = вспышка;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    if (this.столкновение) {
      const sy = y(this.столкновение.y);
      const t = Math.min(отУдара, 999);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t / 0.5);
      эмодзи(ctx, "💥", this.столкновение.x, sy + 20, 40 + 22 * Math.min(1, t / 0.15));
      ctx.restore();
      ctx.fillStyle = `rgba(255,0,0,${Math.max(0, 0.35 - this.послеКонца * 0.4)})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (this.воскрешение) {
      const s = this.серостьВоскрешения();
      if (s > 0) {
        ctx.save(); ctx.globalCompositeOperation = "saturation"; ctx.globalAlpha = s;
        ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, W, H); ctx.restore();
      }
      if (this.воскрешение.фаза >= 1) {
        const k = this.масштабВоскрешения();
        const п2 = К.персонажи[this.персонаж];
        const вс = п2.высота * 1.2;
        const ст = y(this.позиция) + вс * 0.42;
        const гц = ст - вс / 2;
        ctx.save();
        ctx.globalAlpha = this.воскрешение.фаза === 3 ? 1 - Math.min(1, this.воскрешение.t / ФАЗЫ_ВОСКРЕШЕНИЯ[3]) : 1;
        const сд = this.сдвигВоскрешения();
        const гл = ctx.createRadialGradient(W / 2 + сд, гц, 10, W / 2 + сд, гц, вс * k);
        гл.addColorStop(0, "rgba(255,225,120,0.9)");
        гл.addColorStop(1, "rgba(255,190,40,0)");
        ctx.fillStyle = гл;
        ctx.beginPath(); ctx.arc(W / 2 + сд, гц, вс * k, 0, Math.PI * 2); ctx.fill();
        ctx.translate(W / 2, ст); ctx.scale(k, k); ctx.translate(-W / 2, -ст);
        рисоватьГероя();
        ctx.restore();
      }
    }
    // Счёт и время
    if (фаза !== "menu") {
      const y0 = 12 + this.safeTopCss / this.масштаб;
      ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 4;
      ctx.fillStyle = "#fff"; ctx.font = "bold 20px sans-serif"; ctx.textBaseline = "top";
      // Счёт по центру: слева сверху кнопка «Выйти»
      ctx.textAlign = "center"; ctx.fillText(Т.игры.бабка.худ.дорог(this.дорог), W / 2, y0);
      if (this.лимит > 0) { ctx.textAlign = "right"; ctx.fillText(Т.игры.бабка.худ.время(Math.ceil(this.осталось)), W - 14, y0); }
      if (фаза === "playing" && this.дорог === 0 && !this.закончена) {
        ctx.textAlign = "center"; ctx.font = "bold 18px sans-serif";
        ctx.fillText(Т.игры.бабка.худ.подсказкаШаг, W / 2, H * 0.9);
      }
      ctx.shadowBlur = 0;
    }
  }
}

/** Награда: сумма по дорогам (старт + прирост × (k−1)), × режим, × персонаж, × бонус «Повышение ЗП». */
export function посчитатьНаградуБабки(дорог: number, режим: РежимБабки, персонаж: КлючПерсонажа, уровеньЗП: number) {
  const сумма = дорог * К.награда.старт + (К.награда.прирост * дорог * (дорог - 1)) / 2;
  const режимМнож = режим === "zen" ? К.дзенМножитель : 1;
  const персМнож = К.персонажи[персонаж].множительНаграды;
  const бонусПроц = бонусЗарплатыПроц({ salary_level: уровеньЗП });
  return { сумма, режимМнож, персМнож, бонусПроц, итого: Math.floor(сумма * режимМнож * персМнож * (1 + бонусПроц / 100) + 1e-9) };
}
