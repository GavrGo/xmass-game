// «Лут казны» (в коде — starfall) — розыгрыш «Рождественской казны» (событие treasury). Логика — game/starfall.ts,
// казна и попытки — lib/treasury.ts (сервер списывает попытку на старте и сам начисляет фишки).
// Числа — ЗВЕЗДОПАД в config.ts, тексты — Т.ивенты.казна. Падают символы слота: фишка, коробка фишек, бомба.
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
type Картинки = Record<ВидПредмета, HTMLImageElement>;

const ВИДЫ: ВидПредмета[] = ["chip", "bag", "coal"];
const путьПредмета = (вид: ВидПредмета) => "/" + путьКартинкиСимвола(ЗВЕЗДОПАД.символы[вид]);
/** Размер картинки предмета относительно радиуса (коробка и бомба крупнее фишки). */
const МАСШТАБ: Record<ВидПредмета, number> = { chip: 2.1, bag: 2.5, coal: 2.4 };

// Картинки грузим и декодируем заранее, один раз: раньше предметы падали чёрными, пока картинка не загрузилась
let обещаниеКартинок: Promise<Картинки> | null = null;
function загрузитьКартинки(): Promise<Картинки> {
  if (!обещаниеКартинок) {
    обещаниеКартинок = Promise.all(ВИДЫ.map(async (вид) => {
      const img = new Image();
      img.src = путьПредмета(вид);
      try { await img.decode(); } catch { /* нет файла — нарисуем заглушку */ }
      return [вид, img] as const;
    })).then((пары) => Object.fromEntries(пары) as Картинки);
  }
  return обещаниеКартинок;
}

/** Небо: градиент и три слоя размытых облаков с разной скоростью — глубина, не отвлекает от предметов. */
function Небо() {
  return (
    <div className="loot-sky pointer-events-none absolute inset-0">
      <div className="loot-stars" />
      <div className="loot-clouds loot-clouds-far" />
      <div className="loot-clouds loot-clouds-mid" />
      <div className="loot-clouds loot-clouds-near" />
      <div className="loot-vignette" />
    </div>
  );
}

