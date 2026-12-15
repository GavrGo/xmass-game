// Карта рассыпается в пыль: её картинка режется на маленькие кубики, и они улетают вверх-вправо и гаснут.
// Используется, когда карту сжигает бомба 💣💣💣 или игрок меняет её на новую.
// Рисуется в canvas поверх экрана в том месте, где лежала карта, и сам убирается по окончании.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { ИдБуста } from "../config";
import { редкость } from "../game/boosts";
import { Т } from "../texts";
import { ВИД_РЕДКОСТИ, путьАртаКарты } from "./BoostCard";

const КУБИК = 5;          // размер кусочка, px
const ЗАПАС = 140;        // насколько canvas больше карты (куда разлетается пыль), px
const РАЗБЕГ_МС = 420;    // за сколько «волна» проходит по карте
const ЖИЗНЬ_МС = [650, 1100]; // сколько летит один кусочек

interface Кусочек { x: number; y: number; vx: number; vy: number; старт: number; жизнь: number }

export default function CardDust({ id, rect, боком = false, onDone, нарисовать }: {
  id: ИдБуста | string;
  /** Своя отрисовка карты (бой с торговцем): рисует в контекст размером w×h (уже с учётом dpr). Без неё — карта-усилитель слота. */
  нарисовать?: (ctx: CanvasRenderingContext2D, w: number, h: number) => Promise<void>;
  rect: DOMRect;          // где лежала карта на экране
  боком?: boolean;        // карта повёрнута на 90° (верх смотрит вправо), как на полке
  onDone: () => void;
}) {
  const холст = useRef<HTMLCanvasElement>(null);
  const готово = useRef(onDone);
  готово.current = onDone;

  useEffect(() => {
    const c = холст.current;
    if (!c || (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches)) { готово.current(); return; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = rect.width, h = rect.height;
    const W = w + ЗАПАС * 2, H = h + ЗАПАС * 2;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) { готово.current(); return; }

    // Снимок карты в отдельный canvas: из него берём кусочки
    const снимок = document.createElement("canvas");
    снимок.width = Math.round(w * dpr); снимок.height = Math.round(h * dpr);
    const sx = снимок.getContext("2d")!;
    const нарисоватьКарту = (img: HTMLImageElement | null) => {
      sx.save();
      sx.translate(снимок.width / 2, снимок.height / 2);
      if (боком) sx.rotate(Math.PI / 2);
      const cw = (боком ? h : w) * dpr, ch = (боком ? w : h) * dpr;
      const r = cw * 0.075;
      sx.beginPath();
      if (sx.roundRect) sx.roundRect(-cw / 2, -ch / 2, cw, ch, r); else sx.rect(-cw / 2, -ch / 2, cw, ch);
      sx.clip();
      if (img) sx.drawImage(img, -cw / 2, -ch / 2, cw, ch);
      else {
        sx.fillStyle = ВИД_РЕДКОСТИ[редкость(id as ИдБуста)].цвет;
        sx.globalAlpha = 0.5; sx.fillRect(-cw / 2, -ch / 2, cw, ch); sx.globalAlpha = 1;
        sx.font = `${cw * 0.5}px sans-serif`; sx.textAlign = "center"; sx.textBaseline = "middle";
        sx.fillText(Т.бусты.карты[id as ИдБуста].значок, 0, 0);
      }
      sx.restore();
    };

    let кадр = 0;
    let отменено = false;
    const пуск = () => {
      if (отменено) return;
      const кусочки: Кусочек[] = [];
      const шаг = КУБИК;
      for (let y = 0; y < h; y += шаг) {
        for (let x = 0; x < w; x += шаг) {
          // волна идёт с правого края (он виден из-за края экрана) влево
          const волна = (1 - x / w) * РАЗБЕГ_МС + (y / h) * 80;
          кусочки.push({
            x, y,
            vx: 60 + Math.random() * 160,
            vy: -(40 + Math.random() * 150),
            старт: волна + Math.random() * 160,
            жизнь: ЖИЗНЬ_МС[0] + Math.random() * (ЖИЗНЬ_МС[1] - ЖИЗНЬ_МС[0]),
          });
        }
      }
      const конец = Math.max(...кусочки.map((к) => к.старт + к.жизнь));
      const t0 = performance.now();
      const шагК = шаг * dpr;
      const тик = (now: number) => {
        if (отменено) return;
        const t = now - t0;
        ctx.clearRect(0, 0, c.width, c.height);
        for (const к of кусочки) {
          const п = (t - к.старт) / к.жизнь;
          if (п >= 1) continue;
          let dx = к.x, dy = к.y, a = 1, s = 1;
          if (п > 0) {
            const сек = (t - к.старт) / 1000;
            dx += к.vx * сек;
            dy += к.vy * сек - 40 * сек * сек; // пыль чуть ускоряется вверх
            a = 1 - п * п;
            s = 1 - п * 0.6;
          }
          ctx.globalAlpha = a;
          const размер = шагК * s;
          ctx.drawImage(снимок, к.x * dpr, к.y * dpr, шагК, шагК,
            (dx + ЗАПАС) * dpr + (шагК - размер) / 2, (dy + ЗАПАС) * dpr + (шагК - размер) / 2, размер, размер);
        }
        ctx.globalAlpha = 1;
        if (t < конец) кадр = requestAnimationFrame(тик);
        else готово.current();
      };
      кадр = requestAnimationFrame(тик);
    };

    if (нарисовать) { нарисовать(sx, снимок.width, снимок.height).catch(() => {}).finally(пуск); return () => { отменено = true; cancelAnimationFrame(кадр); }; }
    const путь = путьАртаКарты(id as ИдБуста);
    if (путь) {
      const img = new Image();
      img.onload = () => { нарисоватьКарту(img); пуск(); };
      img.onerror = () => { нарисоватьКарту(null); пуск(); };
      img.src = "/" + путь;
    } else { нарисоватьКарту(null); пуск(); }

    return () => { отменено = true; cancelAnimationFrame(кадр); };
  }, [id, rect, боком]);

  return createPortal(
    <canvas
      ref={холст}
      className="pointer-events-none fixed z-[60]"
      style={{ left: rect.left - ЗАПАС, top: rect.top - ЗАПАС, width: rect.width + ЗАПАС * 2, height: rect.height + ЗАПАС * 2 }}
    />,
    document.body,
  );
}
