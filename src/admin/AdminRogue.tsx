// Карточка игрока в админке → раздел «Рогалик»: очки проклятий и состояние боя с торговцем.
// Очки — users.mastery `curse:rage|shadow|life`, остальное — users.artifacts `mfight:<json>` (src/lib/fight.ts).
// Правится черновик, «Сохранить» пишет всё разом (onСохранить в AdminPage читает свежие mastery/artifacts из базы).
import { useEffect, useState } from "react";
import type { User } from "../types";
import { Т } from "../texts";
import { ПРОКЛЯТЫЕ } from "../config";
import ПолеЧисла from "../components/NumberInput";
import { очкиПроклятий, КАТЕГОРИИ, type Категория } from "../lib/curses";
import { состояниеБоя, максHP, текущееHP, type СостояниеБоя } from "../lib/fight";
import { вЛавке, базовые } from "../game/merchantFight";

const ТР = Т.админка.рогалик;
const З = () => ПРОКЛЯТЫЕ.бой.зелья;
const стиль = "mt-1 h-9 w-full rounded-xl bg-black/30 px-2.5 text-base font-semibold text-white outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-brand-blue";
const имяКарты = (id: string) => Т.бой.карты[id] ?? id;

export type ПравкаРогалика = { очки: Record<Категория, number>; бой: СостояниеБоя | null };

