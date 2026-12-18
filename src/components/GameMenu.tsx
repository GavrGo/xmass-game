import { useState } from "react";
import { ПлашкаРекорда, Цепи, useКлассМастерства } from "./MerchantSeal";
import { useНабег, делительМастерства, доляБонусаМастерства } from "../lib/merchant";
import type { КолонкаРекорда } from "../api/users";
import type { Мастерство } from "../lib/useMastery";
import { useGlobalRecord } from "../lib/useGlobalRecord";
import { useUser } from "../store/UserContext";
import { МАСТЕРСТВО } from "../config";
import { подсказкаТребования } from "../game/mastery";
import LockIcon from "./LockIcon";
import MasteryPopup from "./MasteryPopup";
import type { Навык } from "../game/skills";
import { Иконка, ИконкаНавыка } from "./Icon";
import { Т } from "../texts";
import { ПлашкаЗолота } from "./GoldenSlot";
import { ПлашкаУдачи } from "./DiceStrip";
import { ПлашкаБоя } from "./CursedTag";

export interface Сложность { id: string; название: string; подпись?: string; множитель?: number }

interface Props {
  название: string;
  колонка: КолонкаРекорда;
  форматРекорда?: (n: number) => string;
  мастерство: Мастерство;
  навыки?: Навык[];
  сложности?: Сложность[];
  заголовокВыбора?: string;
  выбрана?: string;
  onВыбор?: (id: string) => void;
  готово?: boolean;
  onСтарт: () => void;
  onНазад: () => void;
  /** Плашка под кнопкой «Назад» (например, «Проклятый забег»). */
  сверху?: React.ReactNode;
}

