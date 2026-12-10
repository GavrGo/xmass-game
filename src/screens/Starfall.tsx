// «Звездопад» — розыгрыш «Рождественской казны» (событие treasury). Логика — game/starfall.ts,
// казна и попытки — lib/treasury.ts (сервер списывает попытку на старте и сам начисляет фишки).
// Числа — ЗВЕЗДОПАД в config.ts, тексты — Т.ивенты.казна.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Т } from "../texts";
import { АССЕТЫ, ЗВЕЗДОПАД } from "../config";
import { useNoSwipes } from "../lib/useNoSwipes";
import { useИвенты } from "../lib/events";
import { сила } from "../lib/economy";
import { useКазна, начатьПопытку, закончитьПопытку, type ОтветКазны } from "../lib/treasury";
import { новаяИгра, шаг, параметры, ЛИНИЯ_ЛОВЦА, РАДИУС, type Состояние } from "../game/starfall";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { журнал } from "../lib/activity";
import { трясти } from "../lib/juice";
import { getSafeTop } from "../lib/telegram";
import ExitButton from "../components/ExitButton";
import { Иконка } from "../components/Icon";

const ТК = Т.ивенты.казна;
const ТЗ = ТК.звездопад;
const ч = (n: number) => Math.round(n).toLocaleString("ru-RU");
const проц = (n: number) => (Math.round(n * 100) / 100).toLocaleString("ru-RU");

type Фаза = "старт" | "игра" | "итог";
type Всплеск = { x: number; y: number; текст: string; цвет: string; t: number };

