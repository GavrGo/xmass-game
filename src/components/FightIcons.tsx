// Векторные иконки боя с торговцем (карточный рогалик): категории, эффекты карт, статусы, намерения торговца, товары лавки.
// Рисуются кодом (svg 24×24), заливка + тёмный контур — читаются и в 10–12 px. Использование: <ИконкаБоя вид="яд" размер={14} />.
import type { CSSProperties, ReactNode } from "react";
import { ЧЕРЕП, ЧЕРЕП_ДЫРЫ } from "../lib/skull";

export type ВидИконки =
  | "rage" | "shadow" | "life" | "mix"
  | "урон" | "серия" | "тяжёлая" | "яд" | "броня" | "уклон" | "шипы" | "лечение" | "реген" | "сила" | "слабость"
  | "добор" | "энергия" | "сжечь" | "порча" | "злость" | "замах"
  | "зелье" | "макс" | "свиток" | "оберег" | "hp" | "колода" | "лавка"
  | "крит" | "оглушение" | "изгнание" | "путь" | "цепь" | "демон";

const К = "#1a0604"; // контур
const ш = { stroke: К, strokeWidth: 1.6, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };

// одна сабля: клинок, гарда, рукоять
const Клинок = ({ цв = "#e9edf5", поворот = 0 }: { цв?: string; поворот?: number }) => (
  <g transform={`rotate(${поворот} 12 12)`}>
    <path d="M12 1.2l3.4 3.6v10.2H8.6V4.8z" fill={цв} {...ш} />
    <path d="M12 3.4v11" stroke="#8a93a8" strokeWidth={1} />
    <path d="M6.4 15h11.2v2.6H6.4z" fill="#ffb347" {...ш} />
    <path d="M10.6 17.6h2.8v3.2h-2.8z" fill="#7a3b1c" {...ш} />
    <circle cx="12" cy="21.6" r="1.5" fill="#ffb347" {...ш} />
  </g>
);
const Щит = ({ цв = "#6aa8ff" }: { цв?: string }) => (
  <>
    <path d="M12 2.4l8 3v6.1c0 5-3.4 8.4-8 10.1-4.6-1.7-8-5.1-8-10.1V5.4z" fill={цв} {...ш} />
    <path d="M12 5.2v13.6c3-1.4 5.2-3.9 5.2-7.3V7.3z" fill="#fff" opacity=".28" />
  </>
);
const Сердце = ({ цв = "#5fdc8a" }: { цв?: string }) => (
  <path d="M12 20.6s-8.2-4.8-8.2-10.6c0-2.8 2.1-4.9 4.6-4.9 1.6 0 2.9.8 3.6 2 .7-1.2 2-2 3.6-2 2.5 0 4.6 2.1 4.6 4.9 0 5.8-8.2 10.6-8.2 10.6z" fill={цв} {...ш} />
);
const Плюс = ({ x = 12, y = 11, цв = "#fff" }: { x?: number; y?: number; цв?: string }) => (
  <path d={`M${x - 1.2} ${y - 3.6}h2.4v2.4h2.4v2.4h-2.4v2.4h-2.4v-2.4h-2.4v-2.4h2.4z`} fill={цв} stroke={К} strokeWidth={0.9} strokeLinejoin="round" />
);
const Молния = ({ цв = "#ffd23a" }: { цв?: string }) => <path d="M13.6 2L5.2 13.4h5.6L9.6 22l9.2-12.2h-5.9z" fill={цв} {...ш} />;
const Пламя = ({ цв = "#ff7a2a", ядро = "#ffd23a" }: { цв?: string; ядро?: string }) => (
  <>
    <path d="M12 21.6c-4 0-6.6-2.8-6.6-6.4 0-3.6 2.6-5.6 3.6-9.4 1.4 1.4 2 2.8 2 4.4 1.2-1.6 2.6-4 2.2-7.8 3.6 2.4 6.4 6.6 6.4 12.4 0 4-3 6.8-7.6 6.8z" fill={цв} {...ш} />
    <path d="M12 20c-1.9 0-3.1-1.3-3.1-3 0-1.8 1.4-2.8 2-4.6.9 1.1 1.4 1.6 1.6 2.8.8-.7 1.3-1.5 1.5-2.6 1.1 1.2 1.8 2.6 1.8 4.2 0 1.9-1.5 3.2-3.8 3.2z" fill={ядро} />
  </>
);
const Капля = ({ цв = "#9be05a" }: { цв?: string }) => (
  <path d="M12 2.5c3.4 4.6 6.6 8.4 6.6 12.1a6.6 6.6 0 0 1-13.2 0c0-3.7 3.2-7.5 6.6-12.1z" fill={цв} {...ш} />
);
const Карты = () => (
  <>
    <rect x="3.4" y="5.2" width="10.4" height="14.4" rx="1.8" fill="#c9b8ff" transform="rotate(-12 8.6 12.4)" {...ш} />
    <rect x="9.6" y="4.2" width="10.4" height="14.4" rx="1.8" fill="#fff4dc" {...ш} />
    <path d="M14.8 8.6l1.6 2.6-1.6 2.6-1.6-2.6z" fill="#ff6a3d" stroke={К} strokeWidth={0.8} />
  </>
);
const Череп = ({ цв = "#f3e6e0" }: { цв?: string }) => (
  <g transform="translate(2.4 2.4) scale(.192)"><path d={ЧЕРЕП} fill={цв} stroke={К} strokeWidth={7} strokeLinejoin="round" /><path d={ЧЕРЕП_ДЫРЫ} fill={К} /></g>
);

