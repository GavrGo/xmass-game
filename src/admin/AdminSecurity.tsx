// Вкладка «Защита» в админке: антифрод (migrations/026_anti_fraud.sql).
// 1) состояние: включена ли защита записи и у кого подтверждена сессия Telegram;
// 2) подозрения из базы (флажки) — по игрокам, со снятием;
// 3) подозрения по ленте и дуэлям за сутки (считаются здесь);
// 4) пороги флажков.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { загрузитьПериод, type ЗаписьЛенты } from "../lib/activity";
import type { СтрокаДуэли } from "../lib/stats";
import type { User } from "../types";
import { АНТИФРОД } from "../config";
import { Т } from "../texts";
import { НАЗВАНИЯ_ИГР, времяСобытия } from "./EventLine";

const ТЗ = Т.админка.защита;
const ДЕНЬ = 86_400_000;

interface Состояние {
  enforce: boolean;
  bot_token: boolean;
  me: number | null;
  admin: boolean;
  sessions: { telegram_id: number; last: string }[];
  fails_24h: number;
}
interface Флажок { id: number; telegram_id: number | null; kind: string; detail: Record<string, any>; created_at: string }

export default function ЗащитаАдмина({ игроки, дуэли }: { игроки: User[]; дуэли: СтрокаДуэли[] }) {
  const [сост, setСост] = useState<Состояние | null>(null);
  const [нетМиграции, setНетМиграции] = useState(false);
  const [флажки, setФлажки] = useState<Флажок[]>([]);
  const [пороги, setПороги] = useState<Record<string, string>>({});
  const [лента, setЛента] = useState<ЗаписьЛенты[] | null>(null);
  const [занято, setЗанято] = useState(false);
  const [сообщение, setСообщение] = useState("");
  const [раскрыт, setРаскрыт] = useState<number | null>(null);

  const имя = (id: number | null) => {
    const u = игроки.find((x) => x.telegram_id === id);
    return u ? `${u.emoji} ${u.nickname}` : `#${id ?? "?"}`;
  };

  const загрузить = async () => {
    const с = await supabase.rpc("anti_fraud_status");
    if (с.error) { setНетМиграции(true); return; }
    setНетМиграции(false);
    setСост(с.data as Состояние);
    const ф = await supabase
      .from("fraud_flags").select("*")
      .gte("created_at", new Date(Date.now() - 7 * ДЕНЬ).toISOString())
      .order("created_at", { ascending: false }).limit(1000);
    if (!ф.error) setФлажки((ф.data ?? []) as Флажок[]);
    const п = await supabase.from("fraud_limits").select("*");
    if (!п.error) setПороги(Object.fromEntries((п.data ?? []).map((x: any) => [x.field, String(x.flag_over)])));
  };

  useEffect(() => {
    загрузить();
    загрузитьПериод(new Date(Date.now() - ДЕНЬ), new Date())
      .then((р) => setЛента(р.записи))
      .catch(() => setЛента([]));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- готовность к включению ----------
  const готовность = useMemo(() => {
    const сСессией = new Set((сост?.sessions ?? []).map((s) => s.telegram_id));
    const активные = игроки.filter((u) => !u.banned && Date.now() - new Date(u.updated_at).getTime() < 3 * ДЕНЬ);
    const без = активные.filter((u) => !сСессией.has(u.telegram_id));
    return { всего: активные.length, есть: активные.length - без.length, без };
  }, [сост, игроки]);

  const мояСессия = !!сост?.admin;

  const переключить = async (вкл: boolean) => {
    if (!confirm(вкл ? ТЗ.подтвердитьВкл(готовность.без.length) : ТЗ.подтвердитьВыкл)) return;
    setЗанято(true); setСообщение("");
    const { error } = await supabase.rpc("anti_fraud_set", { p_enforce: вкл });
    if (error) setСообщение(ТЗ.ошибка(error.message));
    await загрузить();
    setЗанято(false);
  };

  // ---------- флажки по игрокам ----------
  const поИгрокам = useMemo(() => {
    const м = new Map<number | null, Флажок[]>();
    for (const ф of флажки) м.set(ф.telegram_id, [...(м.get(ф.telegram_id) ?? []), ф]);
    return [...м.entries()].sort((а, б) => б[1].length - а[1].length);
  }, [флажки]);

  const снять = async (id: number | null) => {
    if (!confirm(ТЗ.снятьПодтверждение(имя(id)))) return;
    const q = supabase.from("fraud_flags").delete();
    const { error } = await (id === null ? q.is("telegram_id", null) : q.eq("telegram_id", id));
    if (error) setСообщение(ТЗ.ошибка(error.message));
    await загрузить();
  };

  // ---------- по ленте: частые партии ----------
  const частые = useMemo(() => {
    if (!лента) return [];
    const м = new Map<string, number>();
    for (const з of лента) {
      if ((з.kind !== "игра" && з.kind !== "проклятая" && з.kind !== "блэкджек") || !з.telegram_id) continue;
      const час = Math.floor(new Date(з.created_at).getTime() / 3_600_000);
      const к = `${з.telegram_id}|${з.game}|${час}`;
      м.set(к, (м.get(к) ?? 0) + 1);
    }
    const лучшие = new Map<string, { id: number; игра: string; n: number }>();
    for (const [к, n] of м) {
      if (n <= АНТИФРОД.партийВЧасДоФлажка) continue;
      const [id, игра] = к.split("|");
      const ключ = `${id}|${игра}`;
      if ((лучшие.get(ключ)?.n ?? 0) < n) лучшие.set(ключ, { id: Number(id), игра, n });
    }
    return [...лучшие.values()].sort((а, б) => б.n - а.n);
  }, [лента]);

  // ---------- дуэли одной пары ----------
  const сговор = useMemo(() => {
    const м = new Map<string, { а: number; б: number; n: number; победА: number; банк: number }>();
    for (const д of дуэли) {
      if (д.status !== "finished" || Date.now() - new Date(д.created_at).getTime() > ДЕНЬ) continue;
      const [а, б] = [д.challenger_id, д.target_id].sort((x, y) => x - y);
      const к = `${а}|${б}`;
      const з = м.get(к) ?? { а, б, n: 0, победА: 0, банк: 0 };
      з.n += 1;
      if (д.winner_id === а) { з.победА += 1; з.банк -= д.bet; }
      if (д.winner_id === б) з.банк += д.bet;
      м.set(к, з);
    }
    return [...м.values()]
      .filter((з) => з.n >= АНТИФРОД.дуэлейПарыДоФлажка && Math.max(з.победА, з.n - з.победА) / з.n >= 0.8)
      .map((з) => (з.победА >= з.n - з.победА
        ? { кто: з.а, с: з.б, n: з.n, побед: з.победА, банк: Math.abs(з.банк) }
        : { кто: з.б, с: з.а, n: з.n, побед: з.n - з.победА, банк: Math.abs(з.банк) }))
      .sort((а, б) => б.n - а.n);
  }, [дуэли]);

  const сохранитьПороги = async () => {
    setЗанято(true); setСообщение("");
    for (const [field, v] of Object.entries(пороги)) {
      const n = Number(String(v).replace(",", "."));
      if (!Number.isFinite(n) || n <= 0) continue;
      const { error } = await supabase.from("fraud_limits").update({ flag_over: n }).eq("field", field);
      if (error) { setСообщение(ТЗ.ошибка(error.message)); setЗанято(false); return; }
    }
    setСообщение(ТЗ.сохранено);
    setЗанято(false);
  };

  if (нетМиграции) return <div className="card p-4 text-sm text-white/70">{ТЗ.нетМиграции}</div>;
  if (!сост) return <div className="card p-4 text-sm text-white/50">…</div>;

  return (
    <div className="flex flex-col gap-3">
      {/* ===== Состояние ===== */}
      <div className="card p-4">
        <div className="mb-1 flex items-center gap-2">
          <span className={`h-2.5 w-2.5 rounded-full ${сост.enforce ? "bg-emerald-400" : "bg-amber-400"}`} />
          <span className="font-bold">{сост.enforce ? ТЗ.защитаВкл : ТЗ.защитаВыкл}</span>
        </div>
        <p className="mb-3 text-xs text-white/50">{сост.enforce ? ТЗ.пояснениеВкл : ТЗ.пояснениеВыкл}</p>
        {!сост.bot_token && <p className="mb-2 rounded-xl bg-red-500/15 p-2 text-xs text-red-300">{ТЗ.нетТокена}</p>}
        <p className="text-xs text-white/70">{ТЗ.вашаСессия(мояСессия)}</p>
        <p className="mt-1 text-xs text-white/70">{ТЗ.готовность(готовность.есть, готовность.всего)}</p>
        {готовность.без.length > 0 && (
          <p className="mt-1 text-[11px] text-white/45">{ТЗ.безСессии} {готовность.без.map((u) => `${u.emoji} ${u.nickname}`).join(", ")}</p>
        )}
        {сост.fails_24h > 0 && <p className="mt-1 text-[11px] text-amber-300/80">{ТЗ.ошибокВхода(сост.fails_24h)}</p>}
        <button
          disabled={занято || (!сост.enforce && !мояСессия)}
          onClick={() => переключить(!сост.enforce)}
          className={`btn mt-3 w-full ${сост.enforce ? "btn-secondary" : "btn-primary"} disabled:opacity-40`}
        >
          {сост.enforce ? ТЗ.выключить : ТЗ.включить}
        </button>
        {сообщение && <p className="mt-2 text-center text-xs text-white/60">{сообщение}</p>}
      </div>

      {/* ===== Подозрения из базы ===== */}
      <div className="card p-4">
        <div className="mb-2 flex items-baseline gap-2">
          <span className="font-bold">🚩 {ТЗ.подозрения}</span>
          <span className="truncate text-[10px] text-white/35">{ТЗ.подозренияПодпись}</span>
        </div>
        {поИгрокам.length === 0 && <p className="text-xs text-white/40">{ТЗ.нетПодозрений}</p>}
        <div className="flex flex-col gap-1.5">
          {поИгрокам.map(([id, список]) => {
            const виды = [...new Set(список.map((ф) => ф.kind))];
            const открыт = раскрыт === id;
            return (
              <div key={String(id)} className="rounded-xl bg-black/25 p-2.5">
                <div className="flex items-center gap-2">
                  <button className="min-w-0 flex-1 text-left" onClick={() => setРаскрыт(открыт ? null : id)}>
                    <div className="truncate text-sm font-semibold text-sky-300">{имя(id)} <span className="text-white/40">· {список.length}</span></div>
                    <div className="truncate text-[11px] text-white/50">{виды.map((в) => ТЗ.виды[в] ?? в).join(" · ")}</div>
                  </button>
                  <button onClick={() => снять(id)} className="shrink-0 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-bold text-white/70">{ТЗ.снять}</button>
                </div>
                {открыт && (
                  <div className="mt-2 flex flex-col gap-1 border-t border-white/10 pt-2">
                    {список.slice(0, 50).map((ф) => (
                      <div key={ф.id} className="flex gap-2 text-[11px]">
                        <span className="shrink-0 tabular-nums text-white/35">{времяСобытия(ф.created_at)}</span>
                        <span className="text-white/75">{ТЗ.виды[ф.kind] ?? ф.kind}: {ТЗ.деталь(ф.kind, ф.detail ?? {})}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ===== По ленте и дуэлям ===== */}
      <div className="card p-4">
        <div className="mb-2 flex items-baseline gap-2">
          <span className="font-bold">🔎 {ТЗ.изЛенты}</span>
          <span className="text-[10px] text-white/35">{ТЗ.изЛентыПодпись}</span>
        </div>
        {лента === null ? (
          <p className="text-xs text-white/40">{ТЗ.загрузка}</p>
        ) : (
          <>
            <div className="mb-1 text-[11px] text-white/45">{ТЗ.частыеИгры(АНТИФРОД.партийВЧасДоФлажка)}</div>
            {частые.length === 0 ? <p className="mb-2 text-xs text-white/40">{ТЗ.нетПодозрений}</p> : (
              <div className="mb-2 flex flex-col gap-1">
                {частые.map((ч) => (
                  <div key={ч.id + ч.игра} className="text-xs"><span className="font-semibold text-sky-300">{имя(ч.id)}</span> — {ТЗ.партийВЧас(НАЗВАНИЯ_ИГР[ч.игра] ?? ч.игра, ч.n)}</div>
                ))}
              </div>
            )}
          </>
        )}
        <div className="mb-1 text-[11px] text-white/45">{ТЗ.сговор}</div>
        {сговор.length === 0 ? <p className="text-xs text-white/40">{ТЗ.нетПодозрений}</p> : (
          <div className="flex flex-col gap-1">
            {сговор.map((п) => (
              <div key={п.кто + "-" + п.с} className="text-xs text-white/80">{ТЗ.пара(имя(п.кто), имя(п.с), п.n, п.побед, п.банк)}</div>
            ))}
          </div>
        )}
      </div>

      {/* ===== Пороги ===== */}
      <div className="card p-4">
        <div className="mb-2 flex items-baseline gap-2">
          <span className="font-bold">⚙️ {ТЗ.пороги}</span>
          <span className="truncate text-[10px] text-white/35">{ТЗ.порогиПодпись}</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {Object.keys(ТЗ.порогиПоля).filter((к) => к in пороги).map((к) => (
            <label key={к} className="flex flex-col gap-1 text-[11px] text-white/55">
              {ТЗ.порогиПоля[к]}
              <input
                inputMode="decimal"
                value={пороги[к]}
                onChange={(e) => setПороги((п) => ({ ...п, [к]: e.target.value }))}
                onFocus={(e) => e.target.select()}
                className="h-10 rounded-xl bg-black/30 px-3 text-sm font-bold text-white ring-1 ring-white/10"
              />
            </label>
          ))}
        </div>
        <button disabled={занято} onClick={сохранитьПороги} className="btn btn-secondary mt-3 w-full disabled:opacity-40">{ТЗ.сохранить}</button>
      </div>
    </div>
  );
}
