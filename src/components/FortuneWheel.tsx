import { useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "../store/UserContext";
import type { Изменение } from "../store/UserContext";
import { КОЛЕСО, ВалютаКолеса } from "../config";
import { Т } from "../texts";
import { стат, статМакс } from "../lib/stats";
import { Иконка } from "./Icon";
import { useАссеты } from "../lib/assets";
import { естьАртефакт } from "../game/artifacts";
import { Колесо, ЛегендаКолеса, Череп } from "./WheelParts";
import type { Сектор } from "../game/wheel";
import { звук } from "../lib/sound";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { меньшеДвижения, трясти, хаптикСерия, useСчётчик } from "../lib/juice";
import Fireworks from "./Fireworks";
import { послеДолга, useНабег, множительЧерепов, добавитьПрогресс } from "../lib/merchant";
import { собратьСектора, выбратьСектор, новыйПоворот, выплата, уголДиска, границПройдено, секторПриУгле } from "../game/wheel";
import { журнал } from "../lib/activity";
import ПолеЧисла from "./NumberInput";

const ВАЛЮТЫ: { ключ: ВалютаКолеса; иконка: "фишки" | "билеты" | "хэпэшки" }[] = [
  { ключ: "chips", иконка: "фишки" },
  { ключ: "tickets", иконка: "билеты" },
  { ключ: "hearts", иконка: "хэпэшки" },
];

const пауза = (мс: number) => new Promise<void>((r) => setTimeout(r, мс));

function цветСектора(с: Сектор): string {
  if (с.золотой) return "#FFC83A";
  if (с.множитель === 0) return КОЛЕСО.цветЧерепа;
  return КОЛЕСО.цветаСекторов[String(с.множитель)] ?? "#666";
}

function силаСвечения(м: number): number {
  if (м >= 100) return 1;
  if (м >= 10) return 0.8;
  if (м >= 5) return 0.6;
  if (м >= 3) return 0.4;
  return 0;
}

/** Сила выигрыша: 1 — x1, 2 — x3, 3 — x5, 4 — x10, 5 — x100 (джекпот). */
function уровеньВыигрыша(с: Сектор): number {
  if (с.золотой || с.множитель >= 100) return 5;
  if (с.множитель >= 10) return 4;
  if (с.множитель >= 5) return 3;
  if (с.множитель >= 3) return 2;
  return 1;
}

/** Капли света сверху вниз. разово — один «ливень» при крупном выигрыше (вместо бесконечного фона). */
function ЧастицыКолеса({ цвет, свет, сколько = 16, разово = false }: { цвет: string; свет: string; сколько?: number; разово?: boolean }) {
  const частицы = useMemo(() => Array.from({ length: сколько }, () => ({
    left: 6 + Math.random() * 88, size: 2 + Math.random() * 3,
    dur: разово ? 1.4 + Math.random() * 1.2 : 5 + Math.random() * 4,
    delay: разово ? Math.random() * 1.2 : -Math.random() * 9,
  })), [сколько, разово]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {частицы.map((p, i) => (
        <span key={i} className={разово ? "wheel-rain wheel-rain-once" : "wheel-rain"} style={{ left: `${p.left}%`, width: p.size, height: p.size, ["--dur" as any]: `${p.dur}s`, ["--delay" as any]: `${p.delay}s`, ["--fill" as any]: цвет, ["--glow" as any]: свет }} />
      ))}
    </div>
  );
}

/** Взрыв искр и кольцо в точке под стрелкой. Чем выше уровень — тем больше и шире. */
function ВзрывУСтрелки({ уровень, цвет }: { уровень: number; цвет: string }) {
  const искры = useMemo(() => {
    const n = 8 + уровень * 6;
    return Array.from({ length: n }, (_, i) => {
      const угол = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const р = 40 + уровень * 18 + Math.random() * 40;
      return { dx: Math.cos(угол) * р, dy: Math.sin(угол) * р };
    });
  }, [уровень]);
  return (
    <div className="pointer-events-none absolute left-1/2 z-30" style={{ top: "calc(100% - 11vw)" }}>
      <span className="duel-impact-ring" style={{ ["--c" as any]: цвет, width: 60 + уровень * 24, height: 60 + уровень * 24 }} />
      {уровень >= 4 && <span className="duel-impact-ring" style={{ ["--c" as any]: "#fff", ["--d" as any]: ".12s", width: 120, height: 120 }} />}
      {искры.map((и, i) => (
        <span key={i} className="duel-spark-burst" style={{ ["--dx" as any]: `${и.dx}px`, ["--dy" as any]: `${и.dy}px`, ["--c" as any]: цвет }} />
      ))}
    </div>
  );
}

/** Монеты выбранной валюты вылетают из-под стрелки и падают. */
function Монеты({ сколько, иконка }: { сколько: number; иконка: "фишки" | "билеты" | "хэпэшки" }) {
  const монеты = useMemo(() => Array.from({ length: сколько }, () => ({
    dx: (Math.random() * 2 - 1) * 150, dy: -(90 + Math.random() * 150), rot: (Math.random() * 2 - 1) * 540, d: Math.random() * 0.25,
  })), [сколько]);
  return (
    <div className="pointer-events-none absolute left-1/2 z-30" style={{ top: "calc(100% - 11vw)" }}>
      {монеты.map((м, i) => (
        <span key={i} className="wheel-coin" style={{ ["--dx" as any]: `${м.dx}px`, ["--dy" as any]: `${м.dy}px`, ["--rot" as any]: `${м.rot}deg`, ["--d" as any]: `${м.d}s` }}>
          <Иконка имя={иконка} размер={26} />
        </span>
      ))}
    </div>
  );
}

/** Пепел сгоревшей ставки: серые хлопья поднимаются от строки результата. */
function Пепел() {
  const хлопья = useMemo(() => Array.from({ length: 16 }, () => ({
    left: 20 + Math.random() * 60, dx: (Math.random() * 2 - 1) * 30, size: 2 + Math.random() * 3, d: Math.random() * 0.6, dur: 1.2 + Math.random() * 0.8,
  })), []);
  return (
    <div className="pointer-events-none absolute inset-0">
      {хлопья.map((х, i) => (
        <span key={i} className="wheel-ash" style={{ left: `${х.left}%`, width: х.size, height: х.size, ["--dx" as any]: `${х.dx}px`, ["--d" as any]: `${х.d}s`, ["--dur" as any]: `${х.dur}s` }} />
      ))}
    </div>
  );
}

type Результат = { вид: "выигрыш" | "частично" | "проигрыш"; множитель: number; ставка: number; получено: number; ключ: number };
/** Что празднуем после остановки: уровень −1 — череп, 0 — частично, 1…5 — выигрыш по силе. */
type Праздник = { уровень: number; ключ: number; цвет: string };

// Колесо фортуны: попап поверх всего экрана.
export default function КолесоФортуны({ onЗакрыть }: { onЗакрыть: () => void }) {
  const { user, change } = useUser();
  useАссеты();
  const указатель = useRef<HTMLDivElement>(null);
  const дискRef = useRef<HTMLDivElement>(null);
  const шлейфRef = useRef<HTMLDivElement>(null);
  const корень = useRef<HTMLDivElement>(null);
  const колесоRef = useRef<HTMLDivElement>(null);
  const живо = useRef(true);
  useEffect(() => () => { живо.current = false; }, []);
  const [валюта, setВалюта] = useState<ВалютаКолеса>("chips");
  const [ставкаВвод, setСтавка] = useState<number>(КОЛЕСО.минСтавка);
  const [поворот, setПоворот] = useState(0);
  const [идёт, setИдёт] = useState(false);
  const [подСтрелкой, setПодСтрелкой] = useState<Сектор | null>(null);
  const [результат, setРезультат] = useState<Результат | null>(null);
  const [заморозка, setЗаморозка] = useState<{ chips: number; tickets: number; hearts: number } | null>(null);
  const [ошибка, setОшибка] = useState("");
  const [сила, setСила] = useState(0);
  const [вспышка, setВспышка] = useState(0);
  const [нерв, setНерв] = useState(false);
  const [победный, setПобедный] = useState<Сектор | null>(null);
  const [праздник, setПраздник] = useState<Праздник | null>(null);
  const [мёртв, setМёртв] = useState(false);
  const [салют, setСалют] = useState(false);
  const [история, setИстория] = useState<{ ключ: number; множитель: number; цвет: string }[]>([]);

  // Сумма в строке результата набегает (выигрыш) или «откусывается» от ставки (частично)
  const [доС, отС] = результат?.вид === "выигрыш" ? [результат.получено, 0] : результат?.вид === "частично" ? [результат.получено, результат.ставка] : [0, 0];
  const счёт = useСчётчик(доС, { от: отС, мс: (результат?.множитель ?? 0) >= 10 ? 1500 : 800, задержка: 120 });

  const сX10 = естьАртефакт(user, "x10");
  // Набег «черепа на колесе» («Месть торговца»): черепа тяжелее (шире)
  const набег = useНабег();
  const черепа = набег === "wheel-skulls" ? множительЧерепов() : 1;
  const секторы = useMemo(() => собратьСектора(валюта, сX10, черепа), [валюта, сX10, черепа]);
  if (!user) return null;

  const баланс = заморозка ?? { chips: user.chips, tickets: user.tickets, hearts: user.hearts };
  const доступно = Math.max(0, баланс[валюта]); // верхнего лимита нет — можно поставить весь баланс
  const границаСтавки = Math.max(КОЛЕСО.минСтавка, доступно);
  const ставка = Math.max(КОЛЕСО.минСтавка, Math.min(ставкаВвод, границаСтавки)); // ставка не больше доступного
  const ставкаОК = доступно >= КОЛЕСО.минСтавка && ставка >= КОЛЕСО.минСтавка && ставка <= доступно;
  const иконкаВалюты = ВАЛЮТЫ.find((в) => в.ключ === валюта)!.иконка;
  const ТК = Т.колесо;
  const [r, g, b] = КОЛЕСО.свечение[валюта].split(",");

  const зажать = (n: number) => Math.max(КОЛЕСО.минСтавка, Math.min(границаСтавки, Math.floor(n) || КОЛЕСО.минСтавка));
  const выбратьВалюту = (в: ВалютаКолеса) => {
    if (идёт) return;
    setВалюта(в);
    const макс = Math.max(КОЛЕСО.минСтавка, баланс[в]);
    setСтавка((с) => Math.max(КОЛЕСО.минСтавка, Math.min(макс, с)));
    setРезультат(null);
  };

  const крутить = async () => {
    if (идёт || !ставкаОК) return;
    setИдёт(true);
    setРезультат(null);
    setОшибка("");
    setПобедный(null);
    setПраздник(null);
    setМёртв(false);
    setСалют(false);

    setСила(0);
    const индекс = выбратьСектор(секторы);
    const с = секторы[индекс];
    const получено = выплата(ставка, с.множитель);
    const итог = получено - ставка; // сколько меняется баланс (при черепе — минус ставка)

    // Показываем баланс «до результата», пока колесо крутится
    setЗаморозка({ chips: user.chips, tickets: user.tickets, hearts: user.hearts, [валюта]: баланс[валюта] - ставка });
    const было = поворот;
    setПодСтрелкой(секторПриУгле(секторы, было));
    const стало = новыйПоворот(было, с);
    const мс = КОЛЕСО.вращение.секунд * 1000;
    // Замах: колесо на миг откатывается назад и рывком срывается вперёд, в конце долго «ползёт»
    дискRef.current?.animate?.(
      [
        { transform: `rotate(${было}deg)`, easing: "cubic-bezier(.4,0,.6,1)" },
        { transform: `rotate(${было - 11}deg)`, offset: 0.065, easing: "cubic-bezier(0.1, 0.72, 0.08, 1)" },
        { transform: `rotate(${стало}deg)` },
      ],
      { duration: мс }
    );
    setПоворот(стало);
    // Последняя секунда: свет вокруг гаснет, колесо чуть приближается к стрелке
    setTimeout(() => { if (живо.current) setНерв(true); }, мс - 1200);
    звук.sfx("спин");
    стат("wheel_spins");
    хаптик("light");

    // Щелчки: читаем реальный угол диска каждый кадр; когда граница сектора проходит под указателем —
    // указатель отклоняется и дрожит телефон
    const диск = дискRef.current;
    if (диск) {
      const старт = performance.now();
      let A = уголДиска(диск) ?? 0;
      let последнийТик = -100;
      let прошлоеВремя = старт;
      const кадр = () => {
        const угол = уголДиска(диск);
        const сейчас = performance.now();
        if (угол !== null) {
          const прошлый = ((A % 360) + 360) % 360;
          let дельта = (угол - прошлый + 360) % 360;
          if (дельта > 340) дельта = 0; // замах назад и дрожание округления не считаем
          const A1 = A + дельта;
          const t = сейчас - старт;
          // Скорость в градусах за кадр 60 fps
          const скорость = дельта / Math.max(0.5, (сейчас - прошлоеВремя) / 16.7);
          if (шлейфRef.current) шлейфRef.current.style.opacity = String(Math.min(0.8, Math.max(0, (скорость - 4) / 14)));
          setПодСтрелкой(секторПриУгле(секторы, A1));
          if (границПройдено(секторы, A, A1) > 0 && t - последнийТик >= 45) {
            последнийТик = t;
            хаптик(скорость < 3 ? "medium" : "light");
            звук.sfx("тикКолеса"); // тик колеса — в ногу с вибрацией
            // Быстро — мелкие частые щелчки; медленно — стрелка цепляется за штырёк и держится
            const размах = скорость > 8 ? 16 : скорость > 3 ? 26 : 38;
            const длит = скорость > 8 ? 120 : скорость > 3 ? 200 : 340;
            указатель.current?.animate?.(
              [{ transform: "rotate(0deg)" }, { transform: `rotate(${-размах}deg)`, offset: 0.25 }, { transform: `rotate(${-размах * 0.75}deg)`, offset: 0.5 }, { transform: "rotate(0deg)" }],
              { duration: длит, easing: "ease-out" }
            );
          }
          A = A1;
        }
        прошлоеВремя = сейчас;
        if (живо.current && performance.now() - старт < КОЛЕСО.вращение.секунд * 1000 + 300) requestAnimationFrame(кадр);
      };
      requestAnimationFrame(кадр);
    }

    try {
      const дельта: Изменение = {};
      // «Месть торговца»: с чистого выигрыша торговец забирает долю, если игрок сел на процент
      дельта[валюта] = итог > 0 ? (послеДолга({ [валюта]: итог } as Record<string, number>)[валюта] ?? итог) : итог;
      // «Месть торговца»: проигранные на колесе фишки идут в задание залога
      const прогресс = валюта === "chips" && итог < 0 ? добавитьПрогресс(user, "wl", -итог) : undefined;
      await Promise.all([change(дельта, прогресс), пауза(КОЛЕСО.вращение.секунд * 1000 + 250)]);
      if (!живо.current) return;
      setНерв(false);
      if (шлейфRef.current) шлейфRef.current.style.opacity = "0";
      const св = с.золотой ? 1 : силаСвечения(с.множитель);
      setСила(св);
      if (св > 0) setВспышка((v) => v + 1);
      // Остановка: стрелка подпрыгивает, колесо «бьёт», выпавший сектор вспыхивает
      setПобедный(с);
      const ур = с.множитель === 0 ? -1 : с.множитель < 1 ? 0 : уровеньВыигрыша(с);
      setПраздник({ уровень: ур, ключ: Date.now(), цвет: цветСектора(с) });
      if (!меньшеДвижения()) {
        указатель.current?.animate?.(
          [{ transform: "rotate(0deg)" }, { transform: "rotate(-42deg) scale(1.15)", offset: 0.25 }, { transform: "rotate(10deg)", offset: 0.6 }, { transform: "rotate(0deg)" }],
          { duration: 600, easing: "ease-out" }
        );
        колесоRef.current?.animate?.([{ transform: "scale(1)" }, { transform: `scale(${ур >= 4 ? 1.05 : 1.025})`, offset: 0.3 }, { transform: "scale(1)" }], { duration: 420, easing: "ease-out" });
      }
      if (ур === -1) {
        трясти(корень.current, 14, 520);
        хаптик("heavy");
        хаптикУведомление("error");
        setМёртв(true);
        setTimeout(() => { if (живо.current) setМёртв(false); }, 1300);
      } else if (ур === 0) {
        хаптик("soft");
        хаптикУведомление("warning");
      } else {
        хаптик(ур >= 2 ? "heavy" : "medium");
        хаптикУведомление("success");
        if (ур >= 4) трясти(корень.current, ур === 5 ? 18 : 10, ур === 5 ? 800 : 500);
        if (ур >= 3) setTimeout(() => хаптикСерия(ур === 5 ? ["heavy", "medium", "heavy", "medium", "heavy", "rigid", "heavy"] : ["medium", "light", "medium", "light"], ур === 5 ? 140 : 110), 250);
        if (ур === 5) {
          setСалют(true);
          setTimeout(() => { if (живо.current) setСалют(false); }, 5200);
        }
      }
      const метка = ({ 3: "wheel_x3", 5: "wheel_x5", 10: "wheel_x10", 100: "wheel_x100" } as const)[с.множитель as 3 | 5 | 10 | 100];
      if (метка) стат(метка);
      журнал({
        вид: "колесо", игра: "wheel", ставка,
        ...(валюта === "chips" ? { фишки: получено } : валюта === "hearts" ? { хэпэшки: получено } : { билеты: получено }),
        результат: итог > 0 ? "win" : "lose",
      });
      if (итог > 0) {
        стат("wheel_wins");
        if (валюта === "chips") { статМакс("max_wheel_win_bet", ставка); статМакс("max_chips_win", итог); }
      } else if (итог < 0) {
        стат("wheel_losses");
        if (валюта === "chips") статМакс("max_wheel_loss_bet", ставка);
      }
      const основа = { множитель: с.множитель, ставка, получено, ключ: Date.now() };
      setИстория((и) => [{ ключ: основа.ключ, множитель: с.множитель, цвет: цветСектора(с) }, ...и].slice(0, КОЛЕСО.длинаИстории));
      if (с.множитель === 0) {
        setРезультат({ вид: "проигрыш", ...основа });
        звук.sfx("колесоЧереп");
      } else if (с.множитель < 1) {
        setРезультат({ вид: "частично", ...основа });
        звук.sfx("ошибка");
      } else {
        setРезультат({ вид: "выигрыш", ...основа });
        звук.sfx(с.множитель >= 100 ? "колесо100" : с.множитель >= 10 ? "колесо10" : с.множитель >= 3 ? "колесо3и5" : "бонус");
      }
    } catch (e: any) {
      setОшибка(ТК.ошибка(e.message));
      звук.sfx("ошибка");
    } finally {
      setЗаморозка(null);
      setИдёт(false);
    }
  };

  const размерКолеса = "118vw";
  const сейчасПодСтрелкой = идёт && подСтрелкой ? подСтрелкой : секторПриУгле(секторы, поворот);

  const хабТекст = сейчасПодСтрелкой.множитель === 0
    ? <span key={праздник?.уровень === -1 ? праздник.ключ : 0} className={праздник?.уровень === -1 && !идёт ? "wheel-skull-clack" : ""}><Череп размер={40} /></span>
    : Т.колесо.множитель(сейчасПодСтрелкой.множитель);
  const ур = праздник?.уровень ?? null;
  const текстРезультата = !результат ? "" : результат.вид === "выигрыш"
    ? ТК.выигрыш(результат.множитель, счёт)
    : результат.вид === "частично" ? ТК.частично(результат.множитель, счёт) : ТК.проигрыш(результат.ставка);

  return (
    <div ref={корень} className="fixed inset-0 z-[60] flex flex-col items-center overflow-x-hidden overflow-y-auto bg-black/90">
      {/* Медленные лучи прожектора за колесом и виньетка по краям */}
      <div className="wheel-rays pointer-events-none absolute left-1/2 top-0" style={{ ["--c" as any]: `rgba(${r},${g},${b},0.16)` }} />
      {ур !== null && ур >= 3 && (
        <div key={`к1-${праздник!.ключ}`} className="wheel-rays wheel-rays-win pointer-events-none absolute left-1/2 top-0" style={{ ["--c" as any]: ур === 5 ? "rgba(255,215,90,0.5)" : `rgba(${r},${g},${b},0.38)` }} />
      )}
      <div className="wheel-vignette pointer-events-none absolute inset-0" />
      {/* Набег торговца: красная пульсирующая виньетка и плашка сверху */}
      {черепа > 1 && (
        <>
          <div className="raid-vignette pointer-events-none absolute inset-0 z-[6]" />
        </>
      )}
      {/* Свечение за колесом и искры для сердечек */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{ background: `radial-gradient(circle at 50% 30%, rgba(${r},${g},${b},${0.55 + 0.4 * сила}) 0%, rgba(${r},${g},${b},${0.22 + 0.3 * сила}) 32%, transparent 62%)` }}
      />
      {вспышка > 0 && сила > 0 && (
        <div
          key={вспышка}
          className="wheel-flash pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at 50% 35%, rgba(${r},${g},${b},0.85) 0%, rgba(${r},${g},${b},0.35) 45%, transparent 75%)`,
            ["--max" as any]: 0.6 + 0.4 * сила,
          }}
        />
      )}
      <ЧастицыКолеса цвет={`rgb(${r},${g},${b})`} свет={`rgba(${r},${g},${b},0.8)`} />
      {ур !== null && ур >= 4 && (
        <ЧастицыКолеса key={`к2-${праздник!.ключ}`} разово сколько={ур === 5 ? 60 : 34} цвет={ур === 5 ? "#FFE27A" : "#FF9A4A"} свет={ур === 5 ? "rgba(255,210,80,.9)" : "rgba(255,122,47,.85)"} />
      )}
      {/* Череп: красная вспышка по краям; частичный выигрыш: мягкая вспышка цветом сектора */}
      {ур === -1 && <div key={`к3-${праздник!.ключ}`} className="wheel-skull-flash pointer-events-none absolute inset-0" />}
      {ур === 0 && <div key={`к4-${праздник!.ключ}`} className="wheel-soft-flash pointer-events-none absolute inset-0" style={{ ["--c" as any]: праздник!.цвет }} />}
      {ур === 5 && <div key={`к5-${праздник!.ключ}`} className="wheel-jackpot-burst pointer-events-none absolute inset-0" />}
      {салют && <div className="pointer-events-none absolute inset-0 z-[5]"><Fireworks /></div>}
      {/* Последняя секунда вращения: всё вокруг темнеет */}
      <div className="pointer-events-none absolute inset-0 bg-black transition-opacity duration-700" style={{ opacity: нерв ? 0.5 : 0 }} />

      {/* Крестик */}
      <button
        onClick={onЗакрыть}
        disabled={идёт}
        aria-label={Т.общее.закрыть}
        className="absolute right-3 top-3 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-lg text-white disabled:opacity-30"
      >
        {Т.общее.крестик}
      </button>

      <div className="relative z-10 flex w-full max-w-md flex-col items-center px-4 pb-4 pt-3">

        {/* Колесо с указателем */}
        <div
          className="relative"
          style={{
            width: размерКолеса, height: размерКолеса, marginTop: "-63vw", marginBottom: "7vw",
            filter: сила > 0 ? `drop-shadow(0 0 ${18 + 40 * сила}px rgba(${r},${g},${b},${0.35 + 0.5 * сила}))` : undefined,
            transform: нерв ? "scale(1.05)" : "none", transformOrigin: "50% 88%", transition: "transform .9s cubic-bezier(.3,0,.2,1)",
          }}
        >
          <div ref={колесоRef} className="absolute inset-0">
            <Колесо
              хабЦвет={цветСектора(сейчасПодСтрелкой)} хабТекст={хабТекст} секторы={секторы} поворот={поворот} идёт={идёт}
              указательRef={указатель} дискRef={дискRef} шлейфRef={шлейфRef}
              подсвет={идёт ? подСтрелкой : null} победный={идёт ? null : победный} победныйКлюч={праздник?.ключ} мёртв={мёртв}
            />
          </div>
          {ур === -1 && <div key={`к6-${праздник!.ключ}`} className="wheel-glitch pointer-events-none absolute inset-0 z-20 rounded-full" />}
          {ур !== null && ур >= 2 && <ВзрывУСтрелки key={`к7-${праздник!.ключ}`} уровень={ур} цвет={ур === 5 ? "#FFD54A" : праздник!.цвет} />}
          {ур !== null && ур >= 3 && <Монеты key={`м${праздник!.ключ}`} сколько={ур === 5 ? 24 : ур === 4 ? 14 : 8} иконка={иконкаВалюты} />}
        </div>
        {ур === 5 && (
          <div key={`к8-${праздник!.ключ}`} className="wheel-jackpot-text pointer-events-none fixed inset-x-0 top-[38%] z-40 text-center text-6xl font-black italic">{ТК.джекпот}</div>
        )}
        <div className="flex w-full flex-col items-center transition-opacity duration-700" style={{ opacity: нерв ? 0.3 : 1 }}>
        <ЛегендаКолеса x10={сX10} />

        {/* Лента последних выпадений: точки цвета сектора, слева старые, справа новое. Череп — пустой кружок */}
        <div className="mt-3 flex h-3 items-center justify-center gap-2" aria-label={ТК.история}>
          {[...история].reverse().map((х, i, все) => {
            const новое = i === все.length - 1;
            const череп = х.множитель === 0;
            const размер = новое ? 10 : 7;
            return (
              <span
                key={х.ключ}
                className={`shrink-0 rounded-full ${новое ? "wheel-hist-in" : ""}`}
                style={{
                  width: размер, height: размер,
                  background: череп ? "transparent" : х.цвет,
                  boxShadow: череп ? "inset 0 0 0 1.5px rgba(255,255,255,.45)" : новое ? `0 0 6px ${х.цвет}` : undefined,
                  opacity: 0.35 + 0.65 * ((КОЛЕСО.длинаИстории - (все.length - 1 - i)) / КОЛЕСО.длинаИстории),
                }}
              />
            );
          })}
        </div>

        {/* Результат */}
        <div className="relative mt-3 flex h-8 items-center justify-center whitespace-nowrap text-center text-lg font-extrabold">
          {идёт ? <span className="text-white/60">{ТК.крутится}</span> : результат && (
            <span
              key={`текст-${результат.ключ}`}
              className={`tabular-nums ${результат.вид === "выигрыш" ? "text-brand-yellow" : результат.вид === "частично" ? "text-white" : "text-red-300"} ${
                результат.вид === "проигрыш" ? "wheel-burnt" : ур !== null && ур >= 4 ? "wheel-result-big" : "wheel-result-in"
              }`}
            >
              {текстРезультата}
            </span>
          )}
          {!идёт && результат?.вид === "проигрыш" && <Пепел key={`пепел-${результат.ключ}`} />}
          {ошибка && <span className="text-red-300">{ошибка}</span>}
        </div>

        {/* Выбор валюты */}
        {черепа > 1 && <div className="raid-tag mt-2">{Т.ивенты.торговец.черепаНабег}</div>}
        <p className="mt-2 text-lg font-bold">{ТК.наЧтоИграем}</p>
        <div className="mt-2 flex gap-3">
          {ВАЛЮТЫ.map((в) => (
            <button
              key={в.ключ}
              onClick={() => выбратьВалюту(в.ключ)}
              disabled={идёт}
              className={`flex h-[84px] w-[84px] flex-col items-center justify-center gap-1 rounded-2xl border-2 transition ${
                валюта === в.ключ ? "border-brand-yellow bg-white/15" : "border-white/10 bg-white/5"
              }`}
            >
              <Иконка имя={в.иконка} размер={34} />
              <span className="text-[11px] font-bold text-white/80">{баланс[в.ключ]}</span>
            </button>
          ))}
        </div>
        <p className="mt-1 text-[11px] text-white/50">{ТК.валюты[валюта]}</p>

        {/* Ставка: −100 −10 −1 [поле] +1 +10 +100 */}
        <div className="mt-3 flex w-full items-center justify-center gap-1">
          {[["-100", -100], [ТК.минус10, -10], [ТК.минус1, -1]].map(([подпись, шаг]) => (
            <button key={подпись as string} disabled={идёт} onClick={() => setСтавка(зажать(ставка + (шаг as number)))} className="btn btn-secondary !rounded-lg !px-0 w-9 !py-2 text-xs">{подпись}</button>
          ))}
          <div className="flex h-12 w-24 items-center justify-center gap-1 rounded-xl border border-white/15 bg-black/40">
            <ПолеЧисла
              значение={ставка}
              мин={КОЛЕСО.минСтавка}
              макс={границаСтавки}
              disabled={идёт}
              onChange={(n) => setСтавка(зажать(Number(n)))}
              ariaLabel={ТК.ставка}
              className="w-14 bg-transparent text-center text-xl font-extrabold text-white outline-none"
            />
            <Иконка имя={иконкаВалюты} размер={18} />
          </div>
          {[[ТК.плюс1, 1], [ТК.плюс10, 10], ["+100", 100]].map(([подпись, шаг]) => (
            <button key={подпись as string} disabled={идёт} onClick={() => setСтавка(зажать(ставка + (шаг as number)))} className="btn btn-secondary !rounded-lg !px-0 w-9 !py-2 text-xs">{подпись}</button>
          ))}
        </div>

        {/* Большая кнопка */}
        <button onClick={крутить} disabled={идёт || !ставкаОК} className="btn btn-primary mt-4 flex w-full items-center justify-center gap-2 !py-4 text-lg">
          {ТК.кнопка(ставка)}
          <Иконка имя={иконкаВалюты} размер={22} />
        </button>
        {доступно < КОЛЕСО.минСтавка && <p className="mt-2 text-xs text-red-300">{ТК.нехватает}</p>}
        </div>
      </div>
    </div>
  );
}
