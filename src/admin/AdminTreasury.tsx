// Админка, вкладка «События»: сводка «Рождественской казны» (сумма, участники, окна в базе) — внутри карточек налога и розыгрыша.
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { ставкаНалога } from "../lib/treasury";
import { useСила } from "../lib/economy";
import { Т } from "../texts";

const ТА = Т.ивенты.казна.админ;
const ч = (n: number) => Math.round(n).toLocaleString("ru-RU");
const дата = (s?: string) => (s ? new Date(s).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default function КазнаАдмина({ розыгрыш = false }: { розыгрыш?: boolean }) {
  useСила();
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

  // у налога — только моя ставка, сводка казны — у розыгрыша
  if (!розыгрыш) return <div className="mt-2 rounded-lg bg-black/20 p-2 text-[11px] text-white/65">{ТА.моя(ставкаНалога())}</div>;
  return (
    <div className="mt-2 rounded-lg bg-black/20 p-2 text-[11px] text-white/65">
      {д === "нет" ? <div className="text-red-300">{ТА.нетМиграции}</div>
        : д ? (
          <>
            <div className="text-sm font-black text-yellow-200">{ТА.казна}: {ч(д.банк)}</div>
            <div>{ТА.заплатили(д.платили)}</div>
            <div>{ТА.сыграли(д.играли, ч(д.забрали))}</div>
            {д.окна && <div className="mt-1 text-white/40">{ТА.окна(`${дата(д.окна.tax_from)}–${дата(д.окна.tax_to)}`, `${дата(д.окна.draw_from)}–${дата(д.окна.draw_to)}`)}</div>}
          </>
        ) : <div className="text-white/40">…</div>}
    </div>
  );
}
