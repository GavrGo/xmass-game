// Графики вкладки «Статистика» админки (миграция 031):
//   • РостФишек — заработок фишек топ-10 игроков нарастающим итогом по часам, с 9 декабря.
//     10 серий цветом не различить, поэтому — 10 маленьких графиков с общей шкалой (сравнение по высоте);
//   • АктивностьПоЧасам — события по часам суток (МСК), сумма за все дни: когда чаще играют.
// Оба графика сами обновляются раз в ОБНОВЛЯТЬ_МС, пока вкладка открыта.
import { useEffect, useMemo, useState } from "react";
import type { User } from "../types";
import { supabase } from "../lib/supabase";
import { коротко } from "../lib/format";
import { Т } from "../texts";

const ТГ = Т.админка.статистика.графики;
const СТАРТ = new Date("2026-12-09T00:00:00+03:00");
const ОБНОВЛЯТЬ_МС = 5 * 60_000;
const ТОП = 10;
const ЛИНИЯ = "#338ced"; // одна серия на график — один цвет
const ч = (n: number) => Math.round(n || 0).toLocaleString("ru-RU");
const часМск = (t: number) => {
  const d = new Date(t);
  return d.toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
};

/** Перезапуск загрузки раз в ОБНОВЛЯТЬ_МС. */
function useТик() {
  const [тик, setТик] = useState(0);
  useEffect(() => {
    const т = setInterval(() => setТик((x) => x + 1), ОБНОВЛЯТЬ_МС);
    return () => clearInterval(т);
  }, []);
  return тик;
}

// =====================================================================
//  Рост фишек топ-10
// =====================================================================
type Ряд = { u: User; точки: number[] }; // нарастающий итог по часам от СТАРТ

export function РостФишек({ игроки }: { игроки: User[] }) {
  const тик = useТик();
  const топ = useMemo(
    () => игроки.filter((u) => !u.is_bot).sort((а, б) => (б.chips ?? 0) - (а.chips ?? 0)).slice(0, ТОП),
    [игроки],
  );
  const ключТопа = топ.map((u) => u.telegram_id).join(",");
  const [данные, setДанные] = useState<{ ряды: Ряд[]; часов: number } | null>(null);
  const [ошибка, setОшибка] = useState(false);

  useEffect(() => {
    if (!топ.length) return;
    let жив = true;
    supabase.rpc("admin_chips_hourly", { p_ids: топ.map((u) => u.telegram_id), p_from: СТАРТ.toISOString() }).then(({ data, error }) => {
      if (!жив) return;
      if (error) { setОшибка(true); return; }
      setОшибка(false);
      const часов = Math.max(1, Math.ceil((Date.now() - СТАРТ.getTime()) / 3600_000));
      const поИгроку = new Map<number, number[]>(топ.map((u) => [u.telegram_id, new Array(часов).fill(0)]));
      for (const r of (data ?? []) as { telegram_id: number; hour: string; chips: number }[]) {
        const i = Math.floor((new Date(r.hour).getTime() - СТАРТ.getTime()) / 3600_000);
        const м = поИгроку.get(Number(r.telegram_id));
        if (м && i >= 0 && i < часов) м[i] += Number(r.chips);
      }
      const ряды = топ.map((u) => {
        const м = поИгроку.get(u.telegram_id)!;
        let с = 0;
        return { u, точки: м.map((v) => (с += v)) };
      });
      setДанные({ ряды, часов });
    });
    return () => { жив = false; };
  }, [ключТопа, тик]);

  if (ошибка) return <div className="text-xs text-white/35">{ТГ.нужнаМиграция}</div>;
  if (!данные) return <div className="text-xs text-white/35">{ТГ.загрузка}</div>;
  const макс = Math.max(1, ...данные.ряды.map((р) => р.точки[р.точки.length - 1] ?? 0));
  return (
    <div className="grid grid-cols-2 gap-2">
      {данные.ряды.map((р, i) => (
        <МиниГрафик key={р.u.telegram_id} место={i + 1} ряд={р} макс={макс} />
      ))}
    </div>
  );
}

