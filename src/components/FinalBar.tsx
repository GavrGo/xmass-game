import { Link } from "react-router-dom";
import { ЛИДЕРБОРД } from "../config";
import { ФИНАЛ_МС } from "../lib/final";
import { Т } from "../texts";
import { Иконка } from "./Icon";

/** Последние ЛИДЕРБОРД.плашкаЗаЧасов часов перед финалом (время — серверное, из useИвенты). */
export const скороФинал = (сейчас: number) => сейчас < ФИНАЛ_МС && ФИНАЛ_МС - сейчас <= ЛИДЕРБОРД.плашкаЗаЧасов * 3600_000;

/** Золотая плашка с отсчётом до финала: часы, минуты, секунды. Тап — лидерборд. В последний час пульсирует. */
export default function ПлашкаФинала({ сейчас }: { сейчас: number }) {
  const с = Math.max(0, Math.ceil((ФИНАЛ_МС - сейчас) / 1000));
  const части = [Math.floor(с / 3600), Math.floor((с % 3600) / 60), с % 60].map((n) => String(n).padStart(2, "0"));
  return (
    <Link to="/leaderboard" className={`final-bar ${с <= 3600 ? "final-bar-last" : ""}`}>
      <span className="final-bar-cup"><Иконка имя="лидерборд" размер={34} /></span>
      <span className="min-w-0 flex-1">
        <span className="final-bar-title">{Т.лидерборд.доФинала}</span>
        <span className="final-bar-sub">{Т.лидерборд.доФиналаПодпись}</span>
      </span>
      <span className="final-bar-time tabular-nums" role="timer">
        {части.map((ч, i) => (
          <span key={i} className="contents">
            {i > 0 && <i>:</i>}
            <b><span key={ч}>{ч}</span></b>
          </span>
        ))}
      </span>
      {[12, 31, 47, 66, 88].map((x, i) => <i key={x} className="final-bar-spark" style={{ left: `${x}%`, top: i % 2 ? "68%" : "20%", animationDelay: `${-i * 0.7}s` }} aria-hidden />)}
    </Link>
  );
}
