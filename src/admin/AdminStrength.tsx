// Админка, вкладка «Рассылка»: сила игроков в экономике и их личные числа событий + тест «как будто моя сила такая».
import { useEffect, useState } from "react";
import { загрузитьЭкономику, рассчитатьСилу, поСиле, поСилеЯрмарки, тестСилы, задатьТестСилы, type ДанныеЭкономики } from "../lib/economy";
import { ИВЕНТЫ } from "../config";
import { дневнойДоход, красиво, играет } from "../game/strength";
import { коротко } from "../lib/format";
import { Т } from "../texts";

const ТС = Т.ивенты.сила;
const П = ИВЕНТЫ.торговец;

export default function СилаИгроков() {
  const [строки, setСтроки] = useState<{ д: ДанныеЭкономики; s: number; иг: boolean }[] | null>(null);
  const [ошибка, setОшибка] = useState("");
  const [тест, setТест] = useState(тестСилы());
  const [ползунок, setПолзунок] = useState(Math.round((тестСилы() ?? 0.5) * 100));

  useEffect(() => {
    загрузитьЭкономику()
      .then((список) => {
        const сила = рассчитатьСилу(список);
        // не играющие — внизу, серым: в разброс силы не входят
        setСтроки(список.map((д) => ({ д, s: сила.get(д.telegram_id) ?? 0, иг: играет(д) })).sort((a, b) => Number(b.иг) - Number(a.иг) || b.s - a.s));
      })
      .catch((e) => setОшибка(String(e?.message ?? e)));
  }, []);

  const включить = (п: number | null) => { задатьТестСилы(п === null ? null : п / 100); setТест(тестСилы()); };

  return (
    <div className="card mt-4 p-3">
      <div className="mb-1 text-sm font-bold">{ТС.заголовок}</div>
      <p className="mb-3 text-xs text-white/50">{ТС.подсказка}</p>

      <div className="mb-3 rounded-xl bg-white/5 p-2">
        <div className="text-xs font-semibold">{ТС.тест(ползунок)}</div>
        <input type="range" min={0} max={100} value={ползунок} onChange={(e) => setПолзунок(Number(e.target.value))} className="mt-2 w-full" />
        <div className="mt-2 flex gap-2">
          <button onClick={() => включить(ползунок)} className="flex-1 rounded-lg bg-brand-blue py-1.5 text-xs font-bold">{ТС.тест(ползунок)}</button>
          {тест !== null && <button onClick={() => включить(null)} className="flex-1 rounded-lg bg-red-500/80 py-1.5 text-xs font-bold">{ТС.тестВыкл}</button>}
        </div>
        {тест !== null && <div className="mt-1 text-[11px] text-white/50">{ТС.тестВкл(Math.round(тест * 100))}</div>}
      </div>

      {ошибка && <div className="text-xs text-red-300">{ТС.ошибка(ошибка)}</div>}
      {!строки && !ошибка && <div className="text-xs text-white/50">{ТС.загрузка}</div>}
      {строки && (
        <table className="w-full text-[11px] tabular-nums">
          <thead className="text-white/45">
            <tr>
              <th className="py-1 text-left font-semibold">{ТС.колонки.игрок}</th>
              <th className="text-right font-semibold">{ТС.колонки.сила}</th>
              <th className="text-right font-semibold">{ТС.колонки.ярмарка}</th>
              <th className="text-right font-semibold">{ТС.колонки.процент}</th>
              <th className="text-right font-semibold">{ТС.колонки.комиссия}</th>
              <th className="text-right font-semibold">{ТС.колонки.колесо}</th>
            </tr>
          </thead>
          <tbody>
            {строки.map(({ д, s, иг }) => (
              <tr key={д.telegram_id} className={`border-t border-white/5 ${иг ? "" : "opacity-40"}`}>
                <td className="max-w-[110px] truncate py-1">{д.nickname || `#${д.telegram_id}`}</td>
                <td className="text-right font-bold">{!иг ? <span title={ТС.неиграет}>💤 </span> : s * 100 < П.пощадаСлабееПроц && <span title={ТС.пощада}>🛡 </span>}{Math.round(s * 100)}%</td>
                <td className="text-right text-emerald-300">+{Math.round(поСилеЯрмарки(ИВЕНТЫ.ярмарка.бонусМиниИгр, s) * 100)}% / −{Math.round(поСилеЯрмарки(ИВЕНТЫ.ярмарка.скидкаПроц, s))}%</td>
                <td className="text-right text-red-300">{Math.round(поСиле(П.процентДолга, s))}%</td>
                <td className="text-right text-red-300">{Math.round(поСиле(П.комиссияНабега, s))}%</td>
                <td className="text-right text-red-300">{коротко(Math.max(П.задания.проигратьВКолесе.минимум, красиво(дневнойДоход(д) * поСиле(П.задания.проигратьВКолесе.днейДохода, s))))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
