import { ИконкаЧерепа } from "./Skull";
import { Иконка } from "./Icon";
import type { АССЕТЫ } from "../config";
import { ИконкаБоя, type ВидИконки } from "./FightIcons";

const ЗНАКИ: Record<string, keyof typeof АССЕТЫ.иконки> = {
  "🪙": "фишки", "🎟️": "билеты", "🎟": "билеты", "❤️": "хэпэшки", "❤": "хэпэшки",
};

// проклятые игры и бой с торговцем: категории очков, жетоны дуэлей, проклятый режим — векторные иконки боя
const БОЙ: Record<string, ВидИконки> = { "⚔️": "rage", "⚔": "rage", "🛡️": "shadow", "🛡": "shadow", "💚": "life", "⛓️": "цепь", "⛓": "цепь", "😈": "демон" };

// Выводит строку, заменяя эмодзи валют (🪙 🎟️ ❤️) на картинки из assets/icons (slot-chip / slot-ticket / slot-heart).
export default function Эм({ children, размер = 16 }: { children: string; размер?: number }) {
  const части = String(children).split(/(🪙|🎟\uFE0F?|❤\uFE0F?|💀|☠\uFE0F?|⚔\uFE0F?|🛡\uFE0F?|💚|⛓\uFE0F?|😈)/);
  return (
    <>
      {части.map((ч, i) =>
        ЗНАКИ[ч] ? <Иконка key={i} имя={ЗНАКИ[ч]} размер={размер} className="mx-0.5 align-middle" />
          : БОЙ[ч] ? <ИконкаБоя key={i} вид={БОЙ[ч]} размер={размер} className="mx-0.5 inline-block align-middle" />
          : ч === "💀" || ч.startsWith("☠") ? <ИконкаЧерепа key={i} размер={размер} className="mx-0.5 inline-block align-middle" /> // череп игры, как на костях
          : ч
      )}
    </>
  );
}