export default function РогаликИгрока({ u, сохраняется, onСохранить }: { u: User; сохраняется: boolean; onСохранить: (п: ПравкаРогалика) => void }) {
  const [очки, setОчки] = useState(() => очкиПроклятий(u));
  const [с, setС] = useState<СостояниеБоя>(() => состояниеБоя(u));
  const [новая, setНовая] = useState(вЛавке()[0] ?? "");
  const [прокачка, setПрокачка] = useState(базовые()[0] ?? "");
  const [изменён, setИзменён] = useState(false);
  // рогалик игрока поменялся в базе (после сохранения) — черновик заново; правки других полей карточки его не трогают
  const изБазы = JSON.stringify([состояниеБоя(u), очкиПроклятий(u)]);
  useEffect(() => { setОчки(очкиПроклятий(u)); setС(состояниеБоя(u)); setИзменён(false); }, [изБазы]);

  const задать = (п: Partial<СостояниеБоя>) => { setС((x) => ({ ...x, ...п })); setИзменён(true); };
  const число = (подпись: string, значение: number, onChange: (n: number) => void, макс?: number) => (
    <label className="text-[11px] font-semibold text-white/50">
      {подпись}
      <ПолеЧисла значение={значение} мин={0} макс={макс} onChange={(n) => { onChange(Number(n)); setИзменён(true); }} className={стиль} />
    </label>
  );
  const изгнано = Object.entries(с.rb ?? {}).filter(([, n]) => n > 0);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{ТР.очки}</div>
        <div className="grid grid-cols-3 gap-2">
          {КАТЕГОРИИ.map((к) => число(`${Т.проклятые.категории[к].значок} ${Т.проклятые.категории[к].название}`, очки[к], (n) => setОчки((о) => ({ ...о, [к]: n }))))}
        </div>
      </div>

      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{ТР.путь}</div>
        <div className="grid grid-cols-3 gap-2">
          {число(ТР.стадия, с.s, (n) => задать({ s: Math.max(1, n) }))}
          {число(ТР.лучшая, с.best, (n) => задать({ best: n }))}
          {число(ТР.hp(максHP(с)), текущееHP(с), (n) => задать({ hp: Math.min(максHP(с), Math.max(1, n)) }), максHP(с))}
        </div>
      </div>

      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{ТР.прокачка}</div>
        <div className="grid grid-cols-3 gap-2">
          {число(ТР.здоровье, с.mh ?? 0, (n) => задать({ mh: n || undefined, hp: undefined }), З().здоровье.макс)}
          {число(ТР.энергия, с.en ?? 0, (n) => задать({ en: n || undefined }), З().ход.макс)}
          {число(ТР.крит, с.кр ?? 0, (n) => задать({ кр: n || undefined }), З().глаз.макс)}
        </div>
      </div>

      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{ТР.предметы}</div>
        <div className="grid grid-cols-2 gap-2">
          {число(ТР.свитки, с.sv ?? 0, (n) => задать({ sv: n || undefined }))}
          {число(ТР.обереги, с.ob ?? 0, (n) => задать({ ob: n || undefined }))}
        </div>
        <div className="mt-2 flex gap-2">
          {([["ba", ТР.ярость], ["bd", ТР.закалка]] as const).map(([к, подпись]) => (
            <label key={к} className="flex flex-1 items-center gap-2 rounded-xl bg-black/20 px-2.5 py-2 text-xs font-bold">
              <input type="checkbox" checked={!!с[к]} onChange={(e) => задать({ [к]: e.target.checked ? 1 : undefined })} className="h-4 w-4 accent-red-500" />
              {подпись}
            </label>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{ТР.колода(базовые().length - изгнано.reduce((а, [, n]) => а + n, 0), с.k.length)}</div>
        {с.k.length === 0 && <div className="text-xs text-white/40">{ТР.нетКарт}</div>}
        <div className="flex flex-wrap gap-1.5">
          {с.k.map((id, i) => (
            <button key={i} onClick={() => задать({ k: с.k.filter((_, j) => j !== i) })}
              className="rounded-lg bg-white/[.07] px-2 py-1 text-xs font-semibold active:bg-red-500/20" title={ТР.убрать}>
              {имяКарты(id)} <span className="text-red-300">×</span>
            </button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <select value={новая} onChange={(e) => setНовая(e.target.value)} className="h-9 min-w-0 flex-1 rounded-xl bg-black/30 px-2 text-sm text-white ring-1 ring-white/10">
            {вЛавке().map((id) => <option key={id} value={id}>{имяКарты(id)}</option>)}
          </select>
          <button onClick={() => новая && задать({ k: [...с.k, новая] })} className="rounded-xl bg-emerald-500/15 px-3 text-sm font-bold text-emerald-300">{ТР.добавить}</button>
        </div>
        {изгнано.length > 0 && (
          <button onClick={() => задать({ rb: undefined })} className="mt-2 w-full rounded-xl bg-white/[.06] px-3 py-2 text-xs font-bold text-white/70">
            {ТР.вернутьИзгнанные(изгнано.map(([id, n]) => `${имяКарты(id)}${n > 1 ? ` ×${n}` : ""}`).join(", "))}
          </button>
        )}
        {с.b && <div className="mt-2 text-[11px] text-amber-300">{ТР.идётБой}</div>}
      </div>

      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-white/40">{ТР.прокачкаКарт}</div>
        {!Object.keys(с.up ?? {}).length && <div className="text-xs text-white/40">{ТР.нетПрокачки}</div>}
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(с.up ?? {}).map(([id, n]) => (
            <button key={id} onClick={() => { const up = { ...(с.up ?? {}) }; if (n > 1) up[id] = n - 1; else delete up[id]; задать({ up: Object.keys(up).length ? up : undefined }); }}
              className="rounded-lg bg-white/[.07] px-2 py-1 text-xs font-semibold active:bg-red-500/20" title={ТР.минусУровень}>
              {имяКарты(id)} <span className="text-amber-300">+{n}</span> <span className="text-red-300">−</span>
            </button>
          ))}
        </div>
        <div className="mt-2 flex gap-2">
          <select value={прокачка} onChange={(e) => setПрокачка(e.target.value)} className="h-9 min-w-0 flex-1 rounded-xl bg-black/30 px-2 text-sm text-white ring-1 ring-white/10">
            {[...new Set(базовые()), ...вЛавке()].map((id) => <option key={id} value={id}>{имяКарты(id)}</option>)}
          </select>
          <button onClick={() => прокачка && задать({ up: { ...(с.up ?? {}), [прокачка]: Math.min(ПРОКЛЯТЫЕ.бой.улучшение.макс, (с.up?.[прокачка] ?? 0) + 1) } })}
            className="rounded-xl bg-emerald-500/15 px-3 text-sm font-bold text-emerald-300">{ТР.плюсУровень}</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => { setС({ s: 1, k: [], best: 0 }); setИзменён(true); }} className="rounded-xl bg-red-500/15 px-3 py-2.5 text-xs font-bold text-red-300">{ТР.сброс}</button>
        <button disabled={сохраняется || !изменён} onClick={() => onСохранить({ очки, бой: с })}
          className="rounded-xl bg-brand-blue px-3 py-2.5 text-xs font-bold text-white disabled:bg-white/10 disabled:text-white/40">{сохраняется ? Т.админка.сохраняем : изменён ? ТР.сохранить : Т.админка.нетИзменений}</button>
      </div>
      <p className="text-[11px] leading-snug text-white/40">{ТР.подсказка}</p>
    </div>
  );
}
