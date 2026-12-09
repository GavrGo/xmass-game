import { АВТО_КНОПКА } from "../theme";
import { Картинка } from "./Icon";
import { useАссеты, картинкаUI } from "../lib/assets";

export default function КнопкаАвто({ e, вкл, золото = false, onНажатие }: { e: number; вкл: boolean; золото?: boolean; onНажатие: () => void }) {
  useАссеты();
  // Золотой слот: золотая кнопка, если файл лежит в папке ивентов; иначе обычная + тонировка
  const картинка = картинкаUI(вкл ? "автоспинВкл" : "автоспинВыкл", золото);
  return (
    <button
      onClick={onНажатие}
      aria-pressed={вкл}
      aria-label="Auto"
      className="relative block"
      style={{ width: 112 * e, height: 112 * e }}
    >
      <Картинка
        путь={картинка.путь}
        fallback={<span className="block h-full w-full rounded-full" style={{ background: вкл ? АВТО_КНОПКА.вкл : АВТО_КНОПКА.выкл }} />}
        className={`h-full w-full ${золото && !картинка.золото ? "golden-tint" : ""}`}
      />
      <span
        className="pointer-events-none absolute inset-0 flex items-center justify-center font-extrabold text-white"
        style={{ fontSize: 26 * e, textShadow: "0 1px 3px rgba(0,0,0,.7)", transform: "translateY(-9%)" }}
      >
        Auto
      </span>
    </button>
  );
}
