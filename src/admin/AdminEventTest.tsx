import { useState } from "react";
import { Link } from "react-router-dom";
import { РАСПИСАНИЕ, тестИвента, задатьТест, ВИДЫ_НАБЕГОВ, type IdИвента, type ВидНабега } from "../lib/events";
import { Т } from "../texts";
import { useUser } from "../store/UserContext";

const ТТ = Т.ивенты.тест;

// Админка, вкладка «Рассылка»: включить ивент только на этом устройстве, чтобы посмотреть оформление.
export default function ТестИвентов() {
  const { change } = useUser();
  // Залог хранится в профиле (artifacts): сбросить, чтобы снова увидеть печать и окно «Залог»
  const сброситьЗалог = () => change({}, (u: any) => ({ artifacts: (u.artifacts ?? []).filter((a: string) => !/^seal(-base|-free)?:angry-merchant:/.test(a)) })).catch(() => {});
  const [тест, setТест] = useState(тестИвента());
  const задать = (id: IdИвента | null, режим?: "анонс" | "идёт" | "итог", набег?: ВидНабега) => { задатьТест(id, режим, набег); setТест(тестИвента()); };
  const дата = (мс: number) => new Date(мс).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="card mt-4 p-3">
      <div className="mb-2 text-sm font-bold">{ТТ.заголовок}</div>
      <p className="mb-3 text-xs text-white/50">{ТТ.подсказка}</p>
      <div className="space-y-2">
        {РАСПИСАНИЕ.map((и) => (
          <div key={и.id} className="rounded-xl bg-white/5 p-2">
            <div className="text-sm font-semibold">{Т.ивенты.значки[и.id]} {Т.ивенты.названия[и.id]}</div>
            <div className="text-[11px] text-white/45">{дата(и.начало)} — {дата(и.конец)}</div>
            <div className="mt-2 flex gap-2">
              {(["анонс", "идёт", "итог"] as const).map((р) => (
                <button key={р} onClick={() => задать(и.id, р)}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${тест?.id === и.id && тест.режим === р ? "bg-brand-blue text-white" : "bg-white/10 text-white/70"}`}>
                  {ТТ[р]}
                </button>
              ))}
            </div>
            {и.набеги.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ВИДЫ_НАБЕГОВ.map((в) => (
                  <button key={в} onClick={() => задать(и.id, "идёт", в)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-bold ${тест?.id === и.id && тест.набег === в ? "bg-red-600 text-white" : "bg-white/10 text-white/70"}`}>
                    ⚔️ {Т.ивенты.набеги[в]}
                  </button>
                ))}
              </div>
            )}
            {и.id === "angry-merchant" && (
              <button onClick={() => { сброситьЗалог(); }} className="mt-2 w-full rounded-lg bg-white/10 py-1.5 text-[11px] font-bold text-white/70">{ТТ.сброситьЗалог}</button>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        {тест && <button onClick={() => задать(null)} className="flex-1 rounded-lg bg-red-500/80 py-2 text-xs font-bold">{ТТ.выкл}</button>}
        <Link to="/" className="flex-1 rounded-lg bg-white/10 py-2 text-center text-xs font-bold">{Т.ивенты.тест.вИгру}</Link>
      </div>
    </div>
  );
}
