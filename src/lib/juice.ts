// Мелкие помощники для «сочных» эффектов: тряска, набегающее число, серия вибраций.
// Всё на Web Animations API и requestAnimationFrame — без тяжёлых фильтров.
// При системной настройке «уменьшить движение» тряска не делается, числа сразу встают на место.
import { useEffect, useState } from "react";
import { хаптик } from "./haptic";

export function меньшеДвижения(): boolean {
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}

/** Встряхнуть элемент. сила — размах в px, мс — длительность. Затухает к концу. */
export function трясти(эл: Element | null | undefined, сила = 8, мс = 420) {
  if (!эл || меньшеДвижения() || !(эл as HTMLElement).animate) return;
  const шагов = Math.max(4, Math.round(мс / 45));
  const кадры: Keyframe[] = [];
  for (let i = 0; i <= шагов; i++) {
    const к = i === шагов ? 0 : сила * (1 - i / шагов);
    const x = (Math.random() * 2 - 1) * к;
    const y = (Math.random() * 2 - 1) * к * 0.7;
    const r = (Math.random() * 2 - 1) * к * 0.12;
    кадры.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${r.toFixed(2)}deg)` });
  }
  (эл as HTMLElement).animate(кадры, { duration: мс, easing: "linear" });
}

/** Серия вибраций: стили по очереди через шаг мс. */
export function хаптикСерия(стили: Parameters<typeof хаптик>[0][], шаг = 90) {
  стили.forEach((с, i) => setTimeout(() => хаптик(с), i * шаг));
}

/** Число, которое плавно набегает от «от» до «до» (ease-out) после задержки. */
export function useСчётчик(до: number, { от = 0, мс = 900, задержка = 0 }: { от?: number; мс?: number; задержка?: number } = {}): number {
  const [n, setN] = useState(меньшеДвижения() ? до : от);
  useEffect(() => {
    if (меньшеДвижения()) { setN(до); return; }
    let кадр = 0;
    let старт = 0;
    setN(от);
    const т = setTimeout(() => {
      const шаг = (t: number) => {
        if (!старт) старт = t;
        const p = Math.min(1, (t - старт) / мс);
        const e = 1 - Math.pow(1 - p, 3);
        setN(Math.round(от + (до - от) * e));
        if (p < 1) кадр = requestAnimationFrame(шаг);
      };
      кадр = requestAnimationFrame(шаг);
    }, задержка);
    return () => { clearTimeout(т); cancelAnimationFrame(кадр); };
  }, [до, от, мс, задержка]);
  return n;
}