/** Строка правил с иконкой символа слота. */
function Правило({ виды, текст }: { виды: ВидПредмета[]; текст: string }) {
  return (
    <li className="flex items-center gap-2">
      <span className="flex shrink-0 gap-0.5">
        {виды.map((в) => <img key={в} src={путьПредмета(в)} alt="" className="h-7 w-7 object-contain" draggable={false} />)}
      </span>
      <span>{текст}</span>
    </li>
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
  const забрано = казна.попытки.reduce((а, п) => а + п.chips, 0);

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

    const размер = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      к.width = к.clientWidth * dpr; к.height = к.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    размер();
    window.addEventListener("resize", размер);

    const предмет = (вид: ВидПредмета, x: number, y: number, р: number, угол: number) => {
      const img = картинки[вид];
      const s = р * МАСШТАБ[вид];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(угол);
      if (вид === "coal") {
        // тёмная бомба теряется на небе — красный ореол, чтобы сразу было видно опасность
        const г = ctx.createRadialGradient(0, 0, s * 0.2, 0, 0, s * 0.72);
        г.addColorStop(0, "rgba(255,70,40,.55)"); г.addColorStop(1, "rgba(255,70,40,0)");
        ctx.fillStyle = г; ctx.beginPath(); ctx.arc(0, 0, s * 0.72, 0, 7); ctx.fill();
      }
      if (img.naturalWidth) ctx.drawImage(img, -s / 2, -s / 2, s, s);
      else { ctx.fillStyle = вид === "coal" ? "#333" : "#FFD000"; ctx.beginPath(); ctx.arc(0, 0, р, 0, 7); ctx.fill(); }
      ctx.restore();
    };

    const рисоватьКорзину = (cx: number, верх: number, шир: number, р: number, t: number) => {
      const rimH = шир * 0.2, низ = шир * 0.5, нш = шир * 0.37;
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

      // задний край обода и тёмное нутро
      ctx.lineWidth = Math.max(3, шир * 0.035);
      ctx.strokeStyle = "#8a5a12";
      ctx.beginPath(); ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, Math.PI, Math.PI * 2); ctx.stroke();
      const нутро = ctx.createLinearGradient(0, -rimH / 2, 0, rimH / 2);
      нутро.addColorStop(0, "#1f1005"); нутро.addColorStop(1, "#4a2a10");
      ctx.fillStyle = нутро;
      ctx.beginPath(); ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, 0, Math.PI * 2); ctx.fill();
      if (корз.вспышка > 0.01) {
        ctx.fillStyle = `rgba(${корз.цвет},${0.7 * корз.вспышка})`;
        ctx.fill();
      }

      // пойманное проваливается внутрь (видно только в горловине)
      ctx.save();
      ctx.beginPath(); ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, 0, Math.PI * 2); ctx.clip();
      for (const в of внутри) {
        const k = (t - в.t) / 0.28;
        ctx.globalAlpha = 1 - k;
        предмет(в.вид, в.dx, -р * 0.6 + k * р * 2.2, р * (1 - k * 0.3), 0);
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // плетёный корпус
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, 0, Math.PI);
      ctx.lineTo(-нш, низ);
      ctx.quadraticCurveTo(0, низ + rimH * 0.7, нш, низ);
      ctx.closePath();
      const тело = ctx.createLinearGradient(0, 0, 0, низ);
      тело.addColorStop(0, "#d39450"); тело.addColorStop(1, "#6e401a");
      ctx.fillStyle = тело;
      ctx.fill();
      ctx.clip();
      // ряды плетения: изогнутые полосы, через одну светлее
      const рядов = 5, шагРяда = низ / рядов;
      ctx.lineWidth = шагРяда * 0.62;
      for (let i = 0; i < рядов; i++) {
        const y = rimH * 0.25 + i * шагРяда + шагРяда / 2;
        ctx.strokeStyle = i % 2 ? "rgba(60,28,8,.28)" : "rgba(255,225,170,.16)";
        ctx.beginPath(); ctx.moveTo(-шир / 2, y); ctx.quadraticCurveTo(0, y + rimH * 0.55, шир / 2, y); ctx.stroke();
      }
      // прутья
      ctx.lineWidth = Math.max(1.5, шир * 0.014);
      ctx.strokeStyle = "rgba(70,34,10,.5)";
      for (let j = -3; j <= 3; j++) {
        const x = (j * шир) / 7.2;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x * 0.76, низ + rimH * 0.5); ctx.stroke();
      }
      // объём: свет слева, тень справа
      const объём = ctx.createLinearGradient(-шир / 2, 0, шир / 2, 0);
      объём.addColorStop(0, "rgba(255,240,210,.22)"); объём.addColorStop(0.45, "rgba(255,255,255,0)"); объём.addColorStop(1, "rgba(0,0,0,.35)");
      ctx.fillStyle = объём;
      ctx.fillRect(-шир / 2, 0, шир, низ + rimH);
      ctx.restore();

      // эмблема казны — фишка на боку корзины
      const эмб = шир * 0.24;
      if (картинки.chip.naturalWidth) ctx.drawImage(картинки.chip, -эмб / 2, низ * 0.42 - эмб / 2 + rimH * 0.15, эмб, эмб);

      // передний обод — золотой
      const обод = ctx.createLinearGradient(0, -rimH / 2, 0, rimH / 2 + 4);
      обод.addColorStop(0, "#FFF1A8"); обод.addColorStop(0.5, "#F2B51C"); обод.addColorStop(1, "#9A6206");
      ctx.lineWidth = Math.max(5, шир * 0.06);
      ctx.lineCap = "round";
      ctx.strokeStyle = обод;
      ctx.beginPath(); ctx.ellipse(0, 0, шир / 2, rimH / 2, 0, 0, Math.PI); ctx.stroke();
      if (корз.вспышка > 0.01) {
        ctx.strokeStyle = `rgba(255,255,255,${0.85 * корз.вспышка})`;
        ctx.lineWidth = Math.max(2, шир * 0.025);
        ctx.stroke();
      }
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
      const шир = ЗВЕЗДОПАД.ширинаЛовца * W;
      рисоватьКорзину(ловец.current * W, ЛИНИЯ_ЛОВЦА * H, шир, р, с.t);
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
        <div className="pointer-events-none absolute right-3 z-40 text-right drop-shadow-[0_2px_4px_rgba(0,0,0,.5)]" style={{ top: top + 10 }}>
          <div className="text-[22px] font-black text-yellow-300 tabular-nums">{проц(hud.процент)}%</div>
          <div className="flex items-center justify-end gap-1 text-xs font-bold text-white/90 tabular-nums">
            {ч((банк * hud.процент) / 100)} <Иконка имя="фишки" размер={14} />
          </div>
          <div className="mt-1 text-xs text-white/75">{ТЗ.жизни}: {"●".repeat(hud.жизни)}<span className="text-white/25">{"●".repeat(ЗВЕЗДОПАД.жизней - hud.жизни)}</span></div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#16245a] p-5">
      <Небо />
      <div className="relative w-full max-w-sm rounded-3xl bg-[#0b1433]/75 p-5 text-center ring-1 ring-yellow-300/25 backdrop-blur-sm">
        <img src={путьПредмета("bag")} alt="" className="mx-auto h-14 w-14 object-contain" draggable={false} />
        <h1 className="mt-1 text-2xl font-black text-yellow-200">{фаза === "итог" ? ТЗ.итог : ТЗ.название}</h1>

        {фаза === "итог" ? (
          итог === null ? <p className="mt-3 text-sm text-white/60">…</p>
          : итог.ok ? (
            <>
              <p className="mt-3 text-sm text-white/80">{ТЗ.забрали(проц(итог.percent ?? 0))}</p>
              <div className="mt-1 flex items-center justify-center gap-1 text-3xl font-black text-yellow-300">+{ч(итог.chips ?? 0)} <Иконка имя="фишки" размер={28} /></div>
              {итог.test && <p className="mt-1 text-xs text-white/50">{ТЗ.тест}</p>}
            </>
          ) : <p className="mt-3 text-sm text-red-300">{ТЗ.ошибка(итог.reason ?? "")}</p>
        ) : (
          <>
            <ul className="mt-3 space-y-1.5 text-left text-sm text-white/85">
              <li className="flex items-center gap-2"><span className="w-7 shrink-0 text-center text-xl">👆</span><span>{ТЗ.правилоВести}</span></li>
              <Правило виды={["chip", "bag"]} текст={ТЗ.правилоЛовить} />
              <Правило виды={["coal"]} текст={ТЗ.правилоБомба} />
            </ul>
            <p className="mt-3 rounded-xl bg-red-500/15 px-3 py-2 text-sm font-extrabold text-red-400 ring-1 ring-red-400/50">{ТЗ.попыткиВсего(ЗВЕЗДОПАД.попыток)}</p>
          </>
        )}

        <div className="mt-4 rounded-2xl bg-white/5 p-3">
          <div className="text-xs text-white/55">{ТК.наКону}</div>
          <div className="flex items-center justify-center gap-1 text-2xl font-black text-yellow-200">
            {казна.банк === null ? (казна.загружено ? "—" : "…") : ч(банк)} <Иконка имя="фишки" размер={22} />
          </div>
          <div className="mt-1 text-xs text-white/55">{ТК.попыток(осталось, ЗВЕЗДОПАД.попыток)}</div>
          {забрано > 0 && <div className="mt-1 text-xs text-white/55">{ТК.выЗабрали} {ч(забрано)}</div>}
        </div>
        {фаза === "старт" && <p className="mt-2 text-[11px] text-white/50">{ТЗ.подсказка}</p>}
        {казна.загружено && казна.банк === null && <p className="mt-2 text-xs text-red-300">{ТЗ.нетМиграции}</p>}
        {!идёт && <p className="mt-2 text-xs text-white/50">{ТЗ.закрыто}</p>}
        {ошибка && <p className="mt-2 text-xs text-red-300">{ошибка}</p>}

        <div className="mt-4 flex gap-2">
          <button onClick={() => navigate(-1)} className="flex-1 rounded-2xl bg-white/10 py-3 text-sm font-bold">{ТЗ.выйти}</button>
          <button disabled={!картинки || занят || (фаза === "итог" && итог === null) || (казна.загружено && осталось === 0)} onClick={начать}
            className="flex-[2] rounded-2xl bg-yellow-400 py-3 text-sm font-black text-black disabled:opacity-40">
            {!картинки ? ТЗ.загрузка : фаза === "итог" ? ТК.ещёПопытка : ТК.играть}
          </button>
        </div>
      </div>
    </div>
  );
}
