// Активные карты-усилители: лежат боком и выглядывают из-за левого края экрана рядом с кнопкой Spin.
// Тап — карты выезжают и разворачиваются, видно их свойства и сколько они ещё проработают.
import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { КОЛЬЦО_БУСТОВ, БУСТЫ, type ИдБуста } from "../config";
import { СостояниеБустов, АктивныйБуст, спиновОсталось, общийМножитель, редкость, цельКопии } from "../game/boosts";
import CardDust from "./CardDust";
import BoostCard, { ВИД_РЕДКОСТИ } from "./BoostCard";
import { Т } from "../texts";
import { звук } from "../lib/sound";
import { хаптикВыбор } from "../lib/haptic";

export interface ПолкаБустов {
  /** Куда прилетает карта: место на полке (null — середина полки). */
  место: (i: number | null) => DOMRect | null;
  /**
   * Карта рассыпается в пыль (бомба или замена). Пока «когда» не выполнится, полка показывает
   * карты как до изменения (например, пока крутятся барабаны), потом карта рассыпается.
   */
  рассыпать: (id: ИдБуста, когда?: Promise<unknown>) => void;
}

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
                    низ={<>
                      <span className="rounded-full bg-black/45 px-2 py-0.5 font-bold text-white/90" style={{ fontSize: большая * 0.08 }}>{Т.бусты.ещё(Т.бусты.спинов(осталось))}</span>
                      {БУСТЫ[б.id].копирует && <span className="mt-0.5 rounded-full bg-amber-400/80 px-2 py-0.5 font-bold text-black" style={{ fontSize: большая * 0.08 }}>{копирует ? Т.бусты.копирует(Т.бусты.карты[копирует.id].название) : Т.бусты.нечегоКопировать}</span>}
                      {(б.копилка ?? 0) > 0 && <span className="mt-0.5 rounded-full bg-pink-500/70 px-2 py-0.5 font-bold text-white" style={{ fontSize: большая * 0.08 }}>{Т.бусты.копилкаЛежит(Math.round(б.копилка!))}</span>}
                    </>} />
                  <div className="mt-2 w-full">
                    <div className="h-1 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, (б.бюджет / б.всего) * 100)}%`, background: ВИД_РЕДКОСТИ[р].цвет }} />
                    </div>
                    <div className="mt-1 text-center text-[10px] font-semibold" style={{ color: ВИД_РЕДКОСТИ[р].цвет }}>
                      {ВИД_РЕДКОСТИ[р].масть} {Т.бусты.редкость[р]}
                    </div>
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
