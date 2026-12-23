import { useState } from "react";
import { useUser } from "../store/UserContext";
import { ЧЁРНЫЙ_РЫНОК, АССЕТЫ, type ИдБуста } from "../config";
import { ПРЕФИКС_КАРТЫ, купленныеКарты, описание, редкость } from "../game/boosts";
import BoostCard, { ВИД_РЕДКОСТИ } from "./BoostCard";
import { Т } from "../texts";
import { звук } from "../lib/sound";
import { хаптик } from "../lib/haptic";
import { естьАртефакт, КЛЮЧИ_АРТЕФАКТОВ } from "../game/artifacts";
import type { КлючАртефакта } from "../game/artifacts";
import { Иконка, Картинка } from "./Icon";
import Искры from "./Sparks";
import { сНаценкой, useНабег } from "../lib/merchant";
import { ЦенаСНаценкой } from "./MerchantSeal";
import { ЛентаЯрмарки } from "./Fair";
import { добавитьВыгоду, скидкаЯрмарки } from "../lib/events";
import { ОСОБЫЕ } from "../game/dice";
import { костиВ3D, купленныеКости, ценаКости, ПРЕФИКС_КОСТИ } from "../lib/dice";

const ТЧ = Т.чёрныйРынок;

/** Мистическая вкладка в самом низу магазина: артефакты за хэпэшки, покупаются один раз. */
export default function ЧёрныйРынок() {
  const { user, change } = useUser();
  useНабег(); // «Месть торговца»: наценка на товары
  const [открыт, setОткрыт] = useState(false);
  const [занят, setЗанят] = useState(false);
  const [ошибка, setОшибка] = useState("");
  const [новый, setНовый] = useState<КлючАртефакта | null>(null);
  const [новаяКарта, setНоваяКарта] = useState<ИдБуста | null>(null);
  const [новыйКубик, setНовыйКубик] = useState<string | null>(null);
  if (!user) return null;

  /** Скидка Ярмарки — в её итоги. */
  const запомнитьСкидку = (обычная: number, цена: number) => { if (цена < обычная) добавитьВыгоду("fair", { hearts: обычная - цена }); };

  const купить = async (ключ: КлючАртефакта) => {
    const обычная = ЧЁРНЫЙ_РЫНОК.артефакты[ключ].цена;
    const цена = сНаценкой(обычная);
    if (занят || естьАртефакт(user, ключ) || user.hearts < цена) return;
    setЗанят(true);
    setОшибка("");
    try {
      await change({ hearts: -цена }, { artifacts: [...(user.artifacts ?? []), ключ] });
      запомнитьСкидку(обычная, цена);
      setНовый(ключ);
      звук.sfx("прокачка"); // ← куплен товар с чёрного рынка
      хаптик("medium");
    } catch (e: any) {
      setОшибка(ТЧ.ошибка(e?.message ?? ""));
      звук.sfx("ошибка");
    }
    setЗанят(false);
  };

  // Особые кости — только для 3D-стола (пока он включается в админке), цена — доля хэпэшек игрока
  const костиКуплены = купленныеКости(user.artifacts);
  const купитьКость = async (id: string) => {
    const обычная = ценаКости(id, user.hearts);
    const цена = ценаКости(id, user.hearts, сНаценкой);
    if (занят || костиКуплены.includes(id) || user.hearts < цена) return;
    setЗанят(true);
    setОшибка("");
    try {
      await change({ hearts: -цена }, { artifacts: [...(user.artifacts ?? []), ПРЕФИКС_КОСТИ + id] });
      запомнитьСкидку(обычная, цена);
      setНовыйКубик(id);
      звук.sfx("прокачка");
      хаптик("medium");
    } catch (e: any) {
      setОшибка(ТЧ.ошибка(e?.message ?? ""));
      звук.sfx("ошибка");
    }
    setЗанят(false);
  };

  const картыРынка = Object.keys(ЧЁРНЫЙ_РЫНОК.карты) as ИдБуста[];
  const куплены = купленныеКарты(user.artifacts);
  const купитьКарту = async (id: ИдБуста) => {
    const обычная = ЧЁРНЫЙ_РЫНОК.карты[id]?.цена ?? Infinity;
    const цена = сНаценкой(обычная);
    if (занят || куплены.includes(id) || user.hearts < цена) return;
    setЗанят(true);
    setОшибка("");
    try {
      await change({ hearts: -цена }, { artifacts: [...(user.artifacts ?? []), ПРЕФИКС_КАРТЫ + id] });
      запомнитьСкидку(обычная, цена);
      setНоваяКарта(id);
      звук.sfx("прокачка");
      хаптик("medium");
    } catch (e: any) {
      setОшибка(ТЧ.ошибка(e?.message ?? ""));
      звук.sfx("ошибка");
    }
    setЗанят(false);
  };

  return (
    <section
      className="relative mt-6 overflow-hidden rounded-3xl border border-purple-500/30"
      style={{ background: "linear-gradient(160deg,#170a22 0%,#0b0610 58%,#16081a 100%)" }}
    >
      <div className="bm-aura pointer-events-none absolute inset-0" />
      <Искры количество={открыт ? 12 : 6} цвет="168,85,247" />

      <button onClick={() => { звук.sfx("клик"); setОткрыт((о) => !о); }} className="relative flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="bm-flicker text-2xl leading-none">🕯️</span>
        <div className="min-w-0">
          <div className="bm-title text-base font-extrabold tracking-wide">{ТЧ.заголовок}</div>
          <div className="text-[11px] leading-snug text-purple-200/60">{ТЧ.подзаголовок}</div>
        </div>
        {скидкаЯрмарки() > 0 && <span className="fair-plate ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold">🎄 −{скидкаЯрмарки()}%</span>}
        <span className={`${скидкаЯрмарки() > 0 ? "" : "ml-auto"} text-purple-200/70 transition-transform duration-300`} style={{ transform: открыт ? "rotate(180deg)" : "none" }}>▾</span>
      </button>

      {открыт && (
        <div className="bm-open relative flex flex-col gap-2 px-3 pb-3">
          <ЛентаЯрмарки />
          {КЛЮЧИ_АРТЕФАКТОВ.map((ключ) => {
            const т = ТЧ.артефакты[ключ];
            const цена = ЧЁРНЫЙ_РЫНОК.артефакты[ключ].цена;
            const есть = естьАртефакт(user, ключ);
            return (
              <div key={ключ} className={`relative flex items-center gap-3 rounded-2xl border bg-black/40 p-3 ${новый === ключ ? "bm-bought border-amber-300/60" : "border-purple-400/20"}`}>
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-purple-900/30 text-3xl ring-1 ring-purple-300/20">
                  <Картинка путь={`${АССЕТЫ.папки.иконки}artifact-${ключ}.png`} fallback={<span>{т.значок}</span>} className="h-full w-full object-contain" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold leading-tight">{т.название}</div>
                  <p className="mt-0.5 text-[11px] leading-snug text-purple-100/60">{т.описание}</p>
                </div>
                {есть ? (
                  <span className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-purple-200">{ТЧ.куплено}</span>
                ) : (
                  <button
                    onClick={() => купить(ключ)}
                    disabled={занят || user.hearts < сНаценкой(цена)}
                    className="btn bm-buy flex shrink-0 items-center gap-1.5 !rounded-xl !px-3 !py-2 text-sm disabled:opacity-35 disabled:saturate-0 disabled:shadow-none"
                  >
                    <Иконка имя="хэпэшки" размер={16} />
                    <ЦенаСНаценкой цена={цена} />
                  </button>
                )}
              </div>
            );
          })}

          {костиВ3D() && <>
            <div className="mt-2 px-1">
              <div className="bm-title text-sm font-extrabold tracking-wide">{ТЧ.костиЗаголовок}</div>
              <div className="text-[11px] leading-snug text-purple-200/60">{ТЧ.костиПодпись}</div>
            </div>
            {ОСОБЫЕ.map((id) => {
              const цена = ценаКости(id, user.hearts, сНаценкой);
              const есть = костиКуплены.includes(id);
              const т = Т.кости.материалы[id];
              return (
                <div key={id} className={`relative flex items-center gap-3 rounded-2xl border bg-black/40 p-3 ${новыйКубик === id ? "bm-bought border-amber-300/60" : "border-purple-400/20"}`}>
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-purple-900/30 text-3xl ring-1 ring-purple-300/20">
                    <Картинка путь={`${АССЕТЫ.папки.кости}special-${id}.webp`} fallback={<span>{ТЧ.кости[id]?.значок ?? "🎲"}</span>} className="bm-die h-[3.4rem] w-[3.4rem] object-contain" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold leading-tight">{т.название}</div>
                    <p className="mt-0.5 text-[11px] leading-snug text-purple-100/60">{т.описание}</p>
                  </div>
                  {есть ? (
                    <span className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-purple-200">{ТЧ.куплено}</span>
                  ) : (
                    <button onClick={() => купитьКость(id)} disabled={занят || user.hearts < цена}
                      className="btn bm-buy flex shrink-0 items-center gap-1.5 !rounded-xl !px-3 !py-2 text-sm disabled:opacity-35 disabled:saturate-0 disabled:shadow-none">
                      <Иконка имя="хэпэшки" размер={16} />
                      <ЦенаСНаценкой цена={ценаКости(id, user.hearts)} новая={цена} />
                    </button>
                  )}
                </div>
              );
            })}
          </>}

          <div className="mt-2 px-1">
            <div className="bm-title text-sm font-extrabold tracking-wide">{ТЧ.картыЗаголовок}</div>
            <div className="text-[11px] leading-snug text-purple-200/60">{ТЧ.картыПодпись}</div>
          </div>
          {картыРынка.map((id) => {
            const цена = ЧЁРНЫЙ_РЫНОК.карты[id]?.цена ?? 0;
            const есть = куплены.includes(id);
            const р = редкость(id);
            return (
              <div key={id} className={`relative flex items-center gap-3 rounded-2xl border bg-black/40 p-3 ${новаяКарта === id ? "bm-bought border-amber-300/60" : "border-purple-400/20"}`}>
                <BoostCard id={id} ширина={44} мини className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold leading-tight">{Т.бусты.карты[id].название}</div>
                  <div className="text-[10px] font-semibold" style={{ color: ВИД_РЕДКОСТИ[р].цвет }}>{ВИД_РЕДКОСТИ[р].масть} {Т.бусты.редкость[р]}</div>
                  <p className="mt-0.5 text-[11px] leading-snug text-purple-100/60">{описание(id)}</p>
                </div>
                {есть ? (
                  <span className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-bold text-purple-200">{ТЧ.куплено}</span>
                ) : (
                  <button
                    onClick={() => купитьКарту(id)}
                    disabled={занят || user.hearts < сНаценкой(цена)}
                    className="btn bm-buy flex shrink-0 items-center gap-1.5 !rounded-xl !px-3 !py-2 text-sm disabled:opacity-35 disabled:saturate-0 disabled:shadow-none"
                  >
                    <Иконка имя="хэпэшки" размер={16} />
                    <ЦенаСНаценкой цена={цена} />
                  </button>
                )}
              </div>
            );
          })}
          {ошибка && <p className="text-center text-xs text-red-300">{ошибка}</p>}
        </div>
      )}
    </section>
  );
}
