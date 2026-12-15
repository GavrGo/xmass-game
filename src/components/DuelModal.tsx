import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import Эм from "./Emoji";
import { useUser } from "../store/UserContext";
import ПолеЧисла from "./NumberInput";
import { Иконка } from "./Icon";
import { Т } from "../texts";
import { хаптик, хаптикВыбор, хаптикУведомление } from "../lib/haptic";
import { меньшеДвижения, трясти, хаптикСерия, useСчётчик } from "../lib/juice";
import {
  ВЫБОРЫ, эмодзиВыбора, создатьДуэль, хэпэшкиИгрока, принятьДуэль, отказатьсяОтДуэли, уведомить,
  создатьОсобуюДуэль, моиЖетоны, type Выбор, type Дуэль, type ВидЖетона, type Жетоны,
} from "../api/duels";
import { ПРОКЛЯТЫЕ } from "../config";

const ЖЕТ = ПРОКЛЯТЫЕ.бой.жетоны;

export interface Соперник { id: number; nickname: string; emoji: string }
export type РежимДуэли =
  | { вид: "send"; соперник: Соперник }
  | { вид: "reply"; дуэль: Дуэль; соперник: Соперник };

type Этап = "offer" | "pick" | "count" | "result";
const пауза = (мс: number) => new Promise<void>((r) => setTimeout(r, мс));
const ТД = Т.дуэль;
/** Момент столкновения жестов на экране результата, мс (совпадает с duel-fly-* в index.css). */
const УДАР_МС = 420;

/** Жесты камень/ножницы/бумага: выбранный подпрыгивает и светится, остальные притухают. */
function Выбиралка({ выбор, set, кнопки, улетел }: {
  выбор: Выбор | null; set: (в: Выбор) => void; кнопки: React.MutableRefObject<Partial<Record<Выбор, HTMLButtonElement | null>>>; улетел: boolean;
}) {
  return (
    <div className="flex justify-center gap-3">
      {ВЫБОРЫ.map((в, i) => {
        const мой = выбор === в.ключ;
        return (
          <button
            key={в.ключ}
            ref={(эл) => { кнопки.current[в.ключ] = эл; }}
            onClick={() => { if (!мой) хаптик("medium"); set(в.ключ); }}
            style={{ animationDelay: `${0.12 + i * 0.07}s` }}
            className={`${выбор ? "" : "duel-pick-in"} relative flex h-20 w-20 items-center justify-center rounded-2xl border-2 text-4xl transition-[opacity,transform,border-color,background-color] duration-200 ${
              мой ? "duel-pick-on border-brand-yellow bg-white/20" : выбор ? "scale-90 border-white/10 bg-white/5 opacity-45" : "border-white/10 bg-white/5"
            }`}
          >
            <span className={мой && улетел ? "opacity-0" : ""}>{в.эмодзи}</span>
          </button>
        );
      })}
    </div>
  );
}

const Сумма = ({ n, размер, шрифт }: { n: number; размер: number; шрифт: string }) => (
  <div className={`flex items-center justify-center gap-2 font-black tabular-nums ${шрифт}`}>
    {n} <Иконка имя="хэпэшки" размер={размер} />
  </div>
);

/** Аватар бойца в шапке окна. Влетает со своей стороны; при «ударе» вздрагивает и вспыхивает красным. */
const Боец = forwardRef<HTMLDivElement, { эмодзи: string; подпись: string; сторона: "l" | "r"; удар?: boolean }>(
  function Боец({ эмодзи, подпись, сторона, удар }, ref) {
    return (
      <div className={`flex w-[92px] flex-col items-center ${сторона === "l" ? "duel-in-l" : "duel-in-r"}`}>
        <div
          ref={ref}
          className={`relative flex h-14 w-14 items-center justify-center rounded-full text-3xl ring-2 ${
            сторона === "l" ? "bg-sky-500/15 ring-sky-400/70" : "bg-red-500/20 ring-red-400/80"
          } ${удар ? "duel-hit" : ""}`}
        >
          {эмодзи}
        </div>
        <div className="mt-1 w-full truncate text-[11px] font-bold text-white/70">{подпись}</div>
      </div>
    );
  }
);

