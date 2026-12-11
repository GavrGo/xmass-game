// Админка, вкладка «События»: «Налог на роскошь» и розыгрыш казны — сумма, участники, окна в базе и тест для себя.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { задатьТест, тестИвента } from "../lib/events";
import { ставкаНалога } from "../lib/treasury";
import { useСила } from "../lib/economy";
import { Т } from "../texts";

const ТА = Т.ивенты.казна.админ;
const ч = (n: number) => Math.round(n).toLocaleString("ru-RU");
const дата = (s?: string) => (s ? new Date(s).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default function КазнаАдмина() {
  useСила();
  const [тест, setТест] = useState(тестИвента());
  const [д, setД] = useState<{ банк: number; платили: number; играли: number; забрали: number; окна: any } | null | "нет">(null);

  useEffect(() => {
    (async () => {
      const [банк, налог, игры, окна] = await Promise.all([
        supabase.rpc("treasury_bank"),
        supabase.from("treasury_tax").select("telegram_id"),
        supabase.from("treasury_plays").select("telegram_id, chips"),
        supabase.from("treasury_settings").select("*").maybeSingle(),
      ]);
      if (банк.error) { setД("нет"); return; }
      const игроки = new Set((игры.data ?? []).map((и: any) => и.telegram_id));
      setД({
        банк: Number(банк.data) || 0,
        платили: (налог.data ?? []).length,
        играли: игроки.size,
        забрали: (игры.data ?? []).reduce((а: number, и: any) => а + (Number(и.chips) || 0), 0),
        окна: окна.data,
      });
    })().catch(() => setД("нет"));
  }, []);

  const включить = (id: "tax" | "treasury" | null) => { задатьТест(id, "идёт"); setТест(тестИвента()); };

  return (
    <div className="card mt-4 p-3">
      <div className="mb-1 text-sm font-bold">🏦 {ТА.заголовок}</div>
      <p className="mb-3 text-xs text-white/50">{ТА.подсказка}</p>

      {д === "нет" ? <div className="mb-3 text-xs text-red-300">{ТА.нетМиграции}</div>
        : д && (
          <div className="mb-3 rounded-xl bg-white/5 p-2 text-xs text-white/70">
            <div className="text-lg font-black text-yellow-200">{ТА.казна}: {ч(д.банк)} 🪙</div>
            <div>{ТА.заплатили(д.платили)}</div>
            <div>{ТА.сыграли(д.играли, ч(д.забрали))}</div>
            {д.окна && <div className="mt-1 text-white/45">{ТА.окна(`${дата(д.окна.tax_from)}–${дата(д.окна.tax_to)}`, `${дата(д.окна.draw_from)}–${дата(д.окна.draw_to)}`)}</div>}
          </div>
        )}
      <div className="mb-2 text-xs text-white/60">{ТА.моя(ставкаНалога())}</div>

      <div className="flex flex-wrap gap-2">
        <button onClick={() => включить("tax")} className={`flex-1 rounded-lg py-2 text-xs font-bold ${тест?.id === "tax" ? "bg-brand-blue text-white" : "bg-white/10 text-white/75"}`}>{ТА.тестНалог}</button>
        <button onClick={() => включить("treasury")} className={`flex-1 rounded-lg py-2 text-xs font-bold ${тест?.id === "treasury" ? "bg-brand-blue text-white" : "bg-white/10 text-white/75"}`}>{ТА.тестРозыгрыш}</button>
      </div>
      <div className="mt-2 flex gap-2">
        <Link to="/games/starfall" className="flex-1 rounded-lg bg-yellow-400 py-2 text-center text-xs font-black text-black">💰 {ТА.открыть}</Link>
        {(тест?.id === "tax" || тест?.id === "treasury") && <button onClick={() => включить(null)} className="flex-1 rounded-lg bg-red-500/80 py-2 text-xs font-bold">{ТА.выкл}</button>}
      </div>
    </div>
  );
}
