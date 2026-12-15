// Проклятые игры: плашка «😈 Проклятый забег» в меню игры и строка очков проклятий для итогов (src/lib/curses.ts).
import Эм from "./Emoji";
import type { CSSProperties } from "react";
import { Т } from "../texts";
import { категорияИгры } from "../lib/curses";
import { useUser } from "../store/UserContext";
import { useИвенты } from "../lib/events";
import { бонусБоя, осталосьБонусаБоя } from "../lib/fight";

/** Плашка «⚔️ +25%» на карточке игры и в меню: бонус за 5-ю стадию боя с торговцем, пока он действует. */
export function ПлашкаБоя({ className = "", style }: { className?: string; style?: CSSProperties }) {
  const { user } = useUser();
  useИвенты(1000); // время бонуса кончается налету
  const п = Math.round(бонусБоя(user) * 100);
  if (п <= 0) return null;
  return <span className={`fight-plate ${className}`} style={style}><Эм размер={13}>{Т.бой.плашка(п)}</Эм></span>;
}
/** Строка в окне мастерства: «Победа над торговцем: +25% к фишкам, ещё 1 ч 20 мин». */
export function СтрокаБоя({ className = "" }: { className?: string }) {
  const { user } = useUser();
  useИвенты(1000);
  const п = Math.round(бонусБоя(user) * 100);
  if (п <= 0) return null;
  return <p className={`fight-line ${className}`}><Эм размер={14}>{Т.бой.строкаМастерства(п, Math.ceil(осталосьБонусаБоя(user) / 60_000))}</Эм></p>;
}

/** Плашка в меню проклятой игры (проп `сверху` у GameMenu). */
export function ПлашкаПроклятья({ игра }: { игра: string }) {
  const к = Т.проклятые.категории[категорияИгры(игра)];
  return (
    <div className="cursed-menu-tag mt-3">
      <b><Эм>{Т.проклятые.вМеню}</Эм></b>
      <span><Эм размер={14}>{Т.проклятые.вМенюПодсказка(игра, к.значок, к.название)}</Эм></span>
      <span className="cursed-menu-noskills">{Т.проклятые.безНавыков}</span>
    </div>
  );
}

/** Для итогов (проп `проклятье` у GameResult): в проклятой партии очки проклятий — на первом месте, даже если 0. */
export function строкаПроклятья(игра: string, очки: number, проклято: boolean) {
  return проклято ? { игра, очки: Math.max(0, Math.round(очки || 0)) } : undefined;
}
