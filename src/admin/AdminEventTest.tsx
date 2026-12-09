import { useState } from "react";
import { Link } from "react-router-dom";
import { РАСПИСАНИЕ, тестИвента, задатьТест, type IdИвента } from "../lib/events";
import { Т } from "../texts";

const ТТ = Т.ивенты.тест;

// Админка, вкладка «Рассылка»: включить ивент только на этом устройстве, чтобы посмотреть оформление.
export default function ТестИвентов() {
  const [тест, setТест] = useState(тестИвента());
  const задать = (id: IdИвента | null, режим?: "анонс" | "идёт" | "итог") => { задатьТест(id, режим); setТест(тестИвента()); };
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
