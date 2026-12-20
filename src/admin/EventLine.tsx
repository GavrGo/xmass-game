// Одна строка живой ленты: имя игрока, числа, названия игр — разными цветами,
// чтобы по ленте можно было быстро ориентироваться глазами.
import type { ReactNode } from "react";
import type { ЗаписьЛенты } from "../lib/activity";
import { Иконка } from "../components/Icon";
import { Т } from "../texts";

const ТЛ = Т.админка.лента;

/** Названия игр для ленты и статистики. */
export const НАЗВАНИЯ_ИГР: Record<string, string> = {
  ksuha: Т.игры.ksuha.название,
  match3: Т.игры.три_в_ряд.название,
  puzzle: Т.игры.пятнашки.название,
  jira: Т.игры.jira.название,
  babka: Т.игры.бабка.название,
  drift: Т.игры.дрифтБосс.название,
  wheel: ТЛ.названия.колесо,
  slot: ТЛ.названия.слот,
  blackjack: ТЛ.названия.блэкджек,
  duel: ТЛ.названия.дуэль,
  starfall: Т.ивенты.казна.звездопад.название,
  dice: ТЛ.названия.кости,
  "dice-curse": ТЛ.названия.костиТорговца,
  merchant: Т.бой.название,
  кости: ТЛ.фильтры.кости,
  "кости-тренировка": ТЛ.кости.тренировкаКостей,
};

/** Эмодзи-метка вида события. */
export const ЗНАЧОК_ВИДА: Record<string, string> = {
  игра: "🎮",
  дуэль: "⚔️",
  колесо: "🎡",
  слот: "🎰",
  блэкджек: "🃏",
  обмен: "🔁",
  прокачка: "⬆️",
  рекорд: "🏆",
  проклятая: "😈",
  кости: "🎲",
  залог: "🔒",
  прочее: "•",
};

/** Цветная полоска слева у строки — чтобы виды различались боковым зрением. */
const ЦВЕТ_ВИДА: Record<string, string> = {
  игра: "#0A84FF",
  дуэль: "#FF5A5F",
  колесо: "#B45CFF",
  слот: "#FFD000",
  блэкджек: "#3ED2A0",
  обмен: "#59C3FF",
  прокачка: "#FFA23E",
  рекорд: "#FFD000",
  проклятая: "#FF3B1F",
  кости: "#2FBF71",
  залог: "#C9A227",
  прочее: "#8E8E93",
};
/** Особый фон строки — проклятые партии и кости видно в ленте сразу. */
const ФОН_ВИДА: Record<string, string> = {
  // тренировка костей — тот же вид, фон бледнее (класс добавляется по title)
  проклятая: "feed-cursed",
  кости: "feed-dice",
  залог: "feed-seal",
};

const число = (n: number) => Math.abs(Math.round(n)).toLocaleString("ru-RU");

/** Имя игрока — голубым жирным. */
function Имя({ children }: { children: ReactNode }) {
  return <span className="font-bold text-sky-300">{children}</span>;
}
/** Число — жёлтым жирным, разряды не «прыгают». */
function Число({ n, знак }: { n: number; знак?: "+" | "−" }) {
  return (
    <span className="font-extrabold tabular-nums text-brand-yellow">
      {знак === "−" ? "−" : знак === "+" ? "+" : ""}
      {число(n)}
    </span>
  );
}
/** Название игры — зелёным. */
function Игра({ children }: { children: ReactNode }) {
  return <span className="font-semibold text-emerald-300">{children}</span>;
}
/** Значок валюты. */
function Вал(вид: "фишки" | "билеты" | "хэпэшки") {
  return <Иконка имя={вид} размер={14} className="mx-0.5 align-[-2px]" />;
}

function наим(ключ: string) {
  return НАЗВАНИЯ_ИГР[ключ] ?? ключ;
}

/** Время события: «14:32» или «вчера 14:32». */
export function времяСобытия(iso: string): string {
  const д = new Date(iso);
  if (Number.isNaN(д.getTime())) return "";
  const сейчас = new Date();
  const вчера = new Date(сейчас.getTime() - 86400000);
  const чм = `${String(д.getHours()).padStart(2, "0")}:${String(д.getMinutes()).padStart(2, "0")}`;
  if (д.toDateString() === сейчас.toDateString()) return чм;
  if (д.toDateString() === вчера.toDateString()) return `вчера ${чм}`;
  return `${String(д.getDate()).padStart(2, "0")}.${String(д.getMonth() + 1).padStart(2, "0")} ${чм}`;
}