/** Искры и кольцо удара в точке (x, y) экрана. */
function Удар({ x, y, цвет = "#ffb347" }: { x: number; y: number; цвет?: string }) {
  const искры = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const угол = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
    const р = 34 + Math.random() * 40;
    return { dx: Math.cos(угол) * р, dy: Math.sin(угол) * р };
  }), []);
  return (
    <div className="pointer-events-none fixed z-[80]" style={{ left: x, top: y }}>
      <span className="duel-impact-ring" style={{ ["--c" as any]: цвет }} />
      {искры.map((и, i) => (
        <span key={i} className="duel-spark-burst" style={{ ["--dx" as any]: `${и.dx}px`, ["--dy" as any]: `${и.dy}px`, ["--c" as any]: цвет }} />
      ))}
    </div>
  );
}

/** Салют в три волны. задержка — когда начинается первая, с. */
function Салют({ задержка = 0 }: { задержка?: number }) {
  const частицы = useMemo(() => {
    const список: { x: number; y: number; dx: number; dy: number; d: number }[] = [];
    [[28, 30, 0], [72, 26, 0.4], [50, 40, 0.8], [20, 52, 1.25], [80, 48, 1.5]].forEach(([x, y, d]) => {
      for (let i = 0; i < 16; i++) {
        const угол = (i / 16) * Math.PI * 2 + Math.random() * 0.4;
        const р = 70 + Math.random() * 70;
        список.push({ x, y, dx: Math.cos(угол) * р, dy: Math.sin(угол) * р, d: задержка + d + Math.random() * 0.1 });
      }
    });
    return список;
  }, [задержка]);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {частицы.map((ч, i) => (
        <span
          key={i}
          className="duel-particle"
          style={{ left: `${ч.x}%`, top: `${ч.y}%`, ["--dx" as any]: `${ч.dx}px`, ["--dy" as any]: `${ч.dy}px`, ["--delay" as any]: `${ч.d}s` }}
        />
      ))}
    </div>
  );
}

/** Искры в точке столкновения жестов (внутри экрана результата). */
function ИскрыСтолкновения({ цвет }: { цвет: string }) {
  const искры = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const угол = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
    const р = 50 + Math.random() * 60;
    return { dx: Math.cos(угол) * р, dy: Math.sin(угол) * р };
  }), []);
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2">
      <span className="duel-impact-ring duel-delayed" style={{ ["--c" as any]: цвет, ["--d" as any]: `${УДАР_МС}ms` }} />
      {искры.map((и, i) => (
        <span key={i} className="duel-spark-burst duel-delayed" style={{ ["--dx" as any]: `${и.dx}px`, ["--dy" as any]: `${и.dy}px`, ["--c" as any]: цвет, ["--d" as any]: `${УДАР_МС}ms` }} />
      ))}
    </div>
  );
}

