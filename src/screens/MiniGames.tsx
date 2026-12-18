import { Link } from "react-router-dom";
import { ИконкаБоя } from "../components/FightIcons";
import { useUser } from "../store/UserContext";
import { КСЮХА_РАН, ПЯТНАШКИ, ТРИ_В_РЯД, ДЖИРА_ФАЙТ, БАБКА_КРАШ, АССЕТЫ, МАСТЕРСТВО, ПРОКЛЯТЫЕ } from "../config";
import { Картинка } from "../components/Icon";
import { Т } from "../texts";
import Эм from "../components/Emoji";
import { инфоМастерства } from "../game/mastery";
import LockIcon from "../components/LockIcon";
import { useRecordHolders } from "../lib/useMastery";
import { useState, useEffect, useRef } from "react";
import { useЗалог, заперта, useНабег } from "../lib/merchant";
import { ПлашкаРекорда, useКлассМастерства } from "../components/MerchantSeal";
import { useИвенты } from "../lib/events";
import { Печать, ОкноЗалога } from "../components/MerchantSeal";
import { трясти } from "../lib/juice";
import { ПлашкаЗолота } from "../components/GoldenSlot";
import { ПлашкаУдачи } from "../components/DiceStrip";
import { хаптик } from "../lib/haptic";
import { ПлашкаКостей } from "../components/DiceStrip";
import { ПлашкаБоя } from "../components/CursedTag";
import { useПроклятыйРежим, проклятыеОткрыты, естьПроклятая } from "../lib/curses";
import { состояниеБоя } from "../lib/fight";

