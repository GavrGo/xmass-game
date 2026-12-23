// 3 в ряд: сгорание собранных фишек, искры и угольки к полосе очков — на одном canvas поверх экрана.
// Раньше каждая искра была отдельным элементом со своим слоем, а фишка — с анимацией filter и mask:
// большие взрывы съедали память телефона, анимация висла и Telegram закрывал Mini App (белый экран).
// Кадры рисуются, только пока что-то горит. Числа — ТРИ_В_РЯД.испепеление в src/config.ts.
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { ТРИ_В_РЯД as К } from "../config";

export interface Огонь {
  /** клетки: центр и размер фишки на экране (px); картинка — null, если рисуется эмодзи */
  фишки: { x: number; y: number; размер: number; картинка: HTMLImageElement | null }[];
  /** куда летят угольки (px) */
  цель: { x: number; y: number };
  /** долетело ещё n угольков (за один кадр — одним вызовом) */
  долетели: (n: number) => void;
}
export interface УправлениеОгнём { сжечь: (о: Огонь) => void }

interface Фишка { x: number; y: number; размер: number; спрайты: Спрайты | null; старт: number }
interface Искра { x: number; y: number; dx: number; dy: number; r: number; пепел: boolean; светлая: boolean; старт: number; мс: number }
interface Уголёк { x: number; y: number; dx: number; dy: number; подъём: number; r: number; старт: number; мс: number; долетели: (n: number) => void }
interface Спрайты { обычная: CanvasImageSource; жар: CanvasImageSource; уголь: CanvasImageSource }

const СТОРОНА = 100; // картинки фишек 100×100
const холст = (w: number, h = w) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

/** Фишка, перекрашенная в один тон (по её контуру). */
function тон(img: HTMLImageElement, цвет: string) {
  const c = холст(СТОРОНА), x = c.getContext("2d")!;
  x.drawImage(img, 0, 0, СТОРОНА, СТОРОНА);
  x.globalCompositeOperation = "source-atop";
  x.fillStyle = цвет;
  x.fillRect(0, 0, СТОРОНА, СТОРОНА);
  return c;
}
const кэш = new Map<string, Спрайты>();
function спрайты(img: HTMLImageElement): Спрайты {
  let с = кэш.get(img.src);
  if (!с) {
    с = { обычная: img, жар: тон(img, "rgba(255,150,40,.75)"), уголь: тон(img, "rgba(40,14,6,.82)") };
    кэш.set(img.src, с);
  }
  return с;
}

let блик: HTMLCanvasElement | null = null;
/** Мягкое оранжевое свечение — один готовый спрайт вместо теней. */
function свечение() {
  if (блик) return блик;
  блик = холст(64);
  const x = блик.getContext("2d")!;
  const г = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  г.addColorStop(0, "rgba(255,246,200,1)");
  г.addColorStop(0.3, "rgba(255,176,58,.85)");
  г.addColorStop(0.65, "rgba(255,90,20,.3)");
  г.addColorStop(1, "rgba(255,90,20,0)");
  x.fillStyle = г;
  x.fillRect(0, 0, 64, 64);
  return блик;
}

const отрезок = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));

