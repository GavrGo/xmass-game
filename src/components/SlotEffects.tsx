import { memo, useEffect, useMemo, useState } from "react";
import { Картинка } from "./Icon";
import { путьКартинкиСимвола } from "../config";

const КАПЕЛЬ = 36, ГРУПП = 8, РАЗБРОС = 800; // капли стартуют в течение РАЗБРОС мс

const Капли = memo(function Капли({ эмодзи, id, номер }: { эмодзи: string; id: string; номер: number }) {
  const частицы = useMemo(() => {
    const с = Math.round((номер * КАПЕЛЬ) / ГРУПП), до = Math.round(((номер + 1) * КАПЕЛЬ) / ГРУПП);
    return Array.from({ length: до - с }, () => ({
      left: Math.random() * 100,
      delay: Math.random() * (РАЗБРОС / ГРУПП),
      dur: 1.8 + Math.random() * 1.4,
      size: 22 + Math.random() * 22,
      rot: Math.round(Math.random() * 720 - 360),
    }));
  }, []);
  return (
    <>
      {частицы.map((ч, i) => (
        <span
          key={i}
          className="confetti absolute top-0"
          style={{
            left: `${ч.left}%`,
            fontSize: ч.size,
            width: ч.size,
            height: ч.size,
            animationDelay: `${ч.delay}ms`,
            animationDuration: `${ч.dur}s`,
            ["--rot" as any]: `${ч.rot}deg`,
          }}
        >
          <Картинка путь={путьКартинкиСимвола(id)} fallback={<span>{эмодзи}</span>} className="h-full w-full object-contain" />
        </span>
      ))}
    </>
  );
});

// Падающие эмодзи по всему экрану (конфетти): сердечки, монетки, билетики, подарки.
// Капли создаются группами, по мере старта: все 36 сразу рождались в одном кадре с цифрами и вспышкой карт — телефон дёргался.
// Слой 48 — выше всего автомата (шкала престижа, кнопка Spin), но под верхней панелью (TopBar, 49) и нижним меню (50).
export function Конфетти({ эмодзи, id }: { эмодзи: string; id: string }) {
  const [групп, setГрупп] = useState(0);
  useEffect(() => {
    if (групп >= ГРУПП) return;
    const т = setTimeout(() => setГрупп((n) => n + 1), РАЗБРОС / ГРУПП);
    return () => clearTimeout(т);
  }, [групп]);
  return (
    <div className="pointer-events-none fixed inset-0 z-[48] overflow-hidden">
      {Array.from({ length: групп }, (_, i) => <Капли key={i} номер={i} эмодзи={эмодзи} id={id} />)}
    </div>
  );
}

// Взрыв: вспышка, 💥 и затемнение радиальным градиентом от центра (сажа).
export function Взрыв() {
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center overflow-hidden">
      <div className="boom-flash absolute inset-0 bg-white" />
      <div
        className="soot-fade absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(0,0,0,0.98) 0%, rgba(25,12,0,0.93) 35%, rgba(0,0,0,0.65) 70%, rgba(0,0,0,0.3) 100%)",
        }}
      />
      <div className="boom-emoji text-[8rem] leading-none">💥</div>
    </div>
  );
}