const ФИГУРЫ: Record<ВидИконки, ReactNode> = {
  // категории
  rage: <><Клинок поворот={-40} цв="#ffd7c9" /><Клинок поворот={40} цв="#ff9a7a" /></>,
  shadow: <Щит />,
  life: <><Сердце /><Плюс y={11.6} /></>,
  // жетон «без отказа»: два звена цепи
  цепь: <><rect x="2.4" y="8.2" width="11" height="7.6" rx="3.8" transform="rotate(-35 7.9 12)" fill="none" stroke={К} strokeWidth={4.4} /><rect x="2.4" y="8.2" width="11" height="7.6" rx="3.8" transform="rotate(-35 7.9 12)" fill="none" stroke="#c9d0dc" strokeWidth={2.2} /><rect x="10.6" y="8.2" width="11" height="7.6" rx="3.8" transform="rotate(-35 16.1 12)" fill="none" stroke={К} strokeWidth={4.4} /><rect x="10.6" y="8.2" width="11" height="7.6" rx="3.8" transform="rotate(-35 16.1 12)" fill="none" stroke="#eef2f8" strokeWidth={2.2} /></>,
  // проклятый режим: рогатая морда демона
  демон: <><path d="M4.6 3.2c.2 3 1.2 4.8 3 5.8M19.4 3.2c-.2 3-1.2 4.8-3 5.8" fill="none" stroke={К} strokeWidth={3.6} strokeLinecap="round" /><path d="M4.6 3.2c.2 3 1.2 4.8 3 5.8M19.4 3.2c-.2 3-1.2 4.8-3 5.8" fill="none" stroke="#ffb347" strokeWidth={1.8} strokeLinecap="round" /><path d="M12 6.4c4.6 0 7.6 3 7.6 7.2 0 4.4-3.4 7.4-7.6 7.4s-7.6-3-7.6-7.4c0-4.2 3-7.2 7.6-7.2z" fill="#d8261c" {...ш} /><path d="M7.6 11.6l3 1.4M16.4 11.6l-3 1.4" stroke={К} strokeWidth={1.8} strokeLinecap="round" /><circle cx="9.2" cy="13.4" r="1.1" fill="#ffe08a" /><circle cx="14.8" cy="13.4" r="1.1" fill="#ffe08a" /><path d="M8.6 16.4c1.2 1.4 5.6 1.4 6.8 0" fill="none" stroke={К} strokeWidth={1.6} strokeLinecap="round" /></>,
  mix: <path d="M12 2.2l2.7 6.3 6.8.6-5.2 4.5 1.6 6.7L12 16.7l-5.9 3.6 1.6-6.7-5.2-4.5 6.8-.6z" fill="#ffd34d" {...ш} />,
  // эффекты карт
  урон: <Клинок поворот={35} />,
  серия: <><g transform="translate(-3 1) scale(.9)"><Клинок поворот={35} /></g><g transform="translate(4.2 -.4) scale(.9)"><Клинок поворот={35} цв="#ffd0bf" /></g></>,
  тяжёлая: <><path d="M12 1.8l2.6 5.6 6-1.7-3 5.4 4.6 3.9-6.2.6.6 6.2L12 18l-4.6 3.8.6-6.2-6.2-.6 4.6-3.9-3-5.4 6 1.7z" fill="#ff5a1f" {...ш} /><path d="M12 7.4l1.4 3 3.2-.9-1.6 2.9 2.5 2.1-3.3.3.3 3.3-2.5-2-2.5 2 .3-3.3-3.3-.3 2.5-2.1-1.6-2.9 3.2.9z" fill="#ffd23a" /></>,
  яд: <><Капля /><g transform="translate(7.2 10.2) scale(.4)"><Череп цв="#1d3d0e" /></g></>,
  броня: <Щит />,
  уклон: <><path d="M3 8.4h11.2a3 3 0 1 0-3-3" fill="none" stroke={К} strokeWidth={4.4} strokeLinecap="round" /><path d="M3 8.4h11.2a3 3 0 1 0-3-3" fill="none" stroke="#bfe6ff" strokeWidth={2.2} strokeLinecap="round" />
    <path d="M3 13.2h15a3.2 3.2 0 1 1-3.2 3.2" fill="none" stroke={К} strokeWidth={4.4} strokeLinecap="round" /><path d="M3 13.2h15a3.2 3.2 0 1 1-3.2 3.2" fill="none" stroke="#e6f6ff" strokeWidth={2.2} strokeLinecap="round" />
    <path d="M3 18h6" stroke={К} strokeWidth={4.4} strokeLinecap="round" /><path d="M3 18h6" stroke="#bfe6ff" strokeWidth={2.2} strokeLinecap="round" /></>,
  шипы: <><Щит цв="#4f7fc4" /><path d="M2 9.6L5 8.4M22 9.6L19 8.4M12 .6v3M3.6 16.4l2.8-1M20.4 16.4l-2.8-1" stroke={К} strokeWidth={3.4} strokeLinecap="round" /><path d="M2 9.6L5 8.4M22 9.6L19 8.4M12 .6v3M3.6 16.4l2.8-1M20.4 16.4l-2.8-1" stroke="#e9edf5" strokeWidth={1.6} strokeLinecap="round" /></>,
  лечение: <><Сердце /><Плюс y={11.6} /></>,
  реген: <><Сердце цв="#3fbf6e" /><path d="M8.6 11.4a3.4 3.4 0 0 1 6.2-1.6M15.4 12.2a3.4 3.4 0 0 1-6.2 1.6" fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" /><path d="M15.6 7.6l-.6 2.6-2.4-.8zM8.4 16.4l.6-2.6 2.4.8z" fill="#fff" /></>,
  сила: <><path d="M5 20.4V11l3.2-4.4h4.4l1.4 3H17l2.4 3.4v7.4z" fill="#ff8a5a" {...ш} /><path d="M8.2 6.6v4.8M11.4 6.6v4.6M14 9.6v3" stroke={К} strokeWidth={1.3} /><path d="M12 1.6l2.2 3H9.8z" fill="#ffd23a" {...ш} /></>,
  // слабость: сломанный клинок и стрелка вниз
  слабость: <><g transform="translate(-3 0)"><Клинок поворот={0} цв="#a9a2c4" /></g><path d="M7.4 7.2l3.6 1.4-3.2 1.6 3.4 1.6" fill="none" stroke={К} strokeWidth={1.4} strokeLinejoin="round" />
    <path d="M18 5v10.4M14.4 12.2l3.6 3.8 3.6-3.8" fill="none" stroke={К} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" /><path d="M18 5v10.4M14.4 12.2l3.6 3.8 3.6-3.8" fill="none" stroke="#ff4d6d" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></>,
  добор: <Карты />,
  энергия: <><path d="M12 1.8l8.6 10.2L12 22.2 3.4 12z" fill="#ffc93a" {...ш} /><path d="M12 4.6l5.6 7.4H12z" fill="#fff6c0" opacity=".85" /></>,
  сжечь: <Пламя />,
  порча: <><rect x="4.4" y="3" width="15.2" height="18" rx="2" fill="#4a3a2c" {...ш} /><path d="M7.4 7.4h9.2M7.4 10.6h6.4" stroke="#a08a70" strokeWidth={1.4} strokeLinecap="round" /><g transform="translate(7.6 11.2) scale(.38)"><Череп цв="#c9ff9a" /></g></>,
  злость: <><circle cx="12" cy="12.6" r="8.8" fill="#ff5a3a" {...ш} /><path d="M6.6 9.2l3.6 1.6M17.4 9.2l-3.6 1.6" stroke={К} strokeWidth={1.8} strokeLinecap="round" /><circle cx="9" cy="12.4" r="1.1" fill={К} /><circle cx="15" cy="12.4" r="1.1" fill={К} /><path d="M8.6 17.6c2-1.6 4.8-1.6 6.8 0" fill="none" stroke={К} strokeWidth={1.6} strokeLinecap="round" /><path d="M15.6 1.8l1.4 2.4 2.4-1.4" fill="none" stroke="#ffd23a" strokeWidth={1.4} strokeLinecap="round" /></>,
  замах: <><path d="M4 20c0-8.6 6-14.4 15.4-15" fill="none" stroke={К} strokeWidth={4.4} strokeLinecap="round" /><path d="M4 20c0-8.6 6-14.4 15.4-15" fill="none" stroke="#ffb347" strokeWidth={2.2} strokeLinecap="round" strokeDasharray="3 2.4" /><path d="M16.4 1.8l4.4 3.2-4 3.6z" fill="#ff5a1f" {...ш} /></>,
  // товары лавки и предметы
  зелье: <><path d="M9.4 2.4h5.2v2h-.8v4.2c3 1.2 5 3.9 5 7 0 3.6-3 6.2-6.8 6.2s-6.8-2.6-6.8-6.2c0-3.1 2-5.8 5-7V4.4h-.8z" fill="#e9f6ff" {...ш} /><path d="M6.4 14.8h11.2c-.2 3-2.6 5-5.6 5s-5.4-2-5.6-5z" fill="#ff4d6d" /><circle cx="10" cy="16.6" r="1" fill="#fff" opacity=".8" /></>,
  макс: <><Сердце цв="#ff4d6d" /><path d="M12 6.6l3.2 3.6h-2v4.2h-2.4v-4.2h-2z" fill="#fff" stroke={К} strokeWidth={0.9} strokeLinejoin="round" /></>,
  свиток: <><path d="M6 4.4h11.6a2.4 2.4 0 0 1 0 4.8H17v10.4a2.4 2.4 0 0 1-2.4 2.4H5.4a2.4 2.4 0 0 1 0-4.8H6z" fill="#f3dfb0" {...ш} /><path d="M8.6 9.6l5 5M13.6 9.6l-5 5" stroke="#c0200c" strokeWidth={2.2} strokeLinecap="round" /></>,
  оберег: <><path d="M12 1.8v3.4" stroke={К} strokeWidth={2} /><circle cx="12" cy="13.6" r="7.6" fill="#ffd34d" {...ш} /><circle cx="12" cy="13.6" r="4.4" fill="#ff6a3d" {...ш} /><path d="M12 10.8l.9 1.9 2 .2-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.2z" fill="#fff6c0" /></>,
  hp: <Сердце цв="#ff4d6d" />,
  // крит: прицел-звезда с разлётом
  крит: <><path d="M12 1.4l2.2 6.6 6.8-.6-5.4 4.6 2.6 6.6L12 14.8l-6.2 3.8 2.6-6.6L3 7.4l6.8.6z" fill="#ffd23a" {...ш} /><circle cx="12" cy="11" r="2.6" fill="#ff3a1a" {...ш} /><path d="M2 21.4l3.4-3M22 21.4l-3.4-3" stroke="#ffd23a" strokeWidth={1.8} strokeLinecap="round" /></>,
  // оглушение: звёздочки по кругу над головой
  оглушение: <><ellipse cx="12" cy="13" rx="9.4" ry="4.2" fill="none" stroke={К} strokeWidth={3.4} /><ellipse cx="12" cy="13" rx="9.4" ry="4.2" fill="none" stroke="#bfe6ff" strokeWidth={1.6} strokeDasharray="3 2" />
    <path d="M5 6.6l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2L2.1 8.8l2-.3z" fill="#ffd23a" {...ш} /><path d="M18.6 8.2l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill="#ffd23a" {...ш} /><path d="M12 14.6l.9 1.9 2 .3-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.3z" fill="#fff6c0" {...ш} /></>,
  // изгнание: карта, рассыпающаяся в пепел
  изгнание: <><path d="M4.6 4.2l9.6-1.6 1.4 8.8-5 6.6-5.2.8z" fill="#f3dfb0" {...ш} /><path d="M15.6 11.4l-5 6.6" stroke="#c0200c" strokeWidth={1.6} strokeLinecap="round" /><rect x="15.6" y="13.4" width="2.4" height="2.4" fill="#ff7a2a" stroke={К} strokeWidth={.8} /><rect x="18.8" y="10.4" width="2" height="2" fill="#ffb347" stroke={К} strokeWidth={.8} /><rect x="17.8" y="17.4" width="1.8" height="1.8" fill="#7a3b1c" stroke={К} strokeWidth={.8} /><rect x="20.6" y="14.8" width="1.4" height="1.4" fill="#ff7a2a" /></>,
  // путь заново: круговая стрелка
  путь: <><path d="M19.4 12a7.4 7.4 0 1 1-2.2-5.2" fill="none" stroke={К} strokeWidth={4.4} strokeLinecap="round" /><path d="M19.4 12a7.4 7.4 0 1 1-2.2-5.2" fill="none" stroke="#ffb347" strokeWidth={2.2} strokeLinecap="round" /><path d="M20.6 2.6v6h-6z" fill="#ff5a1f" {...ш} /></>,
  колода: <Карты />,
  лавка: <><path d="M3.4 9.4l1.4-5.4h14.4l1.4 5.4z" fill="#ff6a3d" {...ш} /><path d="M4.6 9.4h14.8v11H4.6z" fill="#5a1a10" {...ш} /><path d="M9.6 20.4v-6h4.8v6" fill="#ffd34d" {...ш} /></>,
};

export function ИконкаБоя({ вид, размер = 16, className = "", style }: { вид: ВидИконки; размер?: number | string; className?: string; style?: CSSProperties }) {
  return (
    <svg className={`ficon ${className}`} width={размер} height={размер} viewBox="0 0 24 24" aria-hidden style={style}>
      {ФИГУРЫ[вид]}
    </svg>
  );
}
