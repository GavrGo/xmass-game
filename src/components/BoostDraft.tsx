// Выбор карты-усилителя, когда кольцо вокруг слота заполнилось.
// Карты вылетают снизу и переворачиваются. Тап — карта приподнимается и показывает подробности,
// второй тап (или «Взять») — остальные улетают, а выбранная затягивается в тултип активных карт.
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { БУСТЫ, ИдБуста } from "../config";
import { СостояниеБустов, чтоБудет, редкость, спиновОсталось, описание, перкиБустов } from "../game/boosts";
import BoostCard, { ВИД_РЕДКОСТИ } from "./BoostCard";
import Водоворот from "./Swirl";
import { Т } from "../texts";
import { звук } from "../lib/sound";
import { хаптик, хаптикВыбор } from "../lib/haptic";

type Фаза = "раздача" | "выбор" | "уход";

export default function BoostDraft({
  карты, состояние, ставка, цель, onВзять, onПропуск,
}: {
  карты: ИдБуста[];
  состояние: СостояниеБустов;
  ставка: number;                       // текущая ставка слота
  цель: (место: number | null) => DOMRect | null; // куда лететь: место в тултипе (null — в середину тултипа)
  onВзять: (id: ИдБуста, заменить?: number) => void;
  onПропуск: () => void;
}) {
  const [фаза, setФаза] = useState<Фаза>("раздача");
  const [выбрана, setВыбрана] = useState<ИдБуста | null>(null);
  const [замена, setЗамена] = useState(false);
  const [улетела, setУлетела] = useState<ИдБуста | null>(null);
  const [фонГаснет, setФонГаснет] = useState(false);
  const карточки = useRef<Record<string, HTMLDivElement | null>>({});
  const ставкаКарт = состояние.выбор?.ставка ?? 1;

  const ширинаЭкрана = typeof window !== "undefined" ? window.innerWidth : 390;
  // До 4 карт — в один ряд; 5 и больше («Крапленая колода» + Ctrl+C) — в два ряда по 3
  const колонок = карты.length > 4 ? 3 : Math.max(3, карты.length);
  const w = Math.min(124, Math.floor((Math.min(ширинаЭкрана, 520) - 32 - 12 * (колонок - 1)) / колонок));

  // Раздача: звук и вибрация на каждую карту
  useEffect(() => {
    const таймеры = карты.map((_, i) => setTimeout(() => { звук.sfx("карта"); хаптик("light"); }, 120 + i * 130));
    if (карты.some((id) => редкость(id) === "легендарный")) таймеры.push(setTimeout(() => звук.sfx("выигрыш3"), 120 + карты.length * 130));
    таймеры.push(setTimeout(() => setФаза("выбор"), 120 + карты.length * 130 + 450));
    return () => таймеры.forEach(clearTimeout);
  }, []);

  const выбрать = (id: ИдБуста) => {
    if (фаза !== "выбор") return;
    if (выбрана === id && !замена) { подтвердить(id); return; }
    хаптикВыбор();
    звук.sfx("клик");
    setВыбрана(id);
    setЗамена(false);
  };

  const подтвердить = (id: ИдБуста, заменить?: number) => {
    const что = чтоБудет(состояние, id);
    if (что === "замена" && заменить === undefined) { setЗамена(true); хаптикВыбор(); return; }
    setФаза("уход");
    setУлетела(id);
    хаптик("medium");
    звук.sfx("бонус");
    const место = что === "сразу" ? null
      : что === "продлит" ? состояние.активные.findIndex((б) => б.id === id)
      : что === "замена" ? заменить!
      : состояние.активные.length;
    const эл = карточки.current[id];
    const откуда = эл?.getBoundingClientRect();
    // Даём остальным картам улететь, потом выбранную тянем в тултип
    setTimeout(() => {
      setФонГаснет(true);
      const куда = цель(место);
      if (!эл || !откуда || !куда || !эл.animate) { onВзять(id, заменить); return; }
      const dx = куда.left + куда.width / 2 - (откуда.left + откуда.width / 2);
      const dy = куда.top + куда.height / 2 - (откуда.top + откуда.height / 2);
      // На полке карта лежит боком: её ширина = высота места
      const s = куда.height / откуда.width;
      const боком = место === null ? 0 : 90;
      const полёт = эл.animate(
        [
          { transform: "translate(0,0) scale(1.08) rotate(0deg)", filter: "brightness(1.6)" },
          { transform: `translate(${dx * 0.35}px, ${dy * 0.2 - 40}px) scale(${0.75}) rotate(-12deg)`, filter: "brightness(1.3)", offset: 0.35 },
          { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(${боком}deg)`, filter: "brightness(1)", opacity: место === null ? 0 : 1 },
        ],
        { duration: 520, easing: "cubic-bezier(.55,.05,.35,1)", fill: "forwards" },
      );
      полёт.onfinish = () => onВзять(id, заменить);
    }, 260);
  };

  const подробно = выбрана ? Т.бусты.карты[выбрана] : null;
  const чтоВыбрана = выбрана ? чтоБудет(состояние, выбрана) : null;
  const тёмный = выбрана ? редкость(выбрана) === "проклятый" : false;

  // Длительность карты в спинах на текущей ставке
  const длительность = (id: ИдБуста) => Math.max(1, Math.round((БУСТЫ[id].спинов * перкиБустов().длительность * ставкаКарт) / Math.max(1, ставка, ставкаКарт)));

  return (
    <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-4" style={{ touchAction: "manipulation" }}>
      <div className="boost-backdrop boost-fade-in overflow-hidden" style={{ opacity: фонГаснет ? 0 : 1, transition: "opacity .35s" }}>
        <Водоворот вид={тёмный ? "cursed" : "draft"} />
      </div>

      <div className="relative flex w-full max-w-[520px] flex-col items-center">
        <div className={`boost-title text-center transition-opacity ${фаза === "уход" ? "opacity-0" : ""}`}>
          <div className="text-[26px] font-black tracking-wide text-brand-yellow" style={{ textShadow: "0 3px 0 #7a4b00, 0 0 18px rgba(255,200,60,.6)" }}>
            {Т.бусты.заголовок}
          </div>
          <div className="mt-0.5 text-sm font-semibold text-white/75">{Т.бусты.подзаголовок}</div>
        </div>

        {/* Карты */}
        <div className="mx-auto mt-6 flex flex-wrap items-end justify-center gap-3" style={{ minHeight: w * 1.4 + 24, maxWidth: колонок * w + 12 * (колонок - 1) + 1 }}>
          {карты.map((id, i) => {
            const середина = (карты.length - 1) / 2;
            const сдвиг = i - середина;
            const это = выбрана === id;
            const уходит = фаза === "уход" && улетела !== id;
            const что = чтоБудет(состояние, id);
            const стиль: CSSProperties = {
              ["--dx" as string]: `${-сдвиг * 60}px`,
              ["--r0" as string]: `${сдвиг * 18 - 10}deg`,
              ["--ax" as string]: `${сдвиг === 0 ? 0 : сдвиг * 70}vw`,
              ["--ay" as string]: сдвиг === 0 ? "80vh" : "30vh",
              ["--ar" as string]: `${сдвиг * 50 + 20}deg`,
              animationDelay: фаза === "раздача" ? `${120 + i * 130}ms` : undefined,
              zIndex: это ? 5 : 1,
            };
            return (
              <div key={id} className={фаза === "раздача" ? "bcard-deal" : уходит ? "bcard-away" : ""} style={стиль}>
                <div
                  ref={(эл) => { карточки.current[id] = эл; }}
                  style={{
                    transform: это && фаза !== "уход" ? "translateY(-16px) scale(1.07)" : "none",
                    transition: "transform .2s cubic-bezier(.2,.9,.3,1.3), filter .2s",
                    filter: выбрана && !это && фаза !== "уход" ? "brightness(.55) saturate(.7)" : "none",
                  }}
                >
                  <div className={фаза === "выбор" && !это ? "bcard-float" : это ? "bcard-pick" : ""} style={{ ["--tilt" as string]: `${сдвиг * 1.5}deg`, animationDelay: `${i * 0.35}s` }}>
                    <BoostCard
                      id={id}
                      ширина={w}
                      наклон
                      onClick={() => выбрать(id)}
                      низ={
                        <div className="flex flex-col items-end gap-0.5">
                          {что === "продлит" && (
                            <span className="rounded-full bg-white/90 px-1.5 font-black text-black" style={{ fontSize: w * 0.07 }}>{Т.бусты.продлит}</span>
                          )}
                          <span className="rounded-full bg-black/45 px-2 py-0.5 font-bold text-white/90" style={{ fontSize: w * 0.08 }}>
                            {БУСТЫ[id].спинов ? Т.бусты.спинов(длительность(id)) : Т.бусты.сразу}
                          </span>
                        </div>
                      }
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Подробности выбранной карты / выбор замены */}
        <div className={`mt-5 w-full transition-opacity ${фаза === "уход" ? "opacity-0" : ""}`} style={{ minHeight: 132 }}>
          {подробно && выбрана && !замена && (
            <div key={выбрана} className="boost-panel mx-auto max-w-[360px] rounded-2xl border border-white/10 bg-black/55 p-3 text-center backdrop-blur-md">
              <div className="text-[11px] font-bold uppercase tracking-widest" style={{ color: ВИД_РЕДКОСТИ[редкость(выбрана)].цвет }}>
                {ВИД_РЕДКОСТИ[редкость(выбрана)].масть} {Т.бусты.редкость[редкость(выбрана)]}
              </div>
              <div className="mt-0.5 text-lg font-black">{подробно.значок} {подробно.название}</div>
              <div className="mt-1 text-sm text-white/80">{описание(выбрана)}</div>
              <div className="mt-1 text-xs text-white/55">
                {БУСТЫ[выбрана].спинов ? Т.бусты.спинов(длительность(выбрана)) + (ставкаКарт !== ставка ? ` · ${Т.бусты.ставкаКарты(Math.round(ставкаКарт))}` : "") : Т.бусты.сразуОписание}
              </div>
              <button className="btn mt-3 w-full !py-2.5 bg-brand-yellow font-black text-black" onClick={() => подтвердить(выбрана)}>
                {чтоВыбрана === "продлит" ? Т.бусты.продлит : чтоВыбрана === "замена" ? Т.бусты.заменить : Т.бусты.взять}
              </button>
            </div>
          )}
          {замена && выбрана && (
            <div className="boost-panel mx-auto max-w-[360px] rounded-2xl border border-white/10 bg-black/60 p-3 text-center backdrop-blur-md">
              <div className="text-sm font-bold">{Т.бусты.заменитьЗаголовок}</div>
              <div className="mt-3 flex justify-center gap-3">
                {состояние.активные.map((б, i) => (
                  <button key={б.id} className="flex flex-col items-center gap-1 active:scale-95" onClick={() => подтвердить(выбрана, i)}>
                    <BoostCard id={б.id} ширина={46} мини />
                    <span className="max-w-[72px] text-[10px] font-semibold leading-tight text-white/80">{Т.бусты.карты[б.id].название}</span>
                    <span className="text-[10px] text-white/50">{Т.бусты.ещё(Т.бусты.спинов(спиновОсталось(б, ставка)))}</span>
                  </button>
                ))}
              </div>
              <button className="mt-3 text-xs font-semibold text-white/60" onClick={() => setЗамена(false)}>{Т.бусты.отмена}</button>
            </div>
          )}
        </div>

        <button
          className={`mt-2 rounded-full border border-white/15 px-5 py-2 text-xs font-bold text-white/60 transition-opacity active:scale-95 ${фаза === "уход" ? "opacity-0" : ""}`}
          onClick={() => { if (фаза === "выбор") { звук.sfx("клик"); onПропуск(); } }}
        >
          {Т.бусты.пропустить}
        </button>
      </div>
    </div>
  );
}
