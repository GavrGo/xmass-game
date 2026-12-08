import { Т } from "../texts";
import { getSafeTop } from "../lib/telegram";

/** Кнопка «Выйти» в левом верхнем углу во время забега: завершает забег и показывает итог. */
export default function ExitButton({ onClick, safeTop }: { onClick: () => void; safeTop?: number }) {
  return (
    <button
      type="button"
      data-ui
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className="absolute left-3 z-40 rounded-full border border-white/15 bg-[#1E1F24]/85 px-3.5 py-2 text-[12px] font-bold text-white/80 shadow-[0_6px_18px_rgba(0,0,0,0.5)] backdrop-blur-md transition active:scale-95"
      style={{ top: (safeTop ?? getSafeTop()) + 12, touchAction: "manipulation" }}
    >
      {Т.общее.выйтиИзЗабега}
    </button>
  );
}
