// Тултип активных карт-усилителей: карты лежат в левом краю, справа — итоговый множитель и кольцо.
// Тап — тултип разворачивается и показывает подробности каждой карты и сколько она ещё проработает.
import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { КОЛЬЦО_БУСТОВ, ИдБуста } from "../config";
import { СостояниеБустов, спиновОсталось, общийМножитель, редкость } from "../game/boosts";
import BoostCard, { ВИД_РЕДКОСТИ } from "./BoostCard";
import { Т } from "../texts";
import { звук } from "../lib/sound";
import { хаптикВыбор } from "../lib/haptic";

export interface ТултипБустов {
  /** Куда прилетает карта: место в левом краю тултипа (null — середина тултипа). */
  место: (i: number | null) => DOMRect | null;
}

const МИНИ = 34; // ширина карты в тултипе, px

const BoostBar = forwardRef<ТултипБустов, { состояние: СостояниеБустов; ставка: number; приземлилась?: ИдБуста | null }>(
  function BoostBar({ состояние, ставка, приземлилась }, ref) {
    const [открыт, setОткрыт] = useState(false);
    const корень = useRef<HTMLDivElement>(null);
    const места = useRef<(HTMLDivElement | null)[]>([]);

    useImperativeHandle(ref, () => ({
      место: (i) => {
        корень.current?.scrollIntoView({ block: "nearest" });
        const эл = i === null ? корень.current : места.current[Math.min(i, КОЛЬЦО_БУСТОВ.максАктивных - 1)];
        return эл?.getBoundingClientRect() ?? null;
      },
    }));

    const { активные, кольцо } = состояние;
    const м = общийМножитель(состояние);
    const всего = КОЛЬЦО_БУСТОВ.очковНаКольцо;
    const мСтрока = Number.isInteger(м) ? String(м) : м.toFixed(1);

    return (
      <div
        ref={корень}
        className="boost-bar relative mb-3 cursor-pointer rounded-2xl border border-white/10 bg-black/45 backdrop-blur-md"
        style={{ boxShadow: активные.length ? "0 0 0 1px rgba(255,200,80,.18), 0 8px 24px rgba(0,0,0,.45)" : "0 8px 24px rgba(0,0,0,.35)" }}
        onClick={() => { хаптикВыбор(); звук.sfx("клик"); setОткрыт((о) => !о); }}
      >
        {/* Хвостик тултипа к автомату */}
        <div className="absolute -top-[6px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-l border-t border-white/10 bg-[#141317]" />

        <div className="flex items-center gap-3 px-2.5 py-2">
          {/* Левый край: три места под карты */}
          <div className="flex shrink-0 items-center gap-1.5">
            {Array.from({ length: КОЛЬЦО_БУСТОВ.максАктивных }, (_, i) => {
              const б = активные[i];
              const осталось = б ? спиновОсталось(б, ставка) : 0;
              return (
                <div key={i} ref={(эл) => { места.current[i] = эл; }} className="relative" style={{ width: МИНИ, height: МИНИ * 1.4 }}>
                  {б ? (
                    <div key={б.id + (приземлилась === б.id ? "-land" : "")} className={`${приземлилась === б.id ? "dock-land" : ""} ${осталось <= 2 ? "dock-expire" : ""}`}>
                      <BoostCard id={б.id} ширина={МИНИ} мини />
                      <span className="absolute -bottom-1 -right-1 min-w-[16px] rounded-full bg-black/85 px-1 text-center text-[9px] font-black leading-[14px] text-white ring-1 ring-white/20">
                        {осталось}
                      </span>
                    </div>
                  ) : (
                    <div className="h-full w-full rounded-[4px] border border-dashed border-white/15 bg-white/[0.03]" />
                  )}
                </div>
              );
            })}
          </div>

          {/* Справа: множитель и кольцо */}
          <div className="min-w-0 flex-1">
            {активные.length ? (
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-[15px] font-black text-brand-yellow" style={{ textShadow: "0 0 10px rgba(255,200,60,.45)" }}>
                  {м > 1 ? Т.бусты.итого(мСтрока) : Т.бусты.карты[активные[0].id].название}
                </span>
                <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-white/45">{Т.бусты.активных(активные.length)}</span>
              </div>
            ) : (
              <div className="truncate text-[11px] font-semibold leading-tight text-white/60">{Т.бусты.пусто}</div>
            )}
            <div className="mt-1 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, (кольцо / всего) * 100)}%`, background: "linear-gradient(90deg, #ffe066, #ff9f1c, #ff3d6e)" }} />
              </div>
              <span className="shrink-0 text-[10px] font-bold tabular-nums text-white/50">
                {состояние.выбор ? Т.бусты.ждётВыбора : Т.бусты.кольцо(Math.floor(кольцо), всего)}
              </span>
            </div>
          </div>
          <span className={`shrink-0 text-xs text-white/40 transition-transform duration-300 ${открыт ? "rotate-180" : ""}`}>▾</span>
        </div>

        {/* Развёрнутая часть: подробности карт */}
        <div className={`boost-bar-body ${открыт ? "open" : ""}`}>
          <div>
            <div className="boost-unfold flex flex-col gap-2 px-2.5 pb-2.5">
              {активные.length === 0 && <div className="text-xs text-white/50">{Т.бусты.пусто}</div>}
              {активные.map((б) => {
                const т = Т.бусты.карты[б.id];
                const р = редкость(б.id);
                const осталось = спиновОсталось(б, ставка);
                return (
                  <div key={б.id} className="flex items-center gap-2.5 rounded-xl bg-white/[0.05] p-2">
                    <BoostCard id={б.id} ширина={40} мини />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[13px] font-black" style={{ color: ВИД_РЕДКОСТИ[р].цвет }}>{т.название}</span>
                        <span className="shrink-0 text-[10px] font-semibold text-white/45">{ВИД_РЕДКОСТИ[р].масть} {Т.бусты.редкость[р]}</span>
                      </div>
                      <div className="text-[11px] leading-snug text-white/75">{т.описание}</div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, (б.бюджет / б.всего) * 100)}%`, background: ВИД_РЕДКОСТИ[р].цвет }} />
                        </div>
                        <span className="shrink-0 text-[10px] font-bold text-white/60">{Т.бусты.ещё(Т.бусты.спинов(осталось))}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className="text-center text-[10px] text-white/40">{Т.бусты.подсказкаСтавки(ставка)}</div>
            </div>
          </div>
        </div>
      </div>
    );
  },
);

export default BoostBar;
