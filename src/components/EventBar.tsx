import { useИвенты, type Ивент } from "../lib/events";
import { Т } from "../texts";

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

/**
 * Узкая плашка под верхней панелью: таймер до ивента (добрый — открыто, злой — тизер),
 * идущий ивент со временем до конца или набег торговца. Тап — открыть окно ивента.
 */
export default function ПлашкаИвента({ onОткрыть }: { onОткрыть: (и: Ивент) => void }) {
  const { сейчас, текущий, следующий, набег } = useИвенты();

  if (текущий && набег) {
    return (
      <button onClick={() => onОткрыть(текущий)} className="event-bar event-bar-raid">
        <span className="event-bar-icon">⚔️</span>
        <span className="min-w-0 flex-1 truncate text-left">{ТИ.набег} {ТИ.набеги[набег.вид]}</span>
        <span className="tabular-nums">{времяДо(набег.конец - сейчас)}</span>
      </button>
    );
  }

  if (текущий) {
    return (
      <button onClick={() => onОткрыть(текущий)} className={`event-bar event-bar-${текущий.id} event-bar-live`}>
        <span className="event-bar-icon">{ТИ.значки[текущий.id]}</span>
        <span className="min-w-0 flex-1 truncate text-left">{ТИ.названия[текущий.id]}</span>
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
