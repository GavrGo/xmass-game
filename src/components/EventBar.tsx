import { useLayoutEffect, useRef, useState } from "react";
import { useИвенты, type Ивент } from "../lib/events";
import { Т } from "../texts";
import { числоНабега, пощажён, набегСнят, усилениеНабега } from "../lib/merchant";
import { useСила } from "../lib/economy";
import { useКазна } from "../lib/treasury";
import { сокращённо } from "../lib/format";
import { ЗВЕЗДОПАД } from "../config";
import { Иконка } from "./Icon";

const ТИ = Т.ивенты;

/** «1д 14ч 05м», меньше часа — «59:12». */
export function времяДо(мс: number): string {
  const Е = ТИ.единицы;
  const с = Math.max(0, Math.floor(мс / 1000));
  const д = Math.floor(с / 86400), ч = Math.floor((с % 86400) / 3600), м = Math.floor((с % 3600) / 60), сек = с % 60;
  const дв = (n: number) => String(n).padStart(2, "0");
  if (с < 3600) return `${дв(м)}:${дв(сек)}`;
  if (д > 0) return `${д}${Е.д} ${ч}${Е.ч} ${дв(м)}${Е.м}`;
  return `${ч}${Е.ч} ${дв(м)}${Е.м}`;
}

/** Текст в одну строку; если не влезает — плавно прокручивается вперёд и назад. */
export function Бегущая({ текст, className = "" }: { текст: string; className?: string }) {
  const коробка = useRef<HTMLSpanElement>(null);
  const строка = useRef<HTMLSpanElement>(null);
  const [сдвиг, setСдвиг] = useState(0);
  useLayoutEffect(() => {
    const мерить = () => {
      if (коробка.current && строка.current) setСдвиг(Math.max(0, строка.current.scrollWidth - коробка.current.clientWidth));
    };
    мерить();
    const н = new ResizeObserver(мерить);
    if (коробка.current) н.observe(коробка.current);
    return () => н.disconnect();
  }, [текст]);
  return (
    <span ref={коробка} className={`marquee ${сдвиг > 0 ? "marquee-on" : ""} ${className}`}>
      <span ref={строка} className="marquee-text" style={сдвиг > 0 ? { ["--dx" as any]: `-${сдвиг + 4}px`, ["--dur" as any]: `${Math.max(4, 2.5 + сдвиг / 18)}s` } : undefined} data-text={текст}>{текст}</span>
    </span>
  );
}

/**
 * Узкая плашка под верхней панелью: таймер до ивента (добрый — открыто, злой — тизер),
 * идущий ивент со временем до конца или набег торговца. Тап — открыть окно ивента.
 */
export default function ПлашкаИвента({ onОткрыть }: { onОткрыть: (и: Ивент) => void }) {
  const { сейчас, текущий, следующий, набег } = useИвенты();
  useСила(); // личные числа выходок пересчитываются вместе с силой игрока
  const казна = useКазна();

  if (текущий && набег) {
    // Личное: «Обменник закрыт» и «Рекорды не платят» отстающих щадят, у остальных — свои числа
    const бинарный = набег.вид === "exchange-closed" || набег.вид === "no-records";
    const число = числоНабега(набег.вид);
    // кости торговца: снятая для игрока выходка — «снята», усиленная — с пометкой
    const текст = ТИ.набеги[набег.вид] + (набегСнят() ? ТИ.набегСнят
      : (бинарный ? (пощажён() ? ТИ.набегПощада : "") : число ? ТИ.набегДляВас(число) : "") + (усилениеНабега() > 1 ? ТИ.набегУсилен : ""));
    // Выходка торговца — «проклятая карта»: глитч, зловещая аура; таймер — до смены выходки
    return (
      <button onClick={() => onОткрыть(текущий)} className="event-bar curse-bar" aria-label={`${ТИ.набегПодпись}: ${текст}`}>
        <span className="curse-sigil">😈</span>
        <span className="min-w-0 flex-1 text-left">
          <span className="curse-label">{ТИ.набегПодпись}</span>
          <Бегущая key={набег.вид} текст={текст} className="curse-title" />
        </span>
        <span className="curse-timer tabular-nums">{времяДо(набег.конец - сейчас)}</span>
      </button>
    );
  }

  // «Лут казны»: все попытки сыграны — плашка для игрока пропадает
  if (текущий?.id === "treasury" && казна.загружено && казна.попытки.length >= ЗВЕЗДОПАД.попыток) return null;

  if (текущий) {
    return (
      <button onClick={() => onОткрыть(текущий)} className={`event-bar event-bar-${текущий.id} event-bar-live`}>
        <span className="event-bar-icon">{ТИ.значки[текущий.id]}</span>
        <span className="min-w-0 flex-1 truncate text-left">
          {ТИ.названия[текущий.id]}
          {(текущий.id === "tax" || текущий.id === "treasury") && казна.банк !== null && <b className="ml-1.5 inline-flex items-center gap-0.5 align-[-3px] tabular-nums">· {сокращённо(казна.банк)} <Иконка имя="фишки" размер={15} /></b>}
        </span>
        <span className="tabular-nums opacity-80">{ТИ.ещё} {времяДо(текущий.конец - сейчас)}</span>
      </button>
    );
  }

  if (следующий) {
    const мс = следующий.начало - сейчас;
    const скоро = мс < 3600_000;
    if (следующий.враг) {
      return (
        <div className={`event-bar event-bar-teaser ${скоро ? "event-bar-soon" : ""}`}>
          <span className="event-bar-icon">👁</span>
          <span className="event-teaser-text min-w-0 flex-1 truncate text-left">{ТИ.тизер}</span>
          <span className="tabular-nums">{времяДо(мс)}</span>
        </div>
      );
    }
    return (
      <div className={`event-bar event-bar-${следующий.id} ${скоро ? "event-bar-soon" : ""}`}>
        <span className="event-bar-icon">{ТИ.значки[следующий.id]}</span>
        <span className="min-w-0 flex-1 truncate text-left">{ТИ.через(ТИ.названия[следующий.id])}</span>
        <span className="tabular-nums">{времяДо(мс)}</span>
      </div>
    );
  }
  return null;
}