/** Тело строки: собираем текст события из кусочков разных цветов. */
function телоСобытия(з: ЗаписьЛенты) {
  const кто = <Имя>{з.nickname || `#${з.telegram_id ?? "?"}`}</Имя>;
  const соперник = <Имя>{з.opponent || "?"}</Имя>;

  switch (з.kind) {
    case "игра":
      return (
        <>
          {кто} {з.score > 0 ? <>набрал <Число n={з.score} /> очков</> : "сыграл партию"} в{" "}
          <Игра>{наим(з.game)}</Игра>
          {з.chips > 0 && <> и получил <Число n={з.chips} знак="+" />{Вал("фишки")}</>}
          {з.title === "не доиграна" && <> <span className="text-white/40">{ТЛ.недоиграна}</span></>}
        </>
      );

    case "проклятая": {
      const ТП = ТЛ.проклятая;
      const метка = <span className="feed-cursed-tag">{ТП.метка}</span>;
      if (з.game === "merchant") {
        const текст = з.result === "win" ? ТП.бойПобеда(з.score) : з.title === "сдался" ? ТП.бойСдался(з.score) : ТП.бойПоражение(з.score);
        return (
          <>
            {кто} <span className={з.result === "win" ? "font-bold text-orange-300" : "text-red-300"}>{текст}</span>
            {з.result === "win" && з.title === "повтор" && <> <span className="text-white/40">{ТП.бойПовтор}</span></>}
            {з.chips > 0 && <> {ТП.получил} <Число n={з.chips} знак="+" />{Вал("фишки")}</>}
          </>
        );
      }
      return (
        <>
          {кто} {з.score > 0 ? <>{ТП.набрал} <Число n={з.score} /> {ТП.очков}</> : ТП.сыграл} {ТП.в}{" "}
          <span className="font-semibold text-orange-300">{наим(з.game)}</span> {метка}
          {з.chips > 0 && <> {ТП.получил} <Число n={з.chips} знак="+" />{Вал("фишки")}</>}
          {з.title === "не доиграна" && <> <span className="text-white/40">{ТЛ.недоиграна}</span></>}
        </>
      );
    }

    case "кости": {
      const ТК = ТЛ.кости;
      const тренировка = з.title === "тренировка";
      const проклятье = з.game === "dice-curse" && !тренировка;
      const итог = з.result === "win" ? <span className="font-bold text-emerald-300">{проклятье && з.title ? ТК.снял(з.title) : ТК.успех}</span>
        : з.result === "crash" ? <span className="font-bold text-red-400">{проклятье && з.title ? ТК.усилил(з.title) : ТК.крах}</span>
        : <span className="text-white/55">{проклятье && з.title ? ТК.неСнял(з.title) : ТК.провал}</span>;
      return (
        <>
          {кто} {ТК.выбросил} <Число n={з.score} /> {ТК.из} <Число n={з.bet} /> в <Игра>{наим(з.game)}</Игра>
          {тренировка && <> <span className="feed-train-tag">{ТК.тренировка}</span></>} — {итог}
        </>
      );
    }

    case "залог": {
      // title — id задания или как снята печать: tasks (все задания) / debt (платит процент, bet — процент)
      const ТЗ = ТЛ.залог;
      const игра = <span className="font-semibold text-amber-200">{наим(з.game)}</span>;
      if (з.title === "tasks") return <>{кто} <span className="font-bold text-emerald-300">{ТЗ.сняСЗаданиями}</span> ({игра})</>;
      if (з.title === "debt") return <>{кто} <span className="font-bold text-red-300">{ТЗ.платит(з.bet)}</span> ({игра})</>;
      const текст = ТЗ.задание[з.title ?? ""];
      return <>{кто} {ТЗ.выполнил} <span className="font-semibold text-amber-200">«{текст ? текст(число(з.score)) : з.title}»</span> ({ТЗ.печать} {игра})</>;
    }

    case "колесо": {
      const выиграл = з.result === "win";
      const валюта = з.chips ? "фишки" : з.hearts ? "хэпэшки" : "билеты";
      const получено = з.chips || з.hearts || з.tickets;
      return (
        <>
          {кто} поставил <Число n={з.bet} />{Вал(валюта)} на колесе и{" "}
          {выиграл ? <>выиграл <Число n={получено} знак="+" /></> : <>проиграл <Число n={з.bet} знак="−" /></>}
          {Вал(валюта)}
        </>
      );
    }

    case "слот":
      return (
        <>
          {кто} в слоте{" "}
          {з.result === "lose" ? (
            <>поймал 💥 бомбу</>
          ) : з.hearts > 0 ? (
            <>выбил <Число n={з.hearts} знак="+" />{Вал("хэпэшки")}</>
          ) : з.chips > 0 ? (
            <>сорвал <Число n={з.chips} знак="+" />{Вал("фишки")}</>
          ) : з.tickets > 0 ? (
            <>выиграл <Число n={з.tickets} знак="+" />{Вал("билеты")}</>
          ) : (
            <>прокрутил без выигрыша</>
          )}
        </>
      );

    case "дуэль":
      if (з.result === "sent") {
        return (
          <>
            {кто} вызвал {соперник} на дуэль на <Число n={з.bet} />{Вал("хэпэшки")}
          </>
        );
      }
      if (з.result === "draw") {
        return <>{кто} и {соперник} — ничья в дуэли, ставки вернулись</>;
      }
      return (
        <>
          {кто} обыграл {соперник} в дуэли и забрал <Число n={з.hearts || з.bet} знак="+" />
          {Вал("хэпэшки")}
        </>
      );

    case "рекорд":
      return (
        <>
          {кто} побил рекорд {соперник} в <Игра>{наим(з.game)}</Игра>: теперь{" "}
          <Число n={з.score} />
        </>
      );

    case "блэкджек":
      return (
        <>
          {кто} сыграл партию в <Игра>{наим("blackjack")}</Игра> —{" "}
          {з.result === "win" ? "победа" : з.result === "lose" ? "поражение" : "ничья"}
        </>
      );

    case "обмен": {
      // Обмен бывает в обе стороны: фишки → билеты и билеты → фишки.
      const вФишки = з.chips > 0;
      const отдал = вФишки ? з.tickets : з.chips;
      const получил = вФишки ? з.chips : з.tickets;
      return (
        <>
          {кто} обменял <Число n={отдал} />{Вал(вФишки ? "билеты" : "фишки")} на <Число n={получил} />{Вал(вФишки ? "фишки" : "билеты")}
        </>
      );
    }

    case "прокачка":
      return (
        <>
          {кто} {з.title || "прокачал улучшение"}
          {з.chips < 0 && <> за <Число n={з.chips} знак="−" />{Вал("фишки")}</>}
        </>
      );

    case "прочее":
      // бой с торговцем: покупки в лавке и откуп (MerchantFight → журнал)
      if (з.game === "merchant-shop" || з.game === "merchant-buyout") {
        const ТЛв = ТЛ.лавка;
        const [что, id, ур] = з.title.split(":");
        const текст = з.game === "merchant-buyout" ? ТЛв.откуп(з.title === "amulet", з.score)
          : что === "card" ? ТЛв.карта(Т.бой.карты[id] ?? id) : что === "up" ? ТЛв.прокачка(Т.бой.карты[id] ?? id, Number(ур) || 0) : ТЛв.зелье(id ?? "");
        return <>{кто} <span className="text-orange-200">{текст}</span></>;
      }
      return <>{кто} {з.title || "что-то сделал"}</>;

    default:
      return (
        <>
          {кто} {з.title || "что-то сделал"}
        </>
      );
  }
}

