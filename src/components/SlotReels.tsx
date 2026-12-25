import { forwardRef, memo, useImperativeHandle, useState, type Dispatch, type SetStateAction } from "react";
import { АВТОМАТ, ВСЕ_СИМВОЛЫ_СЛОТА, путьКартинкиСимвола } from "../config";
import { Картинка } from "./Icon";

// Три барабана внутри экрана автомата. Каждый барабан показывает 3 символа: сверху и снизу — тусклые «соседи».
// Картинки символов: public/assets/icons/slot-<id>.png (heart, chip, ticket, bomb, gift). Нет файла — эмодзи.
// e — масштаб: сколько пикселей экрана в одной единице рисунка.
// Символы хранятся здесь, а не на главном экране: при вращении они меняются 12 раз в секунду, и вместе с ними
// пересобирался бы весь экран — телефон дёргался. Главный экран управляет барабанами через ref.
export interface Барабаны {
  символы: Dispatch<SetStateAction<string[]>>;
  соседи: Dispatch<SetStateAction<[string, string][]>>;
  крутятся: Dispatch<SetStateAction<boolean[]>>;
}

const SlotReels = forwardRef<Барабаны, { e: number; случайный: () => string }>(function SlotReels({ e, случайный }, ref) {
  const [символы, setСимволы] = useState<string[]>(() => [случайный(), случайный(), случайный()]);
  const [соседи, setСоседи] = useState<[string, string][]>(() => [0, 1, 2].map(() => [случайный(), случайный()] as [string, string]));
  const [крутятся, setКрутятся] = useState<boolean[]>([false, false, false]);
  useImperativeHandle(ref, () => ({ символы: setСимволы, соседи: setСоседи, крутятся: setКрутятся }), []);
  const { экран, символ, шагСимволов, яркостьСоседей } = АВТОМАТ;
  const колонка = экран.w / 3;

  const ячейка = (id: string, центрY: number, тусклый: boolean) => {
    const эм = ВСЕ_СИМВОЛЫ_СЛОТА.find((с) => с.id === id)?.эмодзи ?? "";
    return (
      <div
        style={{
          position: "absolute", left: (колонка - символ) / 2 * e, top: (центрY - символ / 2) * e, width: символ * e, height: символ * e,
          opacity: тусклый ? яркостьСоседей : 1,
          filter: тусклый ? "brightness(0.8)" : undefined,
        }}
        className="flex items-center justify-center"
      >
        {id ? (
          <Картинка путь={путьКартинкиСимвола(id)} fallback={<span style={{ fontSize: символ * 0.7 * e }}>{эм}</span>} className="h-full w-full object-contain" />
        ) : (
          <span style={{ fontSize: символ * 0.7 * e }}>{эм}</span>
        )}
      </div>
    );
  };

  return (
    <div style={{ position: "absolute", inset: 0, display: "flex" }}>
      {символы.map((id, i) => (
        <div key={i} className={крутятся[i] ? "reel-shake" : ""} style={{ position: "relative", width: колонка * e, height: экран.h * e }}>
          {ячейка(соседи[i][0], экран.h / 2 - шагСимволов, true)}
          {ячейка(id, экран.h / 2, false)}
          {ячейка(соседи[i][1], экран.h / 2 + шагСимволов, true)}
        </div>
      ))}
    </div>
  );
});

export default memo(SlotReels);
