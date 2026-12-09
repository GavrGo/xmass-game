// Поле для ввода числа (ставки, обмен). Почему не обычный <input type="number">:
//  • при тапе всё содержимое выделяется — «1» по умолчанию не надо стирать, новое число его заменяет;
//  • пока игрок печатает, число не зажимается в границы (иначе «50» превращалось в «150» или «1»),
//    границы применяются, когда поле теряет фокус или нажали «Готово»;
//  • цифровая клавиатура с кнопкой «Готово»; прокрутку к полю и скрытие меню делает src/lib/keyboard.ts.
import { useEffect, useRef, useState, type CSSProperties } from "react";

export default function ПолеЧисла({
  значение, onChange, мин = 0, макс = Infinity, пустоеМожно = false, disabled, placeholder, className = "", style, ariaLabel,
}: {
  значение: number | "";
  onChange: (n: number | "") => void;
  мин?: number;
  макс?: number;
  /** можно оставить поле пустым (например, «сколько обменять») — тогда onChange("") */
  пустоеМожно?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}) {
  const [текст, setТекст] = useState<string | null>(null); // null — поле не в фокусе, показываем значение
  const эл = useRef<HTMLInputElement>(null);
  const зажать = (n: number) => Math.max(мин, Math.min(макс, Math.floor(n)));

  // Значение поменяли снаружи (кнопки ±, «Всё») — пока печатают, не перебиваем
  useEffect(() => { if (текст !== null && document.activeElement !== эл.current) setТекст(null); }, [значение]); // eslint-disable-line react-hooks/exhaustive-deps

  const применить = () => {
    if (текст === null) return;
    if (текст === "") onChange(пустоеМожно ? "" : мин);
    else onChange(зажать(Number(текст)));
    setТекст(null);
  };

  return (
    <input
      ref={эл}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      enterKeyHint="done"
      autoComplete="off"
      disabled={disabled}
      placeholder={placeholder}
      aria-label={ariaLabel}
      value={текст ?? String(значение)}
      onFocus={(e) => {
        setТекст(String(значение));
        const поле = e.currentTarget;
        requestAnimationFrame(() => поле.select()); // прокрутку к полю делает src/lib/keyboard.ts
      }}
      onChange={(e) => {
        const цифры = e.target.value.replace(/\D/g, "").slice(0, 9);
        // больше максимума напечатать нельзя — сразу показываем максимум
        setТекст(цифры !== "" && Number(цифры) > макс ? String(макс) : цифры);
        if (цифры !== "") onChange(зажать(Math.max(мин, Number(цифры))));
        else if (пустоеМожно) onChange("");
      }}
      onBlur={применить}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className={className}
      style={style}
    />
  );
}
