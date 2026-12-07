// Вкладка «Лента» в админке: все действия игроков в реальном времени.
// Живые события приходят из AdminPage (там одна подписка на всю страницу).
import { useMemo, useState } from "react";
import type { ЗаписьЛенты } from "../lib/activity";
import { Т } from "../texts";
import { СтрокаСобытия, ЗНАЧОК_ВИДА } from "./EventLine";

const ТЛ = Т.админка.лента;

const ВИДЫ = ["игра", "дуэль", "колесо", "слот", "рекорд", "блэкджек", "обмен", "прокачка"] as const;

export default function ЛентаАдмина({ лента, всего }: { лента: ЗаписьЛенты[]; всего: number }) {
  const [фильтр, setФильтр] = useState<string>("все");
  const [поиск, setПоиск] = useState("");
  // Пауза «замораживает» экран, чтобы можно было спокойно прочитать. Новые события при этом копятся.
  const [заморозка, setЗаморозка] = useState<ЗаписьЛенты[] | null>(null);

  const показ = заморозка ?? лента;

  const видимые = useMemo(() => {
    const q = поиск.trim().toLowerCase();
    return показ.filter((з) => (фильтр === "все" || з.kind === фильтр) && (!q || з.nickname.toLowerCase().includes(q)));
  }, [показ, фильтр, поиск]);

  const новых = заморозка ? Math.max(0, лента.length - заморозка.length) : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="card p-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className={`absolute inline-flex h-full w-full rounded-full ${заморозка ? "bg-white/30" : "animate-ping bg-emerald-400/70"}`} />
              <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${заморозка ? "bg-white/40" : "bg-emerald-400"}`} />
            </span>
            <span className="font-bold">{ТЛ.заголовок}</span>
          </div>
          <span className="text-xs text-white/40">{ТЛ.всегоСобытий(всего)}</span>
        </div>
        <p className="mb-3 text-xs text-white/45">{ТЛ.подпись}</p>

        <div className="flex gap-2">
          <input
            value={поиск}
            onChange={(e) => setПоиск(e.target.value)}
            placeholder={ТЛ.поиск}
            className="min-w-0 flex-1 rounded-xl bg-surface2 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-blue"
          />
          <button
            onClick={() => setЗаморозка(заморозка ? null : лента)}
            className={`btn shrink-0 !px-3 !py-2 text-sm ${заморозка ? "btn-primary" : "btn-secondary"}`}
          >
            {заморозка ? ТЛ.продолжить : `⏸ ${ТЛ.пауза}`}
          </button>
        </div>

        {!!новых && (
          <button
            onClick={() => setЗаморозка(null)}
            className="mt-2 w-full rounded-xl bg-brand-blue/20 py-1.5 text-xs font-bold text-brand-blue"
          >
            {ТЛ.новых(новых)} — показать
          </button>
        )}
      </div>

      {/* Фильтры по видам событий */}
      <div className="-mx-1 flex flex-wrap gap-1.5 px-1">
        <КнопкаФильтра активен={фильтр === "все"} onClick={() => setФильтр("все")} подпись={ТЛ.все} />
        {ВИДЫ.map((в) => (
          <КнопкаФильтра
            key={в}
            активен={фильтр === в}
            onClick={() => setФильтр(в)}
            подпись={`${ЗНАЧОК_ВИДА[в] ?? ""} ${ТЛ.фильтры[в] ?? в}`}
          />
        ))}
      </div>

      <div className="flex flex-col gap-1.5">
        {видимые.map((з) => (
          <СтрокаСобытия key={з.id} запись={з} />
        ))}
        {видимые.length === 0 && <p className="py-6 text-center text-sm text-white/40">{ТЛ.пусто}</p>}
      </div>
    </div>
  );
}

function КнопкаФильтра({ активен, onClick, подпись }: { активен: boolean; onClick: () => void; подпись: string }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
        активен ? "bg-brand-blue text-white" : "bg-surface2 text-white/60"
      }`}
    >
      {подпись}
    </button>
  );
}