export default function DuelModal({ режим, onClose, onChange }: { режим: РежимДуэли; onClose: () => void; onChange: () => void }) {
  const { user, telegramId } = useUser();
  const [этап, setЭтап] = useState<Этап>(режим.вид === "send" ? "pick" : "offer");
  const [выбор, setВыбор] = useState<Выбор | null>(null);
  const [ставкаВвод, setСтавка] = useState(1);
  const [число, setЧисло] = useState(3);
  const [итог, setИтог] = useState<Дуэль | null>(null);
  const [занято, setЗанято] = useState(false);
  const [ошибка, setОшибка] = useState("");
  // Бросок перчатки: откуда и куда летит выбранный жест
  const [бросок, setБросок] = useState<{ x: number; y: number; dx: number; dy: number; эмодзи: string } | null>(null);
  const [удар, setУдар] = useState<{ x: number; y: number } | null>(null);
  const [уходит, setУходит] = useState(false);
  const [вход] = useState(режим.вид === "send" ? "duel-sheet-in" : "duel-slam");

  const обёртка = useRef<HTMLDivElement>(null);
  const сцена = useRef<HTMLDivElement>(null);
  const цель = useRef<HTMLDivElement>(null);
  const полеСтавки = useRef<HTMLDivElement>(null);
  const кнопки = useRef<Partial<Record<Выбор, HTMLButtonElement | null>>>({});

  // Сколько хэпэшек у вызываемого игрока: больше поставить нельзя (база проверяет это ещё раз)
  const [уЦели, setУЦели] = useState<number | null>(null);
  const целевойId = режим.вид === "send" ? режим.соперник.id : null;
  useEffect(() => {
    if (целевойId === null) return;
    let живо = true;
    хэпэшкиИгрока(целевойId).then((n) => живо && setУЦели(n)).catch(() => {});
    return () => { живо = false; };
  }, [целевойId]);

  // Входящий вызов «падает» на экран: в момент приземления — удар и вибрация
  useEffect(() => {
    if (режим.вид !== "reply") return;
    const т = setTimeout(() => { трясти(обёртка.current, 9, 380); хаптик("heavy"); }, 330);
    return () => clearTimeout(т);
  }, []);

  // Жетоны за бой с торговцем: дуэль «без риска» или «без отказа» (миграция 033)
  const [жетоны, setЖетоны] = useState<Жетоны>({ safe: 0, force: 0 });
  const [вид, setВид] = useState<"normal" | ВидЖетона>("normal");
  useEffect(() => {
    if (режим.вид !== "send" || !telegramId) return;
    let живо = true;
    моиЖетоны(telegramId).then((ж) => живо && setЖетоны(ж)).catch(() => {});
    return () => { живо = false; };
  }, [режим.вид, telegramId]);

  const потолокВида = вид === "safe" && user ? Math.max(1, Math.floor(user.hearts * ЖЕТ.ставкаБезРиска)) : Infinity;
  const максСтавка = user ? Math.max(1, Math.min(user.hearts, уЦели ?? user.hearts, потолокВида)) : 1;
  const зажать = (n: number) => Math.max(1, Math.min(максСтавка, Math.floor(n) || 1));
  const ставка = зажать(ставкаВвод);

  // Ставка «пульсирует» при каждом изменении
  const перваяСтавка = useRef(true);
  useEffect(() => {
    if (перваяСтавка.current) { перваяСтавка.current = false; return; }
    хаптикВыбор();
    if (меньшеДвижения()) return;
    полеСтавки.current?.animate?.([{ transform: "scale(1.14)" }, { transform: "scale(1)" }], { duration: 240, easing: "cubic-bezier(.2,.9,.3,1.3)" });
  }, [ставка]);

  const бетСчёт = useСчётчик(режим.вид === "reply" ? режим.дуэль.bet : 0, { мс: 700, задержка: 380 });
  const выигрышСчёт = useСчётчик(этап === "result" && итог ? итог.bet * 2 : 0, { мс: 1000, задержка: 1000 });

  if (!user || !telegramId) return null;
  const { соперник } = режим;

  const закрытьКрасиво = async () => {
    setУходит(true);
    await пауза(меньшеДвижения() ? 0 : 300);
    onClose();
  };

  const отправить = async () => {
    if (!выбор || занято || режим.вид !== "send" || user.hearts < ставка || уЦели === 0 || (уЦели !== null && ставка > уЦели)) return;
    setЗанято(true); setОшибка("");
    try {
      if (вид === "normal") await создатьДуэль(telegramId, соперник.id, выбор, ставка);
      else await создатьОсобуюДуэль(telegramId, соперник.id, выбор, ставка, вид);
      уведомить("challenge", соперник.id, user.nickname);
      // Бросок перчатки: жест летит в соперника, удар, окно вздрагивает и схлопывается
      const от = кнопки.current[выбор]?.getBoundingClientRect();
      const к = цель.current?.getBoundingClientRect();
      if (от && к && !меньшеДвижения()) {
        const x = от.left + от.width / 2, y = от.top + от.height / 2;
        setБросок({ x, y, dx: к.left + к.width / 2 - x, dy: к.top + к.height / 2 - y, эмодзи: эмодзиВыбора(выбор) });
        хаптик("medium");
        await пауза(440);
        setУдар({ x: к.left + к.width / 2, y: к.top + к.height / 2 });
        хаптик("heavy");
        трясти(обёртка.current, 12, 420);
        хаптикУведомление("success");
        await пауза(560);
      } else {
        хаптикУведомление("success");
      }
      onChange();
      await закрытьКрасиво();
    } catch (e: any) { setОшибка(e.message ?? ТД.ошибка); setЗанято(false); }
  };

  const отказать = async () => {
    if (режим.вид !== "reply" || занято) return;
    setЗанято(true); setОшибка("");
    try {
      await отказатьсяОтДуэли(режим.дуэль.id, telegramId);
      уведомить("declined", соперник.id, user.nickname);
      onChange();
      await закрытьКрасиво();
    } catch (e: any) { setОшибка(e.message ?? ТД.ошибка); setЗанято(false); onChange(); }
  };

  const сыграть = async () => {
    if (!выбор || занято || режим.вид !== "reply") return;
    setЗанято(true); setОшибка("");
    try {
      const д = await принятьДуэль(режим.дуэль.id, telegramId, выбор);
      setИтог(д);
      const вид = д.winner_id === null ? "draw" : д.winner_id === соперник.id ? "won" : "lost";
      уведомить(вид, соперник.id, user.nickname, д.bet * 2);
      onChange();
      setЭтап("count");
      // 3-2-1: каждая цифра бьёт по экрану сильнее предыдущей
      for (const n of [3, 2, 1]) {
        setЧисло(n);
        setTimeout(() => { трясти(сцена.current, 3 + (3 - n) * 4, 260); хаптик("heavy"); }, 170);
        await пауза(900);
      }
      setЧисло(0); // «Бой!»
      хаптикСерия(["heavy", "rigid"], 70);
      await пауза(650);
      setЭтап("result");
      // Столкновение жестов
      await пауза(УДАР_МС);
      const исход = вид === "draw" ? "draw" : вид === "lost" ? "win" : "lose";
      трясти(сцена.current, исход === "lose" ? 16 : исход === "win" ? 8 : 5, исход === "lose" ? 560 : 380);
      хаптик(исход === "draw" ? "soft" : "heavy");
      await пауза(260);
      хаптикУведомление(вид === "won" ? "error" : вид === "lost" ? "success" : "warning");
      if (исход === "win") { await пауза(450); хаптикСерия(["light", "light", "medium", "light", "heavy"], 170); }
    } catch (e: any) { setОшибка(e.message ?? ТД.ошибка); setЗанято(false); onChange(); }
  };

  if (этап === "count") {
    const цвет = число === 3 ? "#ffffff" : число === 2 ? "#ffcf5a" : число === 1 ? "#ff6a4a" : "#ffd23f";
    return (
      <div ref={сцена} className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden bg-black/90">
        <div className="duel-vignette pointer-events-none absolute inset-0 transition-opacity duration-500" style={{ opacity: число === 0 ? 0.9 : 0.2 + (3 - число) * 0.25 }} />
        {число === 0 && <div className="duel-flash pointer-events-none absolute inset-0 bg-white" />}
        <div key={число} className="relative flex items-center justify-center">
          <span className="duel-count-ring" style={{ ["--c" as any]: цвет }} />
          {число > 0 ? (
            <div className="duel-count text-[160px] font-black leading-none" style={{ color: цвет, textShadow: `0 0 30px ${цвет}99` }}>{число}</div>
          ) : (
            <div className="duel-fight text-7xl font-black uppercase italic text-brand-yellow">{ТД.бой}</div>
          )}
        </div>
      </div>
    );
  }

  if (этап === "result" && итог) {
    const исход = итог.winner_id === null ? "draw" : итог.winner_id === telegramId ? "win" : "lose";
    const моё = итог.target_pick;
    const его = итог.challenger_pick;
    const моёКласс = исход === "win" ? "duel-champ" : исход === "lose" ? "duel-knock-l" : "duel-recoil-l";
    const егоКласс = исход === "win" ? "duel-knock-r" : исход === "lose" ? "duel-champ" : "duel-recoil-r";
    return (
      <div ref={сцена} className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden bg-black/90 p-6 text-center">
        {исход === "win" && <div className="duel-rays pointer-events-none absolute left-1/2 top-[30%]" />}
        {исход === "win" && <div className="duel-glow-in pointer-events-none absolute inset-0" style={{ background: "radial-gradient(circle at 50% 30%, rgba(255,200,60,0.38), transparent 65%)" }} />}
        {исход === "win" && <Салют задержка={0.55} />}
        {исход === "lose" && <div className="duel-red pointer-events-none absolute inset-0" />}
        <div className="duel-impact-flash pointer-events-none absolute inset-0" />

        <div className={`relative text-4xl font-black ${
          исход === "win" ? "duel-win text-brand-yellow" : исход === "lose" ? "duel-drop text-red-400" : "duel-pop text-white"
        }`}>
          {исход === "win" ? ТД.победа : исход === "lose" ? ТД.поражение : ТД.ничья}
        </div>

        <div className="relative mt-6 flex h-28 w-[280px] items-center justify-between px-2">
          <div className="duel-fly-l w-[110px]">
            <div className={моёКласс}><div className="text-6xl">{эмодзиВыбора(моё)}</div></div>
            <div className="mt-1 text-xs text-white/60">{ТД.вы}</div>
          </div>
          <ИскрыСтолкновения цвет={исход === "lose" ? "#ff5a4a" : исход === "win" ? "#ffd23f" : "#ffffff"} />
          <div className="duel-fly-r w-[110px]">
            <div className={егоКласс}><div className="text-6xl">{эмодзиВыбора(его)}</div></div>
            <div className="mt-1 truncate text-xs text-white/60">{соперник.nickname}</div>
          </div>
        </div>

        <div className="duel-after relative mt-6">
          {исход === "win" && (<><Сумма n={выигрышСчёт} размер={44} шрифт="duel-amount-win text-6xl text-brand-yellow" /><div className="mt-1 text-base text-white/80">{ТД.достаётсяВам}</div></>)}
          {исход === "lose" && (<><Сумма n={итог.bet * 2} размер={20} шрифт="text-2xl text-white/80" /><div className="mt-1 text-sm text-white/70">{ТД.достаётсяКому(соперник.nickname)}</div></>)}
          {исход === "draw" && <div className="text-sm text-white/70">{ТД.возврат}</div>}
        </div>

        <button onClick={() => { onChange(); onClose(); }} className="duel-after btn btn-primary relative mt-8 w-full max-w-[260px]">{ТД.выйти}</button>
      </div>
    );
  }

  const бет = режим.вид === "reply" ? режим.дуэль.bet : ставка;
  const хватает = user.hearts >= бет;
  const пошлина = режим.вид === "reply" && режим.дуэль.kind === "force" ? Math.min(Math.max(0, Math.floor(user.hearts)), Math.ceil(режим.дуэль.bet * ЖЕТ.пошлина)) : 0;
  // Чем ближе ставка к максимуму — тем «горячее» число; всё на кон — поле горит
  const доля = максСтавка > 1 ? (ставка - 1) / (максСтавка - 1) : 0;
  const цветСтавки = `hsl(${Math.round(55 - 55 * доля)}, 100%, ${Math.round(92 - 30 * доля)}%)`;
  const ваБанк = максСтавка >= 2 && ставка >= максСтавка;

  return (
    <div className={`fixed inset-0 z-[55] flex items-center justify-center overflow-y-auto bg-black/75 p-4 ${уходит ? "duel-backdrop-out" : "duel-backdrop"}`}>
      <div ref={обёртка} className="w-full max-w-sm">
        <div className={`modal-card relative w-full p-5 text-center ${уходит ? "duel-sheet-out" : вход} ${режим.вид === "reply" && этап === "offer" ? "duel-alarm" : ""}`}>
          <button onClick={onClose} disabled={!!бросок} aria-label={Т.общее.закрыть} className="absolute right-3 top-3 z-10 h-7 w-7 rounded-full bg-black/30 text-sm text-white/80">
            {Т.общее.крестик}
          </button>

          {/* Арена: вы против соперника */}
          <div className="mb-3 flex items-center justify-center gap-1">
            <Боец эмодзи={user.emoji} подпись={ТД.вы} сторона="l" />
            <div className="duel-vs text-2xl font-black italic">{ТД.vs}</div>
            <Боец ref={цель} эмодзи={соперник.emoji} подпись={соперник.nickname} сторона="r" удар={!!удар} />
          </div>

          <div key={этап} className="duel-swap">
            {режим.вид === "send" && (
              <>
                <div className="mb-4 text-lg font-extrabold">{ТД.заголовок(соперник.nickname)}</div>
                <Выбиралка выбор={выбор} set={setВыбор} кнопки={кнопки} улетел={!!бросок} />
                {(жетоны.safe > 0 || жетоны.force > 0) && (
                  <div className="mt-4">
                    <div className="flex justify-center gap-1.5">
                      <button onClick={() => setВид("normal")} disabled={занято} className={`duel-kind ${вид === "normal" ? "on" : ""}`}>{ТД.видОбычная}</button>
                      {(["safe", "force"] as ВидЖетона[]).filter((в) => жетоны[в] > 0).map((в) => (
                        <button key={в} onClick={() => { хаптик("light"); setВид(в); }} disabled={занято} className={`duel-kind duel-kind-${в} ${вид === в ? "on" : ""}`}>
                          <Эм размер={14}>{ТД.вид[в]}</Эм> <span className="opacity-60">{ТД.жетонов(жетоны[в])}</span>
                        </button>
                      ))}
                    </div>
                    {вид !== "normal" && <p className="mt-1.5 text-[11px] text-white/60">{ТД.видПодсказка[вид](Math.round((вид === "safe" ? ЖЕТ.ставкаБезРиска : ЖЕТ.пошлина) * 100))}</p>}
                  </div>
                )}
                <div className="mt-5 text-xs text-white/60">{ТД.ставка}</div>
                <div className="mt-2 flex w-full items-center justify-center gap-1">
                  {[["-100", -100], ["−10", -10], ["−1", -1]].map(([п, ш]) => (
                    <button key={п as string} disabled={занято} onClick={() => setСтавка(зажать(ставка + (ш as number)))} className="btn btn-secondary !rounded-lg !px-0 w-9 !py-2 text-xs">{п}</button>
                  ))}
                  <div ref={полеСтавки} className={`relative flex h-12 w-24 items-center justify-center gap-1 rounded-xl border bg-black/40 ${ваБанк ? "duel-allin border-orange-400/80" : "border-white/15"}`}>
                    <ПолеЧисла
                      значение={ставка} мин={1} макс={максСтавка} ariaLabel={ТД.ставка} disabled={занято}
                      onChange={(n) => setСтавка(зажать(Number(n)))}
                      className="w-14 bg-transparent text-center text-xl font-extrabold outline-none transition-colors"
                      style={{ color: цветСтавки }}
                    />
                    <Иконка имя="хэпэшки" размер={18} />
                  </div>
                  {[["+1", 1], ["+10", 10], ["+100", 100]].map(([п, ш]) => (
                    <button key={п as string} disabled={занято} onClick={() => setСтавка(зажать(ставка + (ш as number)))} className="btn btn-secondary !rounded-lg !px-0 w-9 !py-2 text-xs">{п}</button>
                  ))}
                </div>
                {уЦели !== null && (
                  <p className={`mt-2 text-[11px] ${уЦели === 0 ? "text-red-300" : "text-white/50"}`}>
                    {уЦели === 0 ? ТД.соперникПуст(соперник.nickname) : уЦели < user.hearts ? ТД.уСоперника(соперник.nickname, уЦели) : null}
                  </p>
                )}
                <button onClick={отправить} disabled={!выбор || занято || user.hearts < 1 || уЦели === 0} className={`btn btn-primary mt-5 w-full ${выбор && !занято ? "duel-ready" : ""}`}>{ТД.отправить}</button>
              </>
            )}

            {режим.вид === "reply" && этап === "offer" && (
              <>
                <div className="mb-3 text-base font-bold">{ТД.вызывает(соперник.nickname)}</div>
                {режим.дуэль.kind && режим.дуэль.kind !== "normal" && (
                  <div className={`duel-kind-tag duel-kind-${режим.дуэль.kind}`}><Эм размер={14}>{ТД.плашкаВида[режим.дуэль.kind]}</Эм></div>
                )}
                <div className="text-xs text-white/60">{ТД.ставкаВызова}</div>
                <div className="my-3"><Сумма n={бетСчёт} размер={44} шрифт="text-6xl text-brand-yellow" /></div>
                {!хватает && <div className="mb-2 text-xs text-red-300">{ТД.недостаточно}</div>}
                {пошлина > 0 && <div className="mb-2 text-[11px] text-red-200">{ТД.отказПошлина(пошлина)}</div>}
                <div className="mt-2 flex gap-3">
                  <button onClick={() => { хаптик("medium"); setЭтап("pick"); }} disabled={!хватает || занято} className="btn btn-primary flex-1">{ТД.принять}</button>
                  <button onClick={отказать} disabled={занято} className="btn btn-danger flex-1">{пошлина > 0 ? ТД.отказатьЗа(пошлина) : ТД.отказать}</button>
                </div>
              </>
            )}

            {режим.вид === "reply" && этап === "pick" && (
              <>
                <div className="mb-4 text-lg font-extrabold">{ТД.выберите}</div>
                <Выбиралка выбор={выбор} set={setВыбор} кнопки={кнопки} улетел={false} />
                <button onClick={сыграть} disabled={!выбор || занято} className={`btn btn-primary mt-5 w-full ${выбор && !занято ? "duel-ready" : ""}`}>{ТД.начать}</button>
              </>
            )}

            {ошибка && <p className="mt-3 text-sm text-red-300">{ошибка}</p>}
          </div>
        </div>
      </div>

      {бросок && (
        <div
          className="duel-throw pointer-events-none fixed z-[80] text-5xl"
          style={{ left: бросок.x, top: бросок.y, ["--dx" as any]: `${бросок.dx}px`, ["--dy" as any]: `${бросок.dy}px` }}
        >
          {бросок.эмодзи}
        </div>
      )}
      {удар && <Удар x={удар.x} y={удар.y} цвет="#ff7a3a" />}
    </div>
  );
}