interface Props {
  запись: ЗаписьЛенты;
  /** Компактный вид для блока «Последние события» в статистике. */
  компакт?: boolean;
}

export function СтрокаСобытия({ запись, компакт = false }: Props) {
  const цвет = ЦВЕТ_ВИДА[запись.kind] ?? ЦВЕТ_ВИДА.прочее;
  const метка = ЗНАЧОК_ВИДА[запись.kind] ?? ЗНАЧОК_ВИДА.прочее;

  return (
    <div
      className={`flex items-start gap-2 rounded-xl bg-black/25 ${ФОН_ВИДА[запись.kind] ?? ""} ${запись.kind === "кости" && запись.title === "тренировка" ? "feed-dice-train" : ""} ${компакт ? "px-2 py-1.5" : "px-2.5 py-2"}`}
      style={{ borderLeft: `3px solid ${цвет}` }}
    >
      <span className={`shrink-0 ${компакт ? "text-sm" : "text-base"}`} style={{ lineHeight: 1.4 }}>
        {запись.emoji || метка}
      </span>
      <div className={`min-w-0 flex-1 ${компакт ? "text-[12px]" : "text-[13px]"} leading-snug text-white/85`}>
        {телоСобытия(запись)}
      </div>
      <span className="shrink-0 pt-0.5 text-[10px] tabular-nums text-white/30">
        {времяСобытия(запись.created_at)}
      </span>
    </div>
  );
}

export default СтрокаСобытия;