const ОгоньCanvas = forwardRef<УправлениеОгнём>(function ОгоньCanvas(_, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const с = useRef({ фишки: [] as Фишка[], искры: [] as Искра[], угольки: [] as Уголёк[], raf: 0 });

  const нарисовать = () => {
    const с0 = с.current, canvas = canvasRef.current;
    с0.raf = 0;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const w = canvas.clientWidth, h = canvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, К.испепеление.плотность);
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    const сейчас = performance.now(), свет = свечение(), длится = К.испепеление.мс;

    // фишки: вспыхивают, чернеют и сгорают снизу вверх тлеющей кромкой
    с0.фишки = с0.фишки.filter((ф) => сейчас - ф.старт < длится);
    for (const ф of с0.фишки) {
      const t = Math.max(0, (сейчас - ф.старт) / длится);
      const масштаб = t < 0.25 ? 1 + 0.32 * t : 1.08 - 0.18 * отрезок(t, 0.25, 1);
      const р = ф.размер * масштаб, x = ф.x - р / 2, y = ф.y - р / 2 - ф.размер * 0.05 * t;
      const сгорело = Math.pow(отрезок(t, 0.2, 1), 1.3), видно = 1 - сгорело;
      if (ф.спрайты && видно > 0.01) {
        const часть = (к: CanvasImageSource, a: number) => {
          if (a <= 0.01) return;
          ctx.globalAlpha = a;
          ctx.drawImage(к, 0, 0, СТОРОНА, СТОРОНА * видно, x, y, р, р * видно);
        };
        часть(ф.спрайты.обычная, 1);
        часть(ф.спрайты.жар, отрезок(t, 0, 0.25));
        часть(ф.спрайты.уголь, отрезок(t, 0.25, 0.75));
      }
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.4 * Math.sin(Math.PI * t);
      ctx.drawImage(свет, ф.x - р * 0.8, ф.y - р * 0.8, р * 1.6, р * 1.6);
      ctx.globalAlpha = 0.9 * отрезок(t, 0.1, 0.3) * (1 - отрезок(t, 0.85, 1));
      ctx.drawImage(свет, x, y + р * видно - р * 0.11, р, р * 0.22);
      ctx.globalCompositeOperation = "source-over";
    }

    с0.искры = с0.искры.filter((и) => сейчас - и.старт < и.мс);
    for (const и of с0.искры) {
      const t = (сейчас - и.старт) / и.мс;
      if (t < 0) continue;
      const k = 1 - Math.pow(1 - t, 2.4), x = и.x + и.dx * k, y = и.y + и.dy * k;
      const r = и.r * (1 - t * (и.пепел ? 0.2 : 0.7));
      ctx.globalAlpha = 1 - t;
      if (!и.пепел) ctx.drawImage(свет, x - r * 2.6, y - r * 2.6, r * 5.2, r * 5.2);
      ctx.fillStyle = и.пепел ? "#3a2a26" : и.светлая ? "#ffd27a" : "#ff7a1a";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const долетели = new Map<(n: number) => void, number>();
    с0.угольки = с0.угольки.filter((у) => {
      if (сейчас - у.старт < у.мс) return true;
      долетели.set(у.долетели, (долетели.get(у.долетели) ?? 0) + 1);
      return false;
    });
    ctx.globalCompositeOperation = "lighter";
    for (const у of с0.угольки) {
      const t = (сейчас - у.старт) / у.мс;
      if (t < 0) continue;
      const k = t * t * (0.35 + 0.65 * t); // медленно взлетает и ускоряется к полосе
      const дуга = Math.sin(Math.PI * Math.min(1, t * 1.25)) * (1 - k);
      const r = у.r * (t < 0.3 ? 0.5 + 2.7 * t : 1.3 - 0.8 * отрезок(t, 0.3, 1));
      ctx.globalAlpha = отрезок(t, 0, 0.15);
      ctx.drawImage(свет, у.x + у.dx * k - r * 1.4, у.y + у.dy * k + у.подъём * дуга - r * 1.4, r * 2.8, r * 2.8);
    }
    долетели.forEach((n, ф) => ф(n));

    if (с0.фишки.length || с0.искры.length || с0.угольки.length) с0.raf = requestAnimationFrame(нарисовать);
    else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); }
  };

  useImperativeHandle(ref, () => ({
    сжечь: ({ фишки, цель, долетели }) => {
      const с0 = с.current, сейчас = performance.now(), и = К.испепеление;
      // большой взрыв: искр на фишку меньше, чтобы всего было не больше предела
      const искр = Math.max(1, Math.min(и.искр, Math.floor(и.искрМакс / фишки.length)));
      фишки.forEach((ф, n) => {
        с0.фишки.push({ x: ф.x, y: ф.y, размер: ф.размер, спрайты: ф.картинка ? спрайты(ф.картинка) : null, старт: сейчас });
        for (let k = 0; k < искр && с0.искры.length < и.искрМакс; k++) {
          const угол = Math.random() * Math.PI * 2, дист = ф.размер * (0.25 + Math.random() * 0.45);
          с0.искры.push({
            x: ф.x, y: ф.y, dx: Math.cos(угол) * дист, dy: Math.sin(угол) * дист * 0.6 - ф.размер * (0.35 + Math.random() * 0.6),
            r: 2 + Math.random() * 3, пепел: k % 3 === 2, светлая: Math.random() < 0.5,
            старт: сейчас + n * 20 + Math.random() * 120, мс: и.мс * (1.2 + Math.random()),
          });
        }
        с0.угольки.push({
          x: ф.x, y: ф.y, dx: цель.x - ф.x, dy: цель.y - ф.y, подъём: -(50 + Math.random() * 40), r: ф.размер * 0.22,
          старт: сейчас + n * 25, мс: и.мс + 420, долетели,
        });
      });
      if (!с0.raf) с0.raf = requestAnimationFrame(нарисовать);
    },
  }));

  useEffect(() => () => {
    cancelAnimationFrame(с.current.raf);
    с.current.raf = 0;
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-40 h-full w-full" aria-hidden />;
});

export default ОгоньCanvas;
