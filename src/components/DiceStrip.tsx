// Плашка «Бросок удачи» над списком мини-игр — после «Мести торговца» насовсем (экран — src/screens/Dice.tsx).
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { useИвенты } from "../lib/events";
import { useUser } from "../store/UserContext";
import { Т } from "../texts";
import { бросокИгрока, бонусКостей, доСледующего, осталосьДействия, идётБросокУдачи, тестУдачи } from "../lib/dice";

export function ПлашкаКостей() {
  const { user } = useUser();
  if (!идётБросокУдачи()) return null; // только после «Мести торговца»; список мини-игр и так обновляется раз в секунду
  const б = бросокИгрока(user);
  const бонус = Math.round(бонусКостей(user) * 100);
  const ждать = доСледующего(б);
  const подпись = бонус !== 0 ? Т.кости.плашкаБонус(бонус, тестУдачи() !== null ? 60 : Math.ceil(осталосьДействия(б) / 60000))
    : ждать > 0 ? Т.кости.плашкаЖдать(Math.ceil(ждать / 60000))
    : Т.кости.плашкаПодпись;
  return (
    <Link to="/games/dice" className="dice-strip dice-strip-calm active:brightness-125">
      <span className="dice-strip-icon">🎲</span>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-black text-white">{Т.кости.плашка}</div>
        <div className={`truncate text-[11.5px] font-bold ${бонус > 0 ? "text-amber-200" : бонус < 0 ? "text-rose-300" : "text-rose-100/70"}`}>{подпись}</div>
      </div>
      {ждать <= 0 && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase text-[#2b1700]">{Т.кости.плашкаМожно}</span>}
      <span className="text-xl text-amber-100/60">›</span>
    </Link>
  );
}

/**
 * Плашка бонуса «Броска удачи» (настольная, зелёное сукно) на карточках мини-игр и в меню игры (рядом с плашкой рекорда/золота):
 * «🎲 +30%» после удачного броска, «−20%» после краха. Сама прячется, когда бонуса нет.
 */
export function ПлашкаУдачи({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const { user } = useUser();
  useИвенты(1000); // час действия кончается налету
  const п = Math.round(бонусКостей(user) * 100);
  if (п === 0) return null;
  if (п < 0) return <span className={`dice-plate dice-plate-bad ${className}`} style={style}>{Т.кости.плашкаКраха(п)}</span>;
  // удача: зелёная блестящая плашка, из неё понемногу выпадают клеверы
  return (
    <span className="luck-wrap" style={style}>
      <span className={`dice-plate luck-plate ${className}`}><Клевер className="luck-plate-ico" />{Т.кости.плашкаИгры(п)}</span>
      <span className="luck-clovers" aria-hidden>{[0, 1, 2].map((i) => <Клевер key={i} className={`luck-clover luck-clover-${i}`} />)}</span>
    </span>
  );
}

/** Четырёхлистный клевер (вектор) — значок удачи. */
export function Клевер({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} aria-hidden>
      <g fill="currentColor">
        {/* четыре круглых листа с просветом между ними */}
        <circle cx="6.6" cy="4.8" r="3.2" /><circle cx="13.4" cy="4.8" r="3.2" /><circle cx="6.6" cy="11.6" r="3.2" /><circle cx="13.4" cy="11.6" r="3.2" />
      </g>
      <path d="M10 8.2 Q11.5 15 14 19.2" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Строка «Бросок удачи: +N% к фишкам сверху» для окна мастерства. Без бонуса — ничего. */
export function СтрокаУдачи({ className = "" }: { className?: string }) {
  const { user } = useUser();
  useИвенты(1000);
  const п = Math.round(бонусКостей(user) * 100);
  if (п === 0) return null;
  return <p className={`dice-line ${п < 0 ? "dice-line-bad" : ""} ${className}`}>{Т.кости.строкаМастерства(п)}</p>;
}
