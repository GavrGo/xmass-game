// Проклятые игры: плашка «😈 Проклятый забег» в меню игры и строка очков проклятий для итогов (src/lib/curses.ts).
import Эм from "./Emoji";
import type { CSSProperties } from "react";
import { Т } from "../texts";
import { категорияИгры, множительФишек } from "../lib/curses";
import { useUser } from "../store/UserContext";
import { useИвенты } from "../lib/events";
import { бонусБоя, временныйБонусБоя, бонусНавсегда, осталосьБонусаБоя, множительПути, состояниеБоя } from "../lib/fight";
import { ПРОКЛЯТЫЕ } from "../config";

/** Плашка «⚔️ +N%» на карточке игры и в меню: бонус боя с торговцем — за каждую 5-ю стадию на время и навсегда за весь путь. */
export function ПлашкаБоя({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const { user } = useUser();
  useИвенты(1000); // время бонуса кончается налету
  const п = Math.round(бонусБоя(user) * 100);
  if (п <= 0) return null;
  return <span className={`fight-plate ${className}`} style={style}><Эм размер={13}>{Т.бой.плашка(п)}</Эм></span>;
}
/** Строки в окне мастерства: «Победа над торговцем: +30% к фишкам, ещё 1 ч 20 мин» и «Путь торговца пройден: +50% навсегда». */
export function СтрокаБоя({ className = "" }: { className?: string }) {
  const { user } = useUser();
  useИвенты(1000);
  const п = Math.round(временныйБонусБоя(user) * 100), н = Math.round(бонусНавсегда(user) * 100);
  return <>
    {п > 0 && <p className={`fight-line ${className}`}><Эм размер={14}>{Т.бой.строкаМастерства(п, Math.ceil(осталосьБонусаБоя(user) / 60_000))}</Эм></p>}
    {н > 0 && <p className={`fight-line ${className}`}><Эм размер={14}>{Т.бой.строкаНавсегда(н)}</Эм></p>}
  </>;
}

/** Плашка в меню проклятой игры (проп `сверху` у GameMenu). */
export function ПлашкаПроклятья({ игра }: { игра: string }) {
  const { user } = useUser();
  const к = Т.проклятые.категории[категорияИгры(игра)];
  const путь = множительПути(user); // очков больше за каждую пройденную стадию торговца
  return (
    <div className="cursed-menu-tag mt-3">
      <b><Эм>{Т.проклятые.вМеню}</Эм></b>
      <span><Эм размер={14}>{Т.проклятые.вМенюПодсказка(игра, к.значок, к.название)}</Эм></span>
      <span className="cursed-menu-points">{путь > 1 ? Т.проклятые.очкиМножитель(путь, состояниеБоя(user).best) : Т.проклятые.очкиРастут(Math.round(ПРОКЛЯТЫЕ.ростОчковЗаСтадию * 100))}</span>
      <span className="cursed-menu-chips">{Т.проклятые.фишкиМножитель(множительФишек(игра, true))}</span>
      <span className="cursed-menu-noskills">{Т.проклятые.безНавыков}</span>
    </div>
  );
}

/** Для итогов (проп `проклятье` у GameResult): в проклятой партии очки проклятий — на первом месте, даже если 0. */
export function строкаПроклятья(игра: string, очки: number, проклято: boolean) {
  return проклято ? { игра, очки: Math.max(0, Math.round(очки || 0)) } : undefined;
}