function МиниГрафик({ место, ряд, макс }: { место: number; ряд: Ряд; макс: number }) {
  const [наведён, setНаведён] = useState<number | null>(null);
  const W = 160, H = 56, n = ряд.точки.length;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (v: number) => H - 2 - (v / макс) * (H - 6);
  const путь = ряд.точки.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const итог = ряд.точки[n - 1] ?? 0;
  const i = наведён ?? n - 1;
  const v = ряд.точки[i] ?? 0;
  return (
    <div className="rounded-xl bg-black/30 p-2">
      <div className="flex items-baseline gap-1 text-[11px]">
        <span className="text-white/40">{место}</span>
        <span className="truncate font-bold">{ряд.u.emoji} {ряд.u.nickname}</span>
      </div>
      <div className="flex items-baseline justify-between text-[10px] text-white/45">
        <span className="tabular-nums">{наведён === null ? ТГ.всего : часМск(+СТАРТ + i * 3600_000)}</span>
        <span className="font-bold tabular-nums text-white/85">+{наведён === null ? коротко(итог) : ч(v)}</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 block h-14 w-full touch-none"
        preserveAspectRatio="none"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setНаведён(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))));
        }}
        onPointerLeave={() => setНаведён(null)}
      >
        <line x1="0" x2={W} y1={H - 2} y2={H - 2} stroke="rgba(255,255,255,0.12)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <path d={`${путь}L${W},${H - 2}L0,${H - 2}Z`} fill={ЛИНИЯ} opacity="0.15" />
        <path d={путь} fill="none" stroke={ЛИНИЯ} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {наведён !== null && (
          <line x1={x(i)} x2={x(i)} y1="0" y2={H} stroke="rgba(255,255,255,0.45)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
    </div>
  );
}

// =====================================================================
//  Активность по часам суток
// =====================================================================
type Час = { h: number; events: number; players: number; days: number };

export function АктивностьПоЧасам() {
  const тик = useТик();
  const [часы, setЧасы] = useState<Час[] | null>(null);
  const [ошибка, setОшибка] = useState(false);
  const [наведён, setНаведён] = useState<number | null>(null);

  useEffect(() => {
    let жив = true;
    supabase.rpc("admin_activity_by_hour", { p_from: СТАРТ.toISOString() }).then(({ data, error }) => {
      if (!жив) return;
      if (error) { setОшибка(true); return; }
      setОшибка(false);
      const все: Час[] = Array.from({ length: 24 }, (_, h) => ({ h, events: 0, players: 0, days: 0 }));
      for (const r of (data ?? []) as Час[]) все[Number(r.h)] = { h: Number(r.h), events: Number(r.events), players: Number(r.players), days: Number(r.days) };
      setЧасы(все);
    });
    return () => { жив = false; };
  }, [тик]);

  if (ошибка) return <div className="text-xs text-white/35">{ТГ.нужнаМиграция}</div>;
  if (!часы) return <div className="text-xs text-white/35">{ТГ.загрузка}</div>;
  const макс = Math.max(1, ...часы.map((ч) => ч.events));
  const пик = часы.reduce((а, б) => (б.events > а.events ? б : а), часы[0]);
  const выбран = наведён !== null ? часы[наведён] : пик;
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-[11px]">
        <span className="text-white/45">{наведён !== null ? ТГ.час(выбран.h) : ТГ.пик(выбран.h)}</span>
        <span className="tabular-nums text-white/85">
          <b>{ч(выбран.events)}</b> {ТГ.событий} · {ТГ.вСреднем(ч(выбран.days ? выбран.events / выбран.days : 0))} · {ТГ.игроков(выбран.players)}
        </span>
      </div>
      <div className="flex h-24 items-end gap-[2px]" onPointerLeave={() => setНаведён(null)}>
        {часы.map((ч_) => (
          <div
            key={ч_.h}
            className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
            onPointerEnter={() => setНаведён(ч_.h)}
            onPointerDown={() => setНаведён(ч_.h)}
          >
            <div
              className="w-full rounded-t-[4px]"
              style={{
                height: `${Math.max(2, (ч_.events / макс) * 76)}px`,
                background: ЛИНИЯ,
                opacity: наведён === null || наведён === ч_.h ? 1 : 0.45,
              }}
            />
            <span className="text-[8px] tabular-nums text-white/35">{ч_.h % 3 === 0 ? ч_.h : " "}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
