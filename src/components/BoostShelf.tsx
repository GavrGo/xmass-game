// Активные карты-усилители: лежат боком и выглядывают из-за левого края экрана рядом с кнопкой Spin.
// Тап — карты выезжают и разворачиваются, видно их свойства и сколько они ещё проработают.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { КОЛЬЦО_БУСТОВ, БУСТЫ, type ИдБуста } from "../config";
import { СостояниеБустов, АктивныйБуст, спиновОсталось, общийМножитель, редкость, цельКопии } from "../game/boosts";
import CardDust from "./CardDust";
import BoostCard, { ВИД_РЕДКОСТИ } from "./BoostCard";
import { Т } from "../texts";
import { звук } from "../lib/sound";
import { Иконка } from "./Icon";
import { хаптикВыбор } from "../lib/haptic";

export interface ПолкаБустов {
  /** Куда прилетает карта: место на полке (null — середина полки). */
  место: (i: number | null) => DOMRect | null;
  /**
   * Карта рассыпается в пыль (бомба или замена). Пока «когда» не выполнится, полка показывает
   * карты как до изменения (например, пока крутятся барабаны), потом карта рассыпается.
   */
  рассыпать: (id: ИдБуста, когда?: Promise<unknown>) => void;
  /**
   * Карты сработали: вспыхивают и подпрыгивают. вылеты — что вылетает из карты в баланс
   * (например, хэпэшка от «Утешительного приза»); у множителей вылета нет — выигрыш и так виден.
   */
  сработали: (ids: ИдБуста[], вылеты?: Вылет[]) => void;
}

export interface Вылет { id: ИдБуста; имя: "хэпэшки" | "фишки" | "билеты"; n: number }

