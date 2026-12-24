import { useEffect, useMemo, useRef, useState } from "react";
import { сокращённо } from "../lib/format";
import { useИвенты, выгода, итогиВыгоды, type ИтогиВыгоды, type Ивент, type IdИвента } from "../lib/events";
import { естьФайл, useАссеты } from "../lib/assets";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { трясти, меньшеДвижения } from "../lib/juice";
import { Иконка, Картинка } from "./Icon";
import { СейфКазны } from "./TreasurySafe";
import { АССЕТЫ, ИВЕНТЫ } from "../config";
import { отданоТорговцу, набегСнят, усилениеНабега, пощажён } from "../lib/merchant";
import { поСиле } from "../lib/economy";
import { useКазна, ставкаНалога } from "../lib/treasury";
import { БонусыЯрмарки, СнегЯрмарки, ФонЯрмарки } from "./Fair";
import { useNavigate } from "react-router-dom";
import { Т } from "../texts";
import { времяДо } from "./EventBar";

const ТИ = Т.ивенты;
export const путьБаннера = (id: IdИвента) => `assets/events/banner-${id}.jpg`;
/** Арт с прозрачным фоном поверх анимированного фона баннера (3:2, персонаж стоит на нижнем крае). */
export const путьАрта = (id: IdИвента) => `assets/events/art-${id}.webp`;

/** Искры, разлетающиеся из центра баннера при появлении окна. */
function ВзрывИскр({ цвет }: { цвет: string }) {
  const искры = useMemo(() => Array.from({ length: 22 }, (_, i) => {
    const угол = (i / 22) * Math.PI * 2 + Math.random() * 0.3;
    const р = 80 + Math.random() * 90;
    return { dx: Math.cos(угол) * р, dy: Math.sin(угол) * р, d: 0.18 + Math.random() * 0.12 };
  }), []);
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2">
      <span className="duel-impact-ring" style={{ ["--c" as any]: цвет, ["--d" as any]: ".15s", width: 120, height: 120 }} />
      {искры.map((и, i) => (
        <span key={i} className="duel-spark-burst" style={{ ["--dx" as any]: `${и.dx}px`, ["--dy" as any]: `${и.dy}px`, ["--c" as any]: цвет, ["--d" as any]: `${и.d}s` }} />
      ))}
    </div>
  );
}

/** Баннер: картинка из public/assets/events/, а пока её нет — нарисованная кодом заставка. */
function Баннер({ ивент }: { ивент: Ивент }) {
  useАссеты();
  const путь = путьБаннера(ивент.id);
  const есть = естьФайл(путь) === true;
  const арт = путьАрта(ивент.id);
  const естьАрт = естьФайл(арт) === true;
  return (
    <div className={`event-banner event-banner-${ивент.id}`}>
      {есть ? (
        <img src={"/" + путь} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <>
          {ивент.id === "fair" ? <ФонЯрмарки /> : <div className="event-banner-rays" />}
          {естьАрт ? (
            <img src={"/" + арт} alt="" className="event-banner-art" draggable={false} />
          ) : ивент.id === "treasury" ? (
            <СейфКазны вБаннере />
          ) : ивент.id === "angry-merchant" ? (
            <Картинка путь={АССЕТЫ.папки.персонажи + АССЕТЫ.персонажи.обменБлэкджек} fallback={<div className="event-banner-emoji">{ТИ.значки[ивент.id]}</div>} className="event-banner-merchant" />
          ) : (
            <div className="event-banner-emoji">{ТИ.значки[ивент.id]}</div>
          )}
        </>
      )}
      {ивент.id === "fair" && !есть && <СнегЯрмарки />}
      {ивент.враг && <div className="event-banner-glitch" />}
      <div className="event-banner-fade" />
    </div>
  );
}