function НавыкиПанель({ навыки, мастерство }: { навыки: Навык[]; мастерство: Мастерство }) {
  const [открытый, setОткрытый] = useState<string | null>(null);
  const элементы = навыки.filter((н) => !н.плюсДля).map((базовый) => {
    const плюс = навыки.find((н) => н.плюсДля === базовый.id);
    const плюсОткрыт = !!плюс && мастерство.уровень >= плюс.уровень;
    return {
      базовый,
      плюсОткрыт,
      открыт: мастерство.уровень >= базовый.уровень,
      показ: (плюсОткрыт && плюс) || базовый,
    };
  });
  const выбранныйЭлемент = элементы.find((э) => э.базовый.id === открытый);
  const выбранный = выбранныйЭлемент?.показ;
  const выбранныйОткрыт = !!выбранныйЭлемент?.открыт;   // заблокированный навык тоже открываем — показываем описание

  return (
    <div className="relative mt-4 w-full max-w-sm">
      <div className="flex justify-between px-2">
        {элементы.map(({ базовый: н, плюсОткрыт, открыт }) => {
          return (
            <div key={н.id} className="flex w-20 flex-col items-center">
              <button
                type="button"
                onClick={() => setОткрытый(открытый === н.id ? null : н.id)}
                className={`relative flex h-14 w-14 cursor-pointer items-center justify-center rounded-2xl bg-white/5 text-2xl ring-1 ring-white/10 ${открыт ? (плюсОткрыт ? "skill-plus" : "") : "opacity-40 grayscale"}`}
              >
                <ИконкаНавыка id={н.id} эмодзи={н.иконка} базовый={н.плюсДля} размер={30} />
                {!открыт && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/80 ring-1 ring-orange-300/60">
                    <LockIcon className="h-3.5 w-3.5 text-orange-300" />
                  </span>
                )}
              </button>
              {!открыт && <span className="mt-1 text-center text-[10px] leading-tight text-orange-300">Откроется на уровне {н.уровень}</span>}
            </div>
          );
        })}
      </div>
      {выбранный && (
        <div className="absolute left-0 right-0 top-full z-20 mt-2 rounded-xl bg-surface2 p-3 text-left text-xs shadow-lg ring-1 ring-white/15">
          <div className="flex items-start justify-between gap-2">
            <div className="font-bold text-white">{выбранный.название}</div>
            {!выбранныйОткрыт && <LockIcon className="mt-px h-3.5 w-3.5 shrink-0 text-orange-300" />}
          </div>
          <div className="mt-1 text-white/70">{выбранный.описание}</div>
          {!выбранныйОткрыт && (
            <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wide text-orange-300">
              🔒 Откроется на уровне {выбранный.уровень}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// плашки бонусов в меню игры: одинаковый размер и наклон
const КЛАСС_ПЛАШКИ = "relative rounded-full px-2.5 py-0.5 text-sm font-black";
const НАКЛОН = { transform: "rotate(-6deg)" };

export default function GameMenu({
  название, колонка, форматРекорда, мастерство, навыки, сложности, заголовокВыбора = "Сложность", выбрана, onВыбор, готово = true, onСтарт, onНазад, сверху,
}: Props) {
  const рекорд = useGlobalRecord(колонка);
  const { telegramId } = useUser();
  const [попапОткрыт, setПопапОткрыт] = useState(false);
  const держатель = !!рекорд && рекорд.telegram_id === telegramId;
  // «Месть торговца»: выходки «Рекорды не платят» и «Мастерство втрое медленнее»
  const рекордыСняты = useНабег() === "no-records";
  const классМастерства = useКлассМастерства();
  const п = мастерство.престиж; // после 150-го — престиж
  const формат = форматРекорда ?? ((n: number) => n.toLocaleString("ru-RU"));

  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center overflow-y-auto bg-[var(--overlay-menu)] backdrop-blur-sm px-5 pb-6 pt-4">
      <div className="flex w-full max-w-sm items-center">
        <button onClick={onНазад} className="btn btn-secondary !px-3 !py-2 text-sm">{Т.общее.назад}</button>
      </div>
      {сверху}

      {навыки && навыки.length > 0 && <НавыкиПанель навыки={навыки} мастерство={мастерство} />}

      <div className="mt-6 grid w-full max-w-sm gap-3">
        <div role="button" onClick={() => setПопапОткрыт(true)} className={`relative cursor-pointer rounded-2xl bg-white/5 p-4 ring-1 ring-white/10 ${п ? "prestige-card" : ""}`}>
          <div className="flex items-end justify-between">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-white/50">Мастерство{п ? ` · ур. ${мастерство.уровень}` : ""}</div>
              {п
                ? <div className="prestige-text text-xl font-black">{Т.престиж.уровень(п.уровень)}</div>
                : <div className="text-xl font-extrabold text-white">Уровень {мастерство.уровень}</div>}
            </div>
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-wider text-white/50">Бонус</div>
              <div className="text-lg font-extrabold text-amber-300">+{мастерство.процент + мастерство.престижПроц}%</div>
            </div>
          </div>
          <div className={`mt-3 h-2 cursor-pointer overflow-hidden rounded-full bg-black/50 ${п ? "prestige-track" : ""} ${мастерство.заблокирован ? "opacity-40 grayscale" : ""} ${классМастерства}`}>
            <div className={`h-full rounded-full transition-[width] duration-500 ${п ? "prestige-fill" : "bg-gradient-to-r from-amber-400 to-orange-500"}`} style={{ width: `${Math.round((п?.прогресс ?? мастерство.прогресс) * 100)}%` }} />
          </div>
          {п && (
            <p className="mt-2 text-[11px] font-semibold text-fuchsia-200/80">
              {п.нужно ? Т.престиж.прогресс(п.накоплено, п.нужно, Т.престиж.единицы[мастерство.игра] ?? "") : Т.престиж.максимум}
            </p>
          )}
          {классМастерства && <p className="mt-2 text-[11px] font-bold text-red-400">{Т.ивенты.торговец.мастерствоЗамедлено(делительМастерства(), 100 - Math.round(доляБонусаМастерства() * 100))}</p>}
          {мастерство.заблокирован && (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] text-orange-300">
              <LockIcon className="mt-px h-3.5 w-3.5 shrink-0" />
              {подсказкаТребования(мастерство.следующее)}
            </p>
          )}
        </div>

        {/* бонусы к доходу: бой, удача/крах, событие, рекорд — ряд справа над блоком рекорда, наезжает на его край;
            не помещаются в строку — переносятся (раньше стояли в одну строку и уезжали за левый край экрана) */}
        <div className="bonus-plates relative z-10 -mb-3 flex flex-wrap items-center justify-end gap-x-1.5 gap-y-2 pl-6 pr-1">
          <ПлашкаБоя className={КЛАСС_ПЛАШКИ} style={НАКЛОН} />
          <ПлашкаУдачи className={КЛАСС_ПЛАШКИ} style={НАКЛОН} />
          <ПлашкаЗолота className={КЛАСС_ПЛАШКИ} style={НАКЛОН} />
          {держатель && <ПлашкаРекорда className={КЛАСС_ПЛАШКИ} style={НАКЛОН}>{Т.бой.плашкаРекорда(Math.round(МАСТЕРСТВО.рекордБонус * 100))}</ПлашкаРекорда>}
        </div>
        <div className={`relative flex items-center gap-3 rounded-2xl bg-white/5 p-4 ring-1 ring-white/10 ${рекордыСняты ? "record-dead" : ""}`}>
          {рекордыСняты && <Цепи />}
          <Иконка имя="лидерборд" размер={36} />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] uppercase tracking-wider text-white/50">Глобальный рекорд</div>
            {рекорд === undefined ? (
              <div className="text-sm text-white/40">…</div>
            ) : рекорд ? (
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-sm text-white/70">{рекорд.nickname}</span>
                <span className="shrink-0 text-xl font-extrabold text-brand-yellow">{формат(рекорд.значение)}</span>
              </div>
            ) : (
              <div className="text-sm text-white/60">Пока никто</div>
            )}
          </div>
        </div>
      </div>

      {сложности && (
        <div className="mt-6 w-full max-w-sm">
          <div className="mb-2 text-[11px] uppercase tracking-wider text-white/50">{заголовокВыбора}</div>
          <div className="grid gap-2">
            {сложности.map((с) => (
              <button
                key={с.id}
                onClick={() => onВыбор?.(с.id)}
                className={`opt flex items-center justify-between p-3 text-left ${выбрана === с.id ? "opt-on" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block font-bold text-white">{с.название}</span>
                  {с.подпись && <span className="block text-xs text-white/60">{с.подпись}</span>}
                </span>
                {с.множитель !== undefined && (
                  <span className="shrink-0 rounded-lg bg-amber-400/15 px-2 py-1 text-sm font-extrabold text-amber-300">×{с.множитель}</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      <button onClick={onСтарт} disabled={!готово} className="btn btn-primary mt-6 w-full max-w-sm !py-4 text-xl">
        {готово ? Т.общее.старт : Т.общее.загрузка}
      </button>
      {попапОткрыт && (
        <MasteryPopup название={название} инфо={мастерство} держатель={держатель} навыки={навыки} onClose={() => setПопапОткрыт(false)} />
      )}
    </div>
  );
}