/** Награда вылетает из карты и летит к балансу (элемент с data-balance="<имя>"). */
function ПолётНаграды({ от, имя, n, onDone }: { от: DOMRect; имя: Вылет["имя"]; n: number; onDone: () => void }) {
  const эл = useRef<HTMLDivElement>(null);
  const готово = useRef(onDone);
  готово.current = onDone;
  useEffect(() => {
    const д = эл.current;
    if (!д) return;
    const цель = document.querySelector(`[data-balance="${имя}"]`)?.getBoundingClientRect();
    const x0 = от.right - 18, y0 = от.top + от.height / 2;
    const dx = цель ? цель.left + цель.width / 2 - x0 : 60, dy = цель ? цель.top + цель.height / 2 - y0 : -120;
    const а = д.animate([
      { transform: "translate(-50%,-50%) scale(.3)", opacity: 0 },
      { transform: "translate(calc(-50% + 26px), calc(-50% - 22px)) scale(1.25)", opacity: 1, offset: 0.22 },
      { transform: "translate(calc(-50% + 26px), calc(-50% - 26px)) scale(1.1)", opacity: 1, offset: 0.45 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.55)`, opacity: 0.9 },
    ], { duration: 1150, easing: "cubic-bezier(.5,0,.75,.2)", fill: "forwards" });
    а.onfinish = () => {
      const т = document.querySelector(`[data-balance="${имя}"]`) as HTMLElement | null;
      т?.animate([{ transform: "scale(1)" }, { transform: "scale(1.25)", filter: "brightness(1.6)" }, { transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
      готово.current();
    };
    return () => а.cancel();
  }, [от, имя]);
  return createPortal(
    <div ref={эл} className="pointer-events-none fixed z-[70] flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-sm font-black text-white ring-1 ring-white/30"
      style={{ left: от.right - 18, top: от.top + от.height / 2, opacity: 0, boxShadow: "0 0 14px rgba(255,80,120,.6)" }}>
      +{n}<Иконка имя={имя} размер={18} />
    </div>,
    document.body,
  );
}

const ПАУЗА_ВСПЫШКИ = 120; // мс после выигрыша

// Небольшой разнобой наклона, чтобы стопка выглядела живой
const НАКЛОН = [-3, 2, -1.5];

const BoostShelf = forwardRef<ПолкаБустов, {
  состояние: СостояниеБустов;
  ставка: number;
  карта: number;      // ширина карты в пикселях (лежит боком: это её высота на экране)
  шаг: number;        // шаг стопки по вертикали, px
  видно: number;      // сколько пикселей карты выглядывает из-за края
  приземлилась?: ИдБуста | null;
}>(function BoostShelf({ состояние, ставка, карта, шаг, видно, приземлилась }, ref) {
  const [открыта, setОткрыта] = useState(false);
  const [закрывается, setЗакрывается] = useState(false);
  const места = useRef<(HTMLDivElement | null)[]>([]);
  const полка = useRef<HTMLDivElement>(null);
  const [заморожено, setЗаморожено] = useState<АктивныйБуст[] | null>(null);
  const [пыль, setПыль] = useState<{ ключ: number; id: ИдБуста; rect: DOMRect }[]>([]);
  const последние = useRef(состояние.активные);
  последние.current = заморожено ?? состояние.активные;
  const счётПыли = useRef(0);
  const [полёты, setПолёты] = useState<{ ключ: number; от: DOMRect; имя: Вылет["имя"]; n: number }[]>([]);

  useImperativeHandle(ref, () => ({
    место: (i) => {
      const эл = i === null ? полка.current : места.current[Math.min(i, КОЛЬЦО_БУСТОВ.максАктивных - 1)];
      эл?.scrollIntoView({ block: "nearest" });
      return эл?.getBoundingClientRect() ?? null;
    },
    рассыпать: (id, когда = Promise.resolve()) => {
      const снимок = последние.current;
      const i = снимок.findIndex((б) => б.id === id);
      if (i < 0) return;
      setЗаморожено(снимок);
      когда.catch(() => {}).then(() => {
        const r = места.current[i]?.getBoundingClientRect();
        if (r && r.width) setПыль((п) => [...п, { ключ: ++счётПыли.current, id, rect: r }]);
        setЗаморожено(null);
      });
    },
    сработали: (ids, вылеты = []) => {
      const список = последние.current;
      ids.forEach((id, k) => {
        const i = список.findIndex((б) => б.id === id);
        const эл = места.current[i];
        if (i < 0 || !эл) return;
        // Вспышка и прыжок вправо (карта лежит за левым краем — выглядывает сильнее). Чуть позже цифр выигрыша:
        // всё сразу в одном кадре — и телефон дёргался на джекпоте
        setTimeout(() => эл.animate([
          { transform: "none", filter: "none" },
          { transform: "translateX(22px) rotate(-4deg) scale(1.08)", filter: "brightness(1.9) drop-shadow(0 0 10px rgba(255,230,150,.95))", offset: 0.3 },
          { transform: "translateX(8px) rotate(2deg)", filter: "brightness(1.3) drop-shadow(0 0 6px rgba(255,230,150,.6))", offset: 0.6 },
          { transform: "none", filter: "none" },
        ], { duration: 650, easing: "cubic-bezier(.2,.9,.3,1.2)" }), ПАУЗА_ВСПЫШКИ + k * 90);
        for (const в of вылеты.filter((x) => x.id === id && x.n > 0)) {
          const r = эл.getBoundingClientRect();
          if (r.width) setTimeout(() => setПолёты((п) => [...п, { ключ: ++счётПыли.current, от: r, имя: в.имя, n: в.n }]), k * 90 + 120);
        }
      });
    },
  }));

  const активные = заморожено ?? состояние.активные;
  const длина = карта * 1.4; // карта лежит боком
  const м = общийМножитель(состояние);
  const копирует = цельКопии({ ...состояние, активные });

  const открыть = () => {
    if (!активные.length) return;
    хаптикВыбор(); звук.sfx("карта");
    setОткрыта(true);
  };
  const закрыть = () => {
    звук.sfx("клик");
    setЗакрывается(true);
    setTimeout(() => { setОткрыта(false); setЗакрывается(false); }, 260);
  };

  const ширинаЭкрана = typeof window !== "undefined" ? Math.min(window.innerWidth, 520) : 390;
  const большая = Math.min(112, Math.floor((ширинаЭкрана - 48) / 3));

  return (
    <>
      {/* Стопка за левым краем */}
      <div ref={полка} className="absolute left-0 top-0" style={{ width: видно, height: шаг * 2 + карта }}>
        {Array.from({ length: КОЛЬЦО_БУСТОВ.максАктивных }, (_, i) => {
          const б = активные[i];
          const осталось = б ? спиновОсталось(б, ставка) : 0;
          return (
            <div
              key={i}
              ref={(эл) => { места.current[i] = эл; }}
              className="absolute"
              style={{ left: видно - длина, top: i * шаг, width: длина, height: карта, zIndex: i + 1 }}
            >
              {б && (
                <button
                  key={б.id + (приземлилась === б.id ? "-land" : "")}
                  type="button"
                  onClick={открыть}
                  className={`shelf-card relative block h-full w-full ${приземлилась === б.id ? "shelf-land" : ""} ${осталось <= 2 ? "dock-expire" : ""}`}
                  style={{ ["--tilt" as string]: `${НАКЛОН[i]}deg` }}
                >
                  <div className="absolute" style={{ left: (длина - карта) / 2, top: (карта - длина) / 2, transform: "rotate(90deg)" }}>
                    <BoostCard id={б.id} ширина={карта} мини />
                  </div>
                  <span className="absolute right-0.5 top-0.5 min-w-[16px] rounded-full bg-black/80 px-1 text-center text-[9px] font-black leading-[14px] text-white ring-1 ring-white/25">
                    {осталось}
                  </span>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {полёты.map((п) => (
        <ПолётНаграды key={п.ключ} от={п.от} имя={п.имя} n={п.n} onDone={() => setПолёты((все) => все.filter((x) => x.ключ !== п.ключ))} />
      ))}

      {пыль.map((п) => (
        <CardDust key={п.ключ} id={п.id} rect={п.rect} боком onDone={() => setПыль((все) => все.filter((x) => x.ключ !== п.ключ))} />
      ))}

      {/* Развёрнутые карты */}
      {открыта && createPortal(
        <div className="fixed inset-0 z-[95] flex flex-col items-center justify-center px-4" onClick={закрыть}>
          <div className={`absolute inset-0 bg-[rgba(6,5,12,.8)] backdrop-blur-sm ${закрывается ? "shelf-fade-out" : "boost-fade-in"}`} />
          <div className={`relative mb-4 text-center ${закрывается ? "shelf-fade-out" : "boost-title"}`}>
            {м > 1 && (
              <div className="text-[24px] font-black text-brand-yellow" style={{ textShadow: "0 3px 0 #7a4b00, 0 0 16px rgba(255,200,60,.5)" }}>
                {Т.бусты.итого(Number.isInteger(м) ? String(м) : м.toFixed(1))}
              </div>
            )}
            <div className="text-xs font-semibold text-white/60">
              {Т.бусты.кольцоПодпись(Math.floor(состояние.кольцо), КОЛЬЦО_БУСТОВ.очковНаКольцо)}
            </div>
          </div>
          <div className="relative flex items-start justify-center gap-3">
            {активные.map((б, i) => {
              const р = редкость(б.id);
              const осталось = спиновОсталось(б, ставка);
              return (
                <div
                  key={б.id}
                  className={`flex flex-col items-center ${закрывается ? "shelf-in" : "shelf-out"}`}
                  style={{ width: большая, animationDelay: закрывается ? "0ms" : `${i * 70}ms`, ["--sy" as string]: `${(i - 1) * 40}px` }}
                >
                  <BoostCard id={б.id} ширина={большая} наклон
                    низ={<span className="whitespace-nowrap rounded-full bg-black/55 px-1.5 py-px font-bold text-white/90" style={{ fontSize: большая * 0.07 }}>{Т.бусты.ещё(Т.бусты.спинов(осталось))}</span>} />
                  <div className="mt-2 w-full">
                    <div className="h-1 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, (б.бюджет / б.всего) * 100)}%`, background: ВИД_РЕДКОСТИ[р].цвет }} />
                    </div>
                    <div className="mt-1 text-center text-[10px] font-semibold" style={{ color: ВИД_РЕДКОСТИ[р].цвет }}>
                      {ВИД_РЕДКОСТИ[р].масть} {Т.бусты.редкость[р]}
                    </div>
                    {/* Что карта копит или копирует — под картой, а не поверх арта */}
                    {БУСТЫ[б.id].копирует && (
                      <div className="mt-1 text-center text-[10px] font-bold leading-tight text-amber-300">
                        {копирует ? Т.бусты.копирует(Т.бусты.карты[копирует.id].название) : Т.бусты.нечегоКопировать}
                      </div>
                    )}
                    {(б.утешение ?? 0) > 0 && <div className="mt-1 text-center text-[10px] font-bold leading-tight text-pink-300">{Т.бусты.утешениеКопится(Math.floor((б.утешение ?? 0) * 100))}</div>}
                    {(б.копилка ?? 0) > 0 && <div className="mt-1 text-center text-[10px] font-bold leading-tight text-pink-300">{Т.бусты.копилкаЛежит(Math.round(б.копилка!))}</div>}
                  </div>
                </div>
              );
            })}
          </div>
          <div className={`relative mt-5 max-w-[320px] text-center text-[10px] text-white/40 ${закрывается ? "shelf-fade-out" : "boost-fade-in"}`}>
            {Т.бусты.подсказкаСтавки(ставка)}
            <div className="mt-1">{Т.бусты.закрыть}</div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
});

export default BoostShelf;