/** Окно ивента: при старте (один раз), по тапу на плашку и с итогами после конца. */
export default function ОкноИвента({ ивент, итог, onЗакрыть }: { ивент: Ивент; итог: boolean; onЗакрыть: () => void }) {
  const { сейчас, набег } = useИвенты();
  const сцена = useRef<HTMLDivElement>(null);
  // «Налог на роскошь» — свой сине-голубой «банковский» стиль, хоть он и враг
  const цвет = ивент.id === "tax" || ивент.id === "treasury" ? "#8FD3FF" : ивент.враг ? "#ff4a3a" : ивент.id === "fair" ? "#7CFFB2" : "#FFD54A";

  useEffect(() => {
    const т = setTimeout(() => {
      трясти(сцена.current, итог ? 4 : 10, 420);
      хаптик("heavy");
      хаптикУведомление(ивент.враг && !итог ? "warning" : "success");
    }, меньшеДвижения() ? 0 : 260);
    return () => clearTimeout(т);
  }, []);

  // Личные числа события по силе игрока в экономике (отстающим щедрее, лидерам жёстче)
  const личное = итог ? null
    : ивент.id === "golden-slot" ? ТИ.дляВас[ивент.id](Math.round(поСиле(ИВЕНТЫ.золотойСлот.множительВыплат) * 100) / 100, Math.round(поСиле(ИВЕНТЫ.золотойСлот.бонусМиниИгр) * 100))
    : ивент.id === "tax" ? ТИ.дляВас[ивент.id](ставкаНалога())
    : null;
  // Рождественская казна: сумма, мой налог и выигрыш
  const казнаСобытие = ивент.id === "tax" || ивент.id === "treasury";
  const казна = useКазна();
  const navigate = useNavigate();
  const забрано = казна.попытки.reduce((а, п) => а + п.chips, 0);
  // Итоги: моя прибавка и сумма по всем игрокам (с сервера, пока грузится — с этого телефона)
  const [итоги, setИтоги] = useState<ИтогиВыгоды | null>(null);
  useEffect(() => {
    if (!итог) return;
    let живо = true;
    итогиВыгоды(ивент.id).then((и) => { if (живо) setИтоги(и); }, () => {});
    return () => { живо = false; };
  }, [итог, ивент.id]);
  const в = итог ? (итоги?.моя ?? выгода(ивент.id)) : null;
  const все = итоги?.все && итоги.все.players > 0 ? итоги.все : null;
  const строкиВсех = все ? ([["chips", "фишки"], ["tickets", "билеты"], ["hearts", "хэпэшки"]] as const).filter(([к]) => все[к] > 0) : [];
  // «Месть торговца»: сколько отдано по расписке и сколько набегов пережито
  const отдано = итог && ивент.id === "angry-merchant" ? отданоТорговцу() : null;
  const строкиОтдано = отдано ? ([["chips", "фишки"], ["tickets", "билеты"], ["hearts", "хэпэшки"]] as const).filter(([к]) => отдано[к] > 0) : [];
  const набегов = итог && ивент.id === "angry-merchant" ? ивент.набеги.filter((н) => н.начало < сейчас).length : 0;
  const строкиВыгоды = в ? ([["chips", "фишки"], ["tickets", "билеты"], ["hearts", "хэпэшки"]] as const).filter(([к]) => в[к] > 0) : [];

  return (
    <div className="event-backdrop fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-black/80 p-4">
      <div ref={сцена} className="w-full max-w-sm">
        <div className={`event-modal event-modal-${ивент.id} ${ивент.враг ? "event-modal-enemy" : ""} relative overflow-hidden`}>
          <Баннер ивент={ивент} />
          {!итог && <ВзрывИскр цвет={цвет} />}
          <div className="event-flash pointer-events-none absolute inset-0" />
          <div className="relative px-5 pb-5 pt-3 text-center">
            <div className="event-kicker">{итог ? ТИ.итогЗаголовок : ТИ.начался}</div>
            <h2 className="event-title mt-1">{ТИ.названия[ивент.id]}</h2>
            {итог ? (
              <>
                <p className="mt-2 text-sm text-white/80">{ТИ.итоги[ивент.id]}</p>
                {набегов > 0 && <p className="mt-1 text-xs text-white/60">{Т.ивенты.торговец.итогНабеги(набегов)}</p>}
                {ивент.id === "tax" && казна.налог > 0 && <p className="mt-2 flex items-center justify-center gap-1 text-sm text-white/80">{ТИ.казна.выЗаплатили} <b>{казна.налог.toLocaleString("ru-RU")}</b><Иконка имя="фишки" размер={16} /></p>}
                {ивент.id === "treasury" && забрано > 0 && <p className="mt-2 flex items-center justify-center gap-1 text-sm text-white/80">{ТИ.казна.выЗабрали} <b className="text-yellow-300">{забрано.toLocaleString("ru-RU")}</b><Иконка имя="фишки" размер={16} /></p>}
                {строкиОтдано.length > 0 && (
                  <div className="mt-3">
                    <div className="text-xs text-white/60">{Т.ивенты.торговец.отдано}</div>
                    <div className="mt-1 flex items-center justify-center gap-4">
                      {строкиОтдано.map(([к, иконка]) => (
                        <span key={к} className="flex items-center gap-1 text-xl font-black text-red-300">−{отдано![к]}<Иконка имя={иконка} размер={22} /></span>
                      ))}
                    </div>
                  </div>
                )}
                {строкиВыгоды.length > 0 && (
                  <div className="mt-3">
                    <div className="text-xs text-white/60">{ивент.id === "fair" ? ТИ.ярмарка.принесла : ТИ.принёсСверху}</div>
                    <div className="mt-1 flex items-center justify-center gap-4">
                      {строкиВыгоды.map(([к, иконка]) => (
                        <span key={к} className="event-gain flex items-center gap-1 text-2xl font-black">+{в![к].toLocaleString("ru-RU")}<Иконка имя={иконка} размер={24} /></span>
                      ))}
                    </div>
                  </div>
                )}
                {строкиВсех.length > 0 && (
                  <div className="mt-3 rounded-2xl bg-white/5 p-2">
                    <div className="text-[11px] text-white/55">{ТИ.всемСверху(все!.players)}</div>
                    <div className="mt-0.5 flex items-center justify-center gap-4">
                      {строкиВсех.map(([к, иконка]) => (
                        <span key={к} className="flex items-center gap-1 text-lg font-black text-white/90">+{все![к].toLocaleString("ru-RU")}<Иконка имя={иконка} размер={18} /></span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                {ТИ.описания[ивент.id].map((строка, i) => (
                  <p key={i} className={`text-sm ${i === 0 ? "mt-2 text-white/90" : "mt-1 text-white/60"}`}>{строка}</p>
                ))}
                {личное && (
                  <>
                    <p className="event-personal mt-2 text-sm font-bold" style={{ color: цвет }}>{личное}</p>
                    {ивент.id !== "tax" && <p className="mt-0.5 text-[11px] leading-snug text-white/45">{ивент.id === "golden-slot" ? ТИ.силаПодсказкаЗолото : ТИ.силаПодсказка}</p>}
                  </>
                )}
                {ивент.id === "fair" && <БонусыЯрмарки />}
                {/* «Месть торговца»: какое проклятье действует сейчас */}
                {ивент.id === "angry-merchant" && набег && (
                  <div className="mt-3 rounded-2xl border border-red-500/30 bg-red-950/40 p-2.5">
                    <div className="text-[11px] uppercase tracking-wide text-red-200/60">{ТИ.проклятьеСейчас}</div>
                    <div className="mt-0.5 text-lg font-black text-red-200">😈 {ТИ.набеги[набег.вид]}</div>
                    <p className="mt-0.5 text-xs leading-snug text-white/70">{ТИ.набегиОписание[набег.вид]}</p>
                    {(набегСнят() || усилениеНабега() > 1 || ((набег.вид === "exchange-closed" || набег.вид === "no-records") && пощажён())) && (
                      <p className="mt-1 text-xs font-bold text-amber-200">{набегСнят() ? ТИ.проклятьеСнято : усилениеНабега() > 1 ? ТИ.проклятьеУсилено : ТИ.проклятьеПощада}</p>
                    )}
                    <div className="mt-1 text-[11px] text-white/50">{ТИ.проклятьеДо}: <b className="tabular-nums">{времяДо(набег.конец - сейчас)}</b></div>
                  </div>
                )}
                {казнаСобытие && казна.банк !== null && (
                  <div className="mt-3 rounded-2xl bg-white/5 p-2">
                    <div className="text-[11px] text-white/55">{ивент.id === "treasury" ? ТИ.казна.наКону : ТИ.казна.вКазне}</div>
                    <div className="flex items-center justify-center gap-1 text-2xl font-black" style={{ color: ивент.id === "treasury" ? "#FFD54A" : цвет }}>{сокращённо(казна.банк)}<Иконка имя="фишки" размер={22} /></div>
                    {ивент.id === "tax" && казна.налог > 0 && <div className="text-[11px] text-white/55">{ТИ.казна.выЗаплатили} {казна.налог.toLocaleString("ru-RU")}</div>}
                  </div>
                )}
                {ивент.id === "treasury" && (
                  <button onClick={() => { onЗакрыть(); navigate("/games/starfall"); }} className="event-ok mt-3 w-full">💰 {ТИ.казна.вИгру}</button>
                )}
                <div className="event-timer mt-3">{ТИ.доКонца}: <b className="tabular-nums">{времяДо(ивент.конец - сейчас)}</b></div>
              </>
            )}
            {/* в розыгрыше главная кнопка — «Собрать лут», «Понятно» — тихая */}
            <button onClick={onЗакрыть} className={`event-ok mt-4 w-full ${ивент.id === "treasury" && !итог ? "event-ok-quiet" : ""}`}>{ТИ.понятно}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Атмосфера идущего ивента поверх всех экранов: частицы в цвет ивента (не мешают нажатиям). */
export function АтмосфераИвента({ id, безЧастиц = false }: { id: IdИвента; безЧастиц?: boolean }) {
  const частицы = useMemo(() => Array.from({ length: 18 }, () => ({
    left: Math.random() * 100, size: 2 + Math.random() * 3, dur: 7 + Math.random() * 7, delay: -Math.random() * 14, sway: (Math.random() * 2 - 1) * 30,
  })), []);
  return (
    <div className={`event-atmo event-atmo-${id} pointer-events-none fixed inset-0 z-[30] overflow-hidden`}>
      <div className="event-atmo-glow" />
      {!безЧастиц && частицы.map((ч, i) => (
        <span key={i} className="event-dust" style={{ left: `${ч.left}%`, width: ч.size, height: ч.size, ["--dur" as any]: `${ч.dur}s`, ["--delay" as any]: `${ч.delay}s`, ["--sway" as any]: `${ч.sway}px` }} />
      ))}
    </div>
  );
}