// Список мини-игр: сетка карточек в 2 колонки (по макету).
// Обложка: public/assets/ui/game-<id>.png. Нет файла — большой эмодзи.
// Чтобы добавить новую игру — добавьте ещё один объект в список ниже.
export default function MiniGames() {
  const { user, change } = useUser();
  const держатели = useRecordHolders();
  // «Месть торговца»: игра в залоге — цепи и печать, тап открывает окно «Залог»
  useИвенты(1000); // плашки Золотого слота и печати торговца меняются налету
  const залог = useЗалог(user, change);
  const рекордыСняты = useНабег() === "no-records";
  const классМастерства = useКлассМастерства();
  const [окно, setОкно] = useState(false);
  // проклятые игры (после «Мести торговца»): переключатель над списком, тёмный список, очки проклятий
  const [проклято, setПроклято] = useПроклятыйРежим();
  const проклятыеЕсть = проклятыеОткрыты();
  const [разбить, setРазбить] = useState<string | null>(null);
  const карточки = useRef<Record<string, HTMLElement | null>>({});
  const былаЗаперта = useRef<string | null>(null);
  const запертаИгра = user && залог.игра && заперта(user, залог.игра) ? залог.игра : null;
  const ждётРазбития = useRef<string | null>(null);
  useEffect(() => {
    // залог только что сняли (в окне или заданиями) — цепи лопаются на карточке (когда окно закрыто, чтобы было видно)
    if (былаЗаперта.current && !запертаИгра) ждётРазбития.current = былаЗаперта.current;
    былаЗаперта.current = запертаИгра;
    if (!окно && ждётРазбития.current) {
      const id = ждётРазбития.current; ждётРазбития.current = null;
      setРазбить(id);
      setTimeout(() => { трясти(карточки.current[id], 7, 380); хаптик("heavy"); }, 120);
      setTimeout(() => setРазбить(null), 1300);
    }
  }, [запертаИгра, окно]);
  if (!user) return null;

  // в проклятом режиме — свои рекорды проклятых игр (миграция 034)
  const р = (обычный: number | undefined, проклятый: number | undefined) => (проклято ? проклятый : обычный) ?? 0;
  const игры = [
    { id: "babka", путь: "/games/babka", эмодзи: "👵", название: Т.игры.бабка.название, описание: Т.игры.бабка.описание(БАБКА_КРАШ.награда.старт), рекорд: Т.игры.бабка.рекорд(р(user.best_babka_crash, user.best_cursed_babka)) },
    { id: "drift", путь: "/games/drift-boss", эмодзи: "🚗", название: Т.игры.дрифтБосс.название, описание: Т.игры.дрифтБосс.описание, рекорд: Т.игры.дрифтБосс.рекорд(р(user.best_drift_boss, user.best_cursed_drift)) },
    { id: "match3", путь: "/games/match3", эмодзи: "🍬", название: Т.игры.три_в_ряд.название, описание: Т.игры.три_в_ряд.описание(ТРИ_В_РЯД.колонки, ТРИ_В_РЯД.строки), рекорд: Т.игры.три_в_ряд.рекорд(р(user.best_match3, user.best_cursed_match3)) },
    { id: "ksuha", путь: "/games/ksuha-run", эмодзи: "🏃‍♀️", название: Т.игры.ksuha.название, описание: Т.игры.ksuha.описание(), рекорд: Т.игры.ksuha.рекорд(р(user.best_ksuha_run, user.best_cursed_ksuha)) },
    { id: "jira", путь: "/games/jira", эмодзи: "🔷", название: Т.игры.jira.название, описание: Т.игры.jira.описание(ДЖИРА_ФАЙТ.награды.заДоску, ДЖИРА_ФАЙТ.награды.заУровень), рекорд: Т.игры.jira.рекорд(р(user.best_jira_level, user.best_cursed_jira)) },
    { id: "puzzle", путь: "/games/puzzle", эмодзи: "🧩", название: Т.игры.пятнашки.название, описание: Т.игры.пятнашки.описание(ПЯТНАШКИ.дзен.награда, ПЯТНАШКИ.наВремя.наградаЗаСборку), рекорд: Т.игры.пятнашки.рекорд(р(user.puzzles_solved, user.best_cursed_puzzle)) },
  ];

  return (
    <div className={`px-4 ${проклято ? "cursed-list" : ""}`}>
      {проклято && <div className="cursed-embers" aria-hidden />}
      <h2 className="text-2xl font-bold">{Т.списокИгр.заголовок}</h2>
      <p className="mb-4 truncate text-sm text-muted">{проклято ? Т.списокИгр.подзаголовокПроклятых : Т.списокИгр.подзаголовок}</p>
      {проклятыеЕсть && <>
        <div className="cursed-switch mb-2">
          <button className={!проклято ? "on" : ""} onClick={() => { хаптик("light"); setПроклято(false); }}>{Т.проклятые.обычный}</button>
          <button className={проклято ? "on cursed" : ""} onClick={() => { хаптик("medium"); setПроклято(true); }}><Эм>{Т.проклятые.проклятый}</Эм></button>
        </div>
        {проклято && <>
          <Link to="/games/merchant" className="fight-entry mb-3">
            <img src={ПРОКЛЯТЫЕ.бой.артТорговца} alt="" draggable={false} className="boss-bust" />
            <span className="relative">
              <b><Эм>{`⚔️ ${Т.бой.название}`}</Эм></b>
              <small>{Т.бой.вход(состояниеБоя(user).s)} · {Т.бой.входПодпись}</small>
            </span>
          </Link>
        </>}
      </>}
      {/* плашка броска удачи — той же высоты, что вход в бой с торговцем: при переключении режимов список не прыгает */}
      {!проклято && <ПлашкаКостей />}
      <div className="grid grid-cols-2 gap-3">
        {игры.map((и) => { const инф = инфоМастерства(и.id, user.mastery); const скоро = проклято && !естьПроклятая(и.id); return (
          <Link key={и.id} to={и.путь} ref={(el) => { карточки.current[и.id] = el; }}
            onClick={(e) => {
              if (скоро) { e.preventDefault(); трясти(карточки.current[и.id], 5, 260); хаптик("light"); return; }
              if (запертаИгра === и.id) { e.preventDefault(); трясти(карточки.current[и.id], 6, 300); хаптик("heavy"); setTimeout(() => setОкно(true), 260); }
            }}
            className={`card flex flex-col p-2.5 active:brightness-125 ${запертаИгра === и.id ? "seal-card" : ""} ${проклято ? "cursed-card" : ""} ${скоро ? "cursed-soon" : ""}`}>
            <div className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl bg-surface2 text-6xl ${проклято ? "cursed-cover" : ""}`}>
              {(() => {
                const обычная = (
                  <Картинка
                    путь={`${АССЕТЫ.папки.ui}game-${и.id}.png`}
                    fallback={<span>{и.эмодзи}</span>}
                    className="cover-plain h-full w-full object-cover"
                  />
                );
                // проклятый режим: своя обложка game-<id>-cursed.webp, нет файла — обычная, перекрашенная стилями
                return проклято ? (
                  <Картинка путь={`${АССЕТЫ.папки.ui}game-${и.id}-cursed.webp`} fallback={обычная} className="h-full w-full object-cover" />
                ) : обычная;
              })()}
              {(запертаИгра === и.id || разбить === и.id) && <Печать разбита={разбить === и.id} />}
              {проклято && <div className="cursed-cover-fx" aria-hidden />}
              {скоро && <div className="cursed-soon-tag">{Т.проклятые.скоро}</div>}
              {проклято && !скоро && ПРОКЛЯТЫЕ.категория[и.id] && (
                <div className={`curse-cat-tag pill-curse-${ПРОКЛЯТЫЕ.категория[и.id]}`}>
                  <ИконкаБоя вид={ПРОКЛЯТЫЕ.категория[и.id]} размер={13} className="inline-block align-[-2px]" /> {Т.проклятые.категории[ПРОКЛЯТЫЕ.категория[и.id]].название}
                </div>
              )}
              <div className="absolute right-1.5 top-1.5 flex flex-col items-end gap-1">
                {держатели.has(и.id) && <ПлашкаРекорда className="relative rounded-full px-2 py-0.5 text-[11px] font-extrabold ring-1 ring-amber-100/80">{Т.бой.плашкаРекорда(Math.round(МАСТЕРСТВО.рекордБонус * 100))}</ПлашкаРекорда>}
                <ПлашкаЗолота className="relative rounded-full px-2 py-0.5 text-[11px] font-extrabold" />
                <ПлашкаУдачи className="relative rounded-full px-2 py-0.5 text-[11px] font-extrabold" />
                <ПлашкаБоя className="relative rounded-full px-2 py-0.5 text-[11px] font-extrabold" />
              </div>
            </div>
            <div className="mt-2 text-sm font-bold">{и.название}</div>
            <div className="line-clamp-2 text-[11px] leading-snug text-muted"><Эм>{и.описание}</Эм></div>
            <div className={`mt-1 text-[11px] font-semibold text-brand-yellow ${рекордыСняты ? "record-dead-text" : ""}`}>{проклято && <ИконкаБоя вид="демон" размер={13} className="mr-1 inline-block align-[-2px]" />}{и.рекорд}</div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <div className={`relative h-3 flex-1 overflow-hidden rounded-full bg-black/50 ring-1 ring-white/10 ${инф.престиж ? "prestige-track" : ""} ${инф.заблокирован ? "opacity-40 grayscale" : ""} ${классМастерства}`}>
                <div className={`h-full rounded-full ${инф.престиж ? "prestige-fill" : "bg-gradient-to-r from-sky-400 to-cyan-300"}`} style={{ width: `${(инф.престиж?.прогресс ?? инф.прогресс) * 100}%` }} />
              </div>
              {инф.заблокирован && <LockIcon className="h-3.5 w-3.5 shrink-0 text-orange-300" />}
              {инф.престиж
                ? <span className="prestige-text text-[11px] font-black">{Т.престиж.коротко(инф.престиж.уровень)}</span>
                : <span className="text-[11px] font-bold">Ур. {инф.уровень}</span>}
            </div>
          </Link>
        ); })}
      </div>
      {окно && <ОкноЗалога onЗакрыть={() => setОкно(false)} />}
    </div>
  );
}
