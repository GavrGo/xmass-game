import { ПЛЮС_НАВЫКИ } from "../config";
import { Т } from "../texts";

export type ИграСНавыками = "ksuha" | "babka" | "match3" | "drift";

export type ИдНавыка = "dash" | "armor" | "spiderSense" | "resurrection" | "repair" | "berserk" | "piggy" | "boom" | "tactic" | "piggyPlus" | "boomPlus" | "tacticPlus" | "resurrectionPlus" | "repairPlus" | "berserkPlus" | "dashPlus" | "armorPlus" | "spiderSensePlus" | "durability" | "insurance" | "collector" | "durabilityPlus" | "insurancePlus" | "collectorPlus";

export interface Навык {
  id: ИдНавыка;
  игра: ИграСНавыками;
  уровень: number;
  название: string;
  описание: string;
  иконка: string;
  плюсДля?: ИдНавыка;
}

// ---------------------------------------------------------------------
//  КАКОЙ НАВЫК В КАКОЙ ИГРЕ И НА КАКОМ УРОВНЕ ОТКРЫВАЕТСЯ
//  + значок-эмодзи на случай, пока нет своей картинки.
//
//  Названия и описания — в src/texts.ts, раздел «навыки».
//  Своя картинка навыка: public/assets/icons/skill-<id>.png
//  Например: skill-durability.png, skill-collectorPlus.png.
//  Положили файл в папку и задеплоили — картинка сама заменит эмодзи.
// ---------------------------------------------------------------------
const СПИСОК: Omit<Навык, "название" | "описание">[] = [
  // ---------- KSUHA RUN ----------
  {
    id: "dash",
    игра: "ksuha",
    уровень: 18,
    иконка: "💨",
  },
  {
    id: "armor",
    игра: "ksuha",
    уровень: 40,
    иконка: "🛡️",
  },
  {
    id: "spiderSense",
    игра: "ksuha",
    уровень: 8,
    иконка: "🕸️",
  },
  {
    id: "dashPlus",
    игра: "ksuha",
    плюсДля: "dash",
    уровень: ПЛЮС_НАВЫКИ.уровни.рывокПлюс,
    иконка: "💨",
  },
  {
    id: "armorPlus",
    игра: "ksuha",
    плюсДля: "armor",
    уровень: ПЛЮС_НАВЫКИ.уровни.броняПлюс,
    иконка: "🛡️",
  },
  {
    id: "spiderSensePlus",
    игра: "ksuha",
    плюсДля: "spiderSense",
    уровень: ПЛЮС_НАВЫКИ.уровни.паучьеЧутьёПлюс,
    иконка: "🕸️",
  },
  // ---------- БАБКА ----------
  {
    id: "resurrection",
    игра: "babka",
    уровень: 18,
    иконка: "✨",
  },
  {
    id: "repair",
    игра: "babka",
    уровень: 5,
    иконка: "🔧",
  },
  {
    id: "berserk",
    игра: "babka",
    уровень: 30,
    иконка: "🔥",
  },
  {
    id: "resurrectionPlus",
    игра: "babka",
    плюсДля: "resurrection",
    уровень: ПЛЮС_НАВЫКИ.уровни.воскрешениеПлюс,
    иконка: "✨",
  },
  {
    id: "repairPlus",
    игра: "babka",
    плюсДля: "repair",
    уровень: ПЛЮС_НАВЫКИ.уровни.ремонтПлюс,
    иконка: "🔧",
  },
  {
    id: "berserkPlus",
    игра: "babka",
    плюсДля: "berserk",
    уровень: ПЛЮС_НАВЫКИ.уровни.берсеркПлюс,
    иконка: "🔥",
  },
  // ---------- MATCH 3 ----------
  {
    id: "piggy",
    игра: "match3",
    уровень: 38,
    иконка: "🐷",
  },
  {
    id: "boom",
    игра: "match3",
    уровень: 20,
    иконка: "💥",
  },
  {
    id: "tactic",
    игра: "match3",
    уровень: 8,
    иконка: "♟️",
  },
  {
    id: "piggyPlus",
    игра: "match3",
    плюсДля: "piggy",
    уровень: ПЛЮС_НАВЫКИ.уровни.копилкаПлюс,
    иконка: "🐷",
  },
  {
    id: "boomPlus",
    игра: "match3",
    плюсДля: "boom",
    уровень: ПЛЮС_НАВЫКИ.уровни.бабахПлюс,
    иконка: "💥",
  },
  {
    id: "tacticPlus",
    игра: "match3",
    плюсДля: "tactic",
    уровень: ПЛЮС_НАВЫКИ.уровни.тактикПлюс,
    иконка: "🧭",
  },
  // ---------- DRIFT BOSS ----------

  {
    id: "durability",
    игра: "drift",
    уровень: 8,
    иконка: "🛡️",
  },
  {
    id: "durabilityPlus",
    игра: "drift",
    плюсДля: "durability",
    уровень: 60,
    иконка: "🛡️",
  },
  {
    id: "collector",
    игра: "drift",
    уровень: 20,
    иконка: "🪙",
  },
  {
    id: "collectorPlus",
    игра: "drift",
    плюсДля: "collector",
    уровень: 43,
    иконка: "🪙",
  },
  {
    id: "insurance",
    игра: "drift",
    уровень: 30,
    иконка: "⛑️",
  },
  {
    id: "insurancePlus",
    игра: "drift",
    плюсДля: "insurance",
    уровень: 78,
    иконка: "⛑️",
  },
];

export const НАВЫКИ: Навык[] = СПИСОК.map((н) => ({
  ...н,
  название: Т.навыки[н.id]?.название ?? н.id,
  описание: Т.навыки[н.id]?.описание ?? "",
}));

export function навыкиИгры(игра: ИграСНавыками): Навык[] {
  return НАВЫКИ.filter((н) => н.игра === игра);
}

export function открытыеНавыки(игра: ИграСНавыками, уровеньМастерства: number): Навык[] {
  return навыкиИгры(игра).filter((н) => уровеньМастерства >= н.уровень);
}

export function навыкОткрыт(id: ИдНавыка, уровеньМастерства: number): boolean {
  return НАВЫКИ.some((н) => н.id === id && уровеньМастерства >= н.уровень);
}
