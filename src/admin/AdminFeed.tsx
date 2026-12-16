// Вкладка «Лента» в админке: все действия игроков в реальном времени.
// Живые события приходят из AdminPage (там одна подписка на всю страницу).
import { useEffect, useMemo, useState } from "react";
import { загрузитьПериод, МАКС_ЗА_ПЕРИОД, сТекущимиИменами, type ЗаписьЛенты } from "../lib/activity";
import type { User } from "../types";
import { Т } from "../texts";
import { СтрокаСобытия, ЗНАЧОК_ВИДА } from "./EventLine";

const ТЛ = Т.админка.лента;

type Период = "живая" | "час" | "шесть" | "сутки" | "день";
const ПЕРИОДЫ: Период[] = ["живая", "час", "шесть", "сутки", "день"];
const ЧАСОВ: Partial<Record<Период, number>> = { час: 1, шесть: 6, сутки: 24 };
const ПОРЦИЯ = 300; // сколько строк рисуем за раз — тысячи строк в DOM тормозят телефон
const сегодня = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };

const ВИДЫ = ["игра", "проклятая", "кости", "залог", "дуэль", "колесо", "слот", "рекорд", "блэкджек", "обмен", "прокачка"] as const;

export default function ЛентаАдмина({ лента, всего, игроки }: { лента: ЗаписьЛенты[]; всего: number; игроки: User[] }) {
  const [фильтр, setФильтр] = useState<string>("все");
  const [поиск, setПоиск] = useState("");
  // Пауза «замораживает» экран, чтобы можно было спокойно прочитать. Новые события при этом копятся.
  const [заморозка, setЗаморозка] = useState<ЗаписьЛенты[] | null>(null);

  // Период: «Сейчас» — живая лента (последние события + новые в реальном времени);
  // остальные — разовая выборка из базы за промежуток времени (вид события фильтрует база).
  const [период, setПериод] = useState<Период>("живая");
  const [день, setДень] = useState(сегодня);
  const [архив, setАрхив] = useState<{ записи: ЗаписьЛенты[]; обрезано: boolean } | null>(null);
  const [грузится, setГрузится] = useState<number | null>(null);
  const [ошибка, setОшибка] = useState("");
  const [сколькоПоказать, setСколькоПоказать] = useState(ПОРЦИЯ);
  const [обновить, setОбновить] = useState(0);

  useEffect(() => {
    setСколькоПоказать(ПОРЦИЯ);
    if (период === "живая") { setАрхив(null); return; }
    let отменено = false;
    const до = период === "день" ? new Date(`${день}T00:00:00`) : new Date();
    if (период === "день") до.setDate(до.getDate() + 1);
    const от = период === "день" ? new Date(`${день}T00:00:00`) : new Date(Date.now() - (ЧАСОВ[период] ?? 1) * 3600_000);
    setГрузится(0); setОшибка("");
    загрузитьПериод(от, до, фильтр === "все" ? undefined : фильтр, (n) => !отменено && setГрузится(n))
      .then((р) => { if (!отменено) setАрхив(р); })
      .catch((e) => { if (!отменено) setОшибка(e.message ?? String(e)); })
      .finally(() => { if (!отменено) setГрузится(null); });
    return () => { отменено = true; };
  }, [период, день, фильтр, обновить]);

  const живая = период === "живая";
  const исходные = живая ? заморозка ?? лента : архив?.записи ?? [];
  const показ = useMemo(() => сТекущимиИменами(исходные, игроки), [исходные, игроки]);

  const видимые = useMemo(() => {
    const q = поиск.trim().toLowerCase();
    return показ.filter((з) => (фильтр === "все" || з.kind === фильтр) && (!q || з.nickname.toLowerCase().includes(q)));
  }, [показ, фильтр, поиск]);

  const новых = живая && заморозка ? Math.max(0, лента.length - заморозка.length) : 0;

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
          <span className="text-xs text-white/40">
            {грузится !== null ? ТЛ.загружено(грузится) : живая ? ТЛ.всегоСобытий(всего) : ТЛ.заПериод(показ.length)}
          </span>
        </div>
        <p className="mb-3 text-xs text-white/45">{ТЛ.подпись} · {ТЛ.хранится}</p>

        {/* Период */}
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {ПЕРИОДЫ.map((п) => (
            <КнопкаФильтра key={п} активен={период === п} onClick={() => { setПериод(п); if (п === период) setОбновить((x) => x + 1); }} подпись={ТЛ.периоды[п]} />
          ))}
          {период === "день" && (
            <input type="date" value={день} max={сегодня()} onChange={(e) => e.target.value && setДень(e.target.value)}
              className="rounded-full bg-surface2 px-2.5 py-1 text-[11px] font-bold text-white outline-none [color-scheme:dark]" />
          )}
        </div>

        <div className="flex gap-2">
          <input
            value={поиск}
            onChange={(e) => setПоиск(e.target.value)}
            placeholder={ТЛ.поиск}
            className="min-w-0 flex-1 rounded-xl bg-surface2 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-blue"
          />
          {живая && <button
            onClick={() => setЗаморозка(заморозка ? null : лента)}
            className={`btn shrink-0 !px-3 !py-2 text-sm ${заморозка ? "btn-primary" : "btn-secondary"}`}
          >
            {заморозка ? ТЛ.продолжить : `⏸ ${ТЛ.пауза}`}
          </button>}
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
        {ошибка && <p className="py-2 text-center text-xs text-red-300">{ТЛ.ошибка(ошибка)}</p>}
        {!живая && архив?.обрезано && <p className="py-1 text-center text-xs text-amber-300">{ТЛ.обрезано(МАКС_ЗА_ПЕРИОД)}</p>}
        {видимые.slice(0, сколькоПоказать).map((з) => (
          <СтрокаСобытия key={з.id} запись={з} />
        ))}
        {видимые.length > сколькоПоказать && (
          <button onClick={() => setСколькоПоказать((n) => n + ПОРЦИЯ)} className="btn btn-secondary !py-2 text-sm">
            {ТЛ.показатьЕщё(Math.min(ПОРЦИЯ, видимые.length - сколькоПоказать))}
          </button>
        )}
        {видимые.length === 0 && грузится === null && <p className="py-6 text-center text-sm text-white/40">{ТЛ.пусто}</p>}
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
