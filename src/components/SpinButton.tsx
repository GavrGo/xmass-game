import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { АВТОМАТ, АССЕТЫ, СЛОТ } from "../config";
import { Картинка } from "./Icon";
import { естьФайл, useАссеты, картинкаUI } from "../lib/assets";
import { звук } from "../lib/sound";

/** Слои Ярмарки (холсты из SnowSlot.tsx): снег на красной части, на ободке сзади и спереди, красный свет и лучи. */
export type СнегКнопки = { кнопка: ReactNode; ободокСзади: ReactNode; ободок: ReactNode; свет: ReactNode };

// Кнопка Spin из трёх частей (по макету):
//   1) задняя металлическая рамка (стоит на месте),
//   2) красная часть (двигается: резко вжимается вниз и плавно возвращается),
//   3) передняя металлическая рамка (стоит на месте, поверх красной — красная «заезжает» под неё).
// e — масштаб: сколько пикселей экрана в одной единице рисунка.
export default function КнопкаСпин({
  e, подпись, приглушена, залипла = false, золото = false, снег, onНажатие, onДолгоеНажатие,
}: { e: number; подпись: ReactNode; приглушена: boolean; залипла?: boolean; золото?: boolean; снег?: СнегКнопки; onНажатие: () => void; onДолгоеНажатие?: () => void }) {
  useАссеты();
  const К = АВТОМАТ.кнопка;
  const есть_выкл = естьФайл(АССЕТЫ.папки.ui + АССЕТЫ.ui.кнопкаКраснаяВыкл) === true;
  // Золотой слот: золотые слои, если лежат в папке; иначе обычные + золотая тонировка
  const основание = картинкаUI("кнопкаОснование", золото);
  const красная = картинкаUI("кнопкаКрасная", золото);
  const краснаяВыкл = картинкаUI("кнопкаКраснаяВыкл", золото);
  const рамка = картинкаUI("кнопкаРамка", золото);
  const тон = (к: { золото: boolean }) => (золото && !к.золото ? "golden-tint" : "");
  const ПУТЬ = АССЕТЫ.папки.ui;
  const [нажата, setНажата] = useState(false);
  const началоНажатия = useRef(0);
  const таймер = useRef<ReturnType<typeof setTimeout>>();
  const таймерДолгий = useRef<ReturnType<typeof setTimeout>>();

  const вжать = () => {
    clearTimeout(таймер.current);
    clearTimeout(таймерДолгий.current);
    началоНажатия.current = performance.now();
    setНажата(true);
    // Долгое нажатие 3 сек → автоспин
    if (onДолгоеНажатие) {
      таймерДолгий.current = setTimeout(() => {
        onДолгоеНажатие();
      }, 1000);
    }
  };
  const отпустить = () => {
    clearTimeout(таймерДолгий.current);
    const осталось = Math.max(0, СЛОТ.кнопка.минУдержаниеМс - (performance.now() - началоНажатия.current));
    clearTimeout(таймер.current);
    таймер.current = setTimeout(() => setНажата(false), осталось);
  };

  const место = (р: { x: number; y: number; w: number; h: number }) => ({
    position: "absolute" as const, left: р.x * e, top: р.y * e, width: р.w * e, height: р.h * e,
  });

  // красная часть и её свет ездят вместе: вниз — резкий разгон (ease-in), вверх — быстрый старт и плавное замедление (ease-out)
  const внизу = нажата || залипла;
  const ход = {
    transform: внизу ? `translateY(${СЛОТ.кнопка.глубинаНажатия * e}px)` : "translateY(0)",
    transition: внизу
      ? `transform ${СЛОТ.кнопка.нажатиеМс}ms cubic-bezier(0.5, 0, 1, 0.6)`
      : `transform ${СЛОТ.кнопка.отпусканиеМс}ms cubic-bezier(0.1, 0.9, 0.2, 1)`,
  };

  return (
    <button
      type="button"
      onPointerDown={вжать}
      onPointerUp={отпустить}
      onPointerLeave={отпустить}
      onPointerCancel={отпустить}
      onClick={() => { звук.sfx("клик"); onНажатие(); }}
      className="select-none outline-none"
      style={{ position: "relative", display: "block", width: К.w * e, height: К.h * e, touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
    >
      {/* 1. Задняя рамка */}
      <div style={{ ...место(К.основание), zIndex: 1 }}>
        <Картинка путь={основание.путь} fallback={<div className="h-full w-full rounded-3xl bg-slate-600" />} className={`h-full w-full ${тон(основание)}`} />
      </div>

      {снег && <div className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 1 }}>{снег.ободокСзади}</div>}

      {/* 2. Красная часть: двигается вниз под переднюю рамку */}
      <div
        style={{
          ...место(К.красная),
          zIndex: 2,
          ...ход,
          filter: приглушена && !есть_выкл ? `saturate(${СЛОТ.кнопка.насыщенностьБезБилетов})` : undefined,
          willChange: "transform",
        }}
      >
        <Картинка
          путь={красная.путь}
          fallback={<div className="h-full w-full rounded-3xl bg-red-600" />}
          className={`h-full w-full ${тон(красная)}`}
        />
        {/* Золотой слот: бегущий блик по кнопке */}
        {золото && (
          <div className="golden-shine-mask pointer-events-none absolute inset-0" style={{ WebkitMaskImage: `url(/${ПУТЬ + АССЕТЫ.ui.кнопкаКрасная})`, maskImage: `url(/${ПУТЬ + АССЕТЫ.ui.кнопкаКрасная})` }}>
            <div className="golden-shine" />
          </div>
        )}
        {/* Погасшая красная часть: плавно проявляется поверх обычной (через opacity), когда крутить нельзя */}
        {есть_выкл && (
          <div className="absolute inset-0" style={{ opacity: приглушена ? 1 : 0, transition: `opacity ${СЛОТ.кнопка.затуханиеМс}ms ease` }}>
            <Картинка путь={краснаяВыкл.путь} fallback={null} className={`h-full w-full ${тон(краснаяВыкл)}`} />
          </div>
        )}
        <div
          className="absolute inset-x-0 flex items-center justify-center gap-1 whitespace-nowrap font-bold text-white"
          style={{ top: 10 * e, height: 110 * e, fontSize: 34 * e, textShadow: "0 1px 2px rgba(120,20,0,0.5)" }}
        >
          {подпись}
        </div>
        {/* Снег Ярмарки: лежит на красной части и вжимается вместе с ней */}
        {снег?.кнопка}
      </div>

      {/* 3. Передняя рамка */}
      <div style={{ ...место(К.рамка), zIndex: 3, pointerEvents: "none" }}>
        <Картинка путь={рамка.путь} fallback={null} className={`h-full w-full ${тон(рамка)}`} />
      </div>
      {/* Снег Ярмарки на передней части ободка и свет кнопки: гаснет вместе с ней */}
      {снег && <div className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 4 }}>{снег.ободок}</div>}
      {снег && (
        <div className="pointer-events-none absolute" style={{ left: К.красная.x * e, top: К.красная.y * e, zIndex: 5, ...ход }}>
          <div style={{ opacity: приглушена ? 0 : 1, transition: `opacity ${СЛОТ.кнопка.затуханиеМс}ms ease` }}>{снег.свет}</div>
        </div>
      )}
    </button>
  );
}