export default function Starfall() {
  useNoSwipes();
  const navigate = useNavigate();
  const { текущий } = useИвенты();
  const казна = useКазна();
  const [фаза, setФаза] = useState<Фаза>("старт");
  const [ошибка, setОшибка] = useState("");
  const [занят, setЗанят] = useState(false);
  const [итог, setИтог] = useState<ОтветКазны | null>(null);
  const [hud, setHud] = useState({ процент: 0, жизни: ЗВЕЗДОПАД.жизней });

  const холст = useRef<HTMLCanvasElement>(null);
  const поле = useRef<HTMLDivElement>(null);
  const игра = useRef<Состояние | null>(null);
  const попытка = useRef(0);
  const ловец = useRef(0.5);
  const всплески = useRef<Всплеск[]>([]);
  const закрыта = useRef(false);

  const идёт = текущий?.id === "treasury";
  const банк = казна.банк ?? 0;
  const использовано = казна.попытки.length;
  const осталось = Math.max(0, ЗВЕЗДОПАД.попыток - использовано);
  const забрано = казна.попытки.reduce((а, п) => а + п.chips, 0);

  // ---------- Старт и конец попытки ----------
  const начать = async () => {
    setОшибка("");
    setЗанят(true);
    const о = await начатьПопытку();
    setЗанят(false);
    if (!о.ok) {
      setОшибка(о.reason === "no_attempts" ? ТЗ.нетПопыток : о.reason === "draw_closed" ? ТЗ.закрыто : ТЗ.ошибка(о.reason ?? ""));
      return;
    }
    попытка.current = о.attempt ?? 0;
    игра.current = новаяИгра();
    закрыта.current = false;
    всплески.current = [];
    ловец.current = 0.5;
    setHud({ процент: 0, жизни: ЗВЕЗДОПАД.жизней });
    setИтог(null);
    setФаза("игра");
    хаптик("medium");
  };

  const закончить = async () => {
    const с = игра.current;
    if (!с || закрыта.current) return;
    закрыта.current = true;
    с.конец = true;
    setФаза("итог");
    хаптикУведомление("success");
    const о = await закончитьПопытку(попытка.current, с.процент);
    setИтог(о);
    if (о.ok && !о.test) журнал({ вид: "игра", игра: "starfall", очки: Math.round((о.percent ?? 0) * 100), фишки: о.chips ?? 0 });
    казна.обновить();
  };
  // Ушёл со страницы посреди попытки — засчитать то, что успел поймать
  useEffect(() => () => { if (игра.current && !закрыта.current && фазаRef.current === "игра") закончить(); }, []);
  const фазаRef = useRef(фаза);
  фазаRef.current = фаза;

  // ---------- Игровой цикл ----------
  useEffect(() => {
    if (фаза !== "игра") return;
    const к = холст.current!;
    const ctx = к.getContext("2d")!;
    const п = параметры(сила());
    const фишка = new Image();
    фишка.src = "/" + АССЕТЫ.папки.иконки + АССЕТЫ.иконки.фишки;
    let кадр = 0, прошлое = performance.now(), hudМетка = 0;

    const размер = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      к.width = к.clientWidth * dpr; к.height = к.clientHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    размер();
    window.addEventListener("resize", размер);

    const рисовать = () => {
      const W = к.clientWidth, H = к.clientHeight, с = игра.current!;
      ctx.clearRect(0, 0, W, H);
      const р = Math.max(14, РАДИУС * W);
      for (const пр of с.предметы) {
        const x = пр.x * W, y = пр.y * H;
        if (пр.вид === "chip") {
          if (фишка.complete && фишка.naturalWidth) ctx.drawImage(фишка, x - р, y - р, р * 2, р * 2);
          else { ctx.fillStyle = "#FFD000"; ctx.beginPath(); ctx.arc(x, y, р, 0, 7); ctx.fill(); }
        } else if (пр.вид === "bag") {
          ctx.font = `${р * 2.3}px system-ui`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText("💰", x, y);
        } else {
          const г = ctx.createRadialGradient(x - р * 0.3, y - р * 0.3, 1, x, y, р);
          г.addColorStop(0, "#5a5a5a"); г.addColorStop(1, "#111");
          ctx.fillStyle = г; ctx.beginPath(); ctx.arc(x, y, р * 0.95, 0, 7); ctx.fill();
          ctx.strokeStyle = "rgba(255,80,40,.55)"; ctx.lineWidth = 2; ctx.stroke();
        }
      }
      // мешок-ловец
      const шир = ЗВЕЗДОПАД.ширинаЛовца * W, cx = ловец.current * W, верх = ЛИНИЯ_ЛОВЦА * H;
      ctx.fillStyle = "#8a5a2b";
      ctx.beginPath();
      ctx.moveTo(cx - шир / 2, верх); ctx.lineTo(cx + шир / 2, верх);
      ctx.lineTo(cx + шир * 0.4, верх + H * 0.08); ctx.lineTo(cx - шир * 0.4, верх + H * 0.08); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#FFD54A"; ctx.fillRect(cx - шир / 2, верх - 4, шир, 6);
      // всплески «+0,18%»
      ctx.textAlign = "center"; ctx.font = "bold 15px system-ui";
      всплески.current = всплески.current.filter((в) => с.t - в.t < 0.8);
      for (const в of всплески.current) {
        const k = (с.t - в.t) / 0.8;
        ctx.globalAlpha = 1 - k; ctx.fillStyle = в.цвет;
        ctx.fillText(в.текст, в.x * W, в.y * H - k * 40);
      }
      ctx.globalAlpha = 1;
    };

    const цикл = (сейчас: number) => {
      const dt = Math.min(0.05, (сейчас - прошлое) / 1000);
      прошлое = сейчас;
      const с = игра.current!;
      const события = шаг(с, dt, ловец.current, п);
      for (const е of события) {
        if (е.тип === "поймал" && е.вид !== "coal") {
          всплески.current.push({ x: е.x, y: ЛИНИЯ_ЛОВЦА - 0.03, текст: `+${проц(е.процент)}%`, цвет: е.вид === "bag" ? "#FFD54A" : "#fff", t: с.t });
          хаптик(е.вид === "bag" ? "medium" : "light");
        } else {
          всплески.current.push({ x: е.x, y: ЛИНИЯ_ЛОВЦА - 0.03, текст: "−1", цвет: "#ff5a4a", t: с.t });
          хаптикУведомление("error");
          трясти(поле.current, 8, 260);
        }
      }
      рисовать();
      if (сейчас - hudМетка > 120 || события.length) { hudМетка = сейчас; setHud({ процент: с.процент, жизни: с.жизни }); }
      if (с.конец) { закончить(); return; }
      кадр = requestAnimationFrame(цикл);
    };
    кадр = requestAnimationFrame(цикл);
    return () => { cancelAnimationFrame(кадр); window.removeEventListener("resize", размер); };
  }, [фаза]);

  // Мешок едет за пальцем (касание в любом месте поля)
  const вести = (e: React.PointerEvent) => {
    const r = поле.current!.getBoundingClientRect();
    ловец.current = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };

  const top = getSafeTop();

  // ---------- Экран ----------
  if (фаза === "игра") {
    return (
      <div ref={поле} className="fixed inset-0 z-50 select-none overflow-hidden bg-gradient-to-b from-[#0b1030] via-[#141a44] to-[#2a1c10]"
        style={{ touchAction: "none" }} onPointerDown={вести} onPointerMove={вести}>
        <canvas ref={холст} className="absolute inset-0 h-full w-full" />
        <ExitButton onClick={закончить} safeTop={top} />
        <div className="pointer-events-none absolute right-3 z-40 text-right" style={{ top: top + 10 }}>
          <div className="text-[22px] font-black text-yellow-300 tabular-nums">{проц(hud.процент)}%</div>
          <div className="flex items-center justify-end gap-1 text-xs font-bold text-white/80 tabular-nums">
            {ч((банк * hud.процент) / 100)} <Иконка имя="фишки" размер={14} />
          </div>
          <div className="mt-1 text-xs text-white/60">{ТЗ.жизни}: {"●".repeat(hud.жизни)}<span className="text-white/20">{"●".repeat(ЗВЕЗДОПАД.жизней - hud.жизни)}</span></div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-gradient-to-b from-[#0b1030] via-[#141a44] to-[#2a1c10] p-5">
      <div className="w-full max-w-sm rounded-3xl bg-black/40 p-5 text-center ring-1 ring-yellow-300/20">
        <div className="text-4xl">🌠</div>
        <h1 className="mt-1 text-2xl font-black text-yellow-200">{фаза === "итог" ? ТЗ.итог : ТЗ.название}</h1>

        {фаза === "итог" ? (
          итог === null ? <p className="mt-3 text-sm text-white/60">…</p>
          : итог.ok ? (
            <>
              <p className="mt-3 text-sm text-white/80">{ТЗ.забрали(проц(итог.percent ?? 0))}</p>
              <div className="mt-1 flex items-center justify-center gap-1 text-3xl font-black text-yellow-300">+{ч(итог.chips ?? 0)} <Иконка имя="фишки" размер={28} /></div>
              {итог.test && <p className="mt-1 text-xs text-white/50">{ТЗ.тест}</p>}
            </>
          ) : <p className="mt-3 text-sm text-red-300">{ТЗ.ошибка(итог.reason ?? "")}</p>
        ) : (
          <ul className="mt-3 space-y-1 text-left text-sm text-white/85">
            {ТЗ.правила.map((с, i) => <li key={i}>• {с}</li>)}
          </ul>
        )}

        <div className="mt-4 rounded-2xl bg-white/5 p-3">
          <div className="text-xs text-white/55">{ТК.наКону}</div>
          <div className="flex items-center justify-center gap-1 text-2xl font-black text-yellow-200">
            {казна.банк === null ? (казна.загружено ? "—" : "…") : ч(банк)} <Иконка имя="фишки" размер={22} />
          </div>
          <div className="mt-1 text-xs text-white/55">{ТК.попыток(осталось, ЗВЕЗДОПАД.попыток)}</div>
          {забрано > 0 && <div className="mt-1 text-xs text-white/55">{ТК.выЗабрали} {ч(забрано)}</div>}
        </div>
        {фаза === "старт" && <p className="mt-2 text-[11px] text-white/45">{ТЗ.подсказка}</p>}
        {казна.загружено && казна.банк === null && <p className="mt-2 text-xs text-red-300">{ТЗ.нетМиграции}</p>}
        {!идёт && <p className="mt-2 text-xs text-white/50">{ТЗ.закрыто}</p>}
        {ошибка && <p className="mt-2 text-xs text-red-300">{ошибка}</p>}

        <div className="mt-4 flex gap-2">
          <button onClick={() => navigate(-1)} className="flex-1 rounded-2xl bg-white/10 py-3 text-sm font-bold">{ТЗ.выйти}</button>
          <button disabled={занят || (фаза === "итог" && итог === null) || (казна.загружено && осталось === 0)} onClick={начать}
            className="flex-[2] rounded-2xl bg-yellow-400 py-3 text-sm font-black text-black disabled:opacity-40">
            {фаза === "итог" ? ТК.ещёПопытка : ТК.играть}
          </button>
        </div>
      </div>
    </div>
  );
}
