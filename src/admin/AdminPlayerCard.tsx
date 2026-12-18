// Карточка игрока в админке. Свёрнута — одна строка (эмодзи, ник, хэпэшки).
// Развёрнута — поля разложены по раскрывающимся разделам: баланс, прокачка, рекорды, мастерство, управление.
import { тестерПроклятых } from "../lib/curses";
import { useState, type ReactNode } from "react";
import type { User } from "../types";
import { Т } from "../texts";
import { ИГРЫ_МАСТЕРСТВА, МАСТЕРСТВО, ПРЕСТИЖ, ПРЕСТИЖ_СЛОТА } from "../config";
import { уровеньМастерства, допустимыеУровни, уровеньПрестижа, ключПрестижа } from "../game/mastery";
import { уровеньОпытаСлота, уровеньПрестижаСлота, КЛЮЧ_ПРЕСТИЖА_СЛОТА } from "../game/slotXp";
import ПолеЧисла from "../components/NumberInput";
import { Иконка } from "../components/Icon";
import ЗначокУчастника from "../components/VerifiedBadge";
import { НАЗВАНИЯ_ИГР } from "./EventLine";
import РогаликИгрока, { type ПравкаРогалика } from "./AdminRogue";
import { очкиПроклятий } from "../lib/curses";
import { состояниеБоя } from "../lib/fight";

const ТА = Т.админка;

// Какие поля в каком разделе (подписи — Т.админка.поля)
export const РАЗДЕЛЫ: { ключ: "баланс" | "прокачка" | "рекорды" | "рекордыПроклятых"; поля: (keyof User)[] }[] = [
  { ключ: "баланс", поля: ["hearts", "chips", "tickets"] },
  { ключ: "прокачка", поля: ["slot_spins", "free_spin_level", "salary_level", "exchange_fee", "time_level", "trash_level"] },
  { ключ: "рекорды", поля: ["best_ksuha_run", "puzzles_solved", "best_match3", "best_jira_level", "best_babka_crash", "best_drift_boss"] },
  // свои рекорды проклятых игр (миграция 034); без колонок раздел пустой
  { ключ: "рекордыПроклятых", поля: ["best_cursed_ksuha", "best_cursed_puzzle", "best_cursed_match3", "best_cursed_jira", "best_cursed_babka", "best_cursed_drift"] },
];

function Раздел({ заголовок, итог, children, открыт: открытИзначально = false }: { заголовок: string; итог?: string; children: ReactNode; открыт?: boolean }) {
  const [открыт, setОткрыт] = useState(открытИзначально);
  return (
    <div className="overflow-hidden rounded-2xl bg-white/[.04] ring-1 ring-white/[.06]">
      <button onClick={() => setОткрыт(!открыт)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left active:bg-white/5">
        <span className="text-sm font-bold">{заголовок}</span>
        {итог && <span className="truncate text-xs text-white/40">{итог}</span>}
        <span className={`ml-auto text-white/40 transition-transform ${открыт ? "rotate-90" : ""}`}>›</span>
      </button>
      {открыт && <div className="px-3 pb-3">{children}</div>}
    </div>
  );
}

const стильПоля = "mt-1 h-10 w-full rounded-xl bg-black/30 px-3 text-base font-semibold text-white outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-brand-blue";

export default function КарточкаИгрока({
  u, изменён, сохраняется, onПоле, onМастерство, onПрестиж, onСохранить, onУчастник, onБот, onТестер, onРогалик, onБан, onУдалить,
}: {
  u: User;
  изменён: boolean;
  сохраняется: boolean;
  onПоле: (ключ: keyof User, значение: number) => void;
  onМастерство: (игра: string, уровень: number) => void;
  /** Уровень престижа: игра (или "slot") → уровень; опыт пишется как начало уровня */
  onПрестиж: (игра: string, уровень: number) => void;
  onСохранить: () => void;
  onУчастник: (да: boolean) => void;
  onБот: (да: boolean) => void;
  onТестер: (да: boolean) => void;
  onРогалик: (п: ПравкаРогалика) => void;
  onБан: (да: boolean) => void;
  onУдалить: () => void;
}) {
  const [открыта, setОткрыта] = useState(false);
  const уровни = допустимыеУровни(u.mastery);

  const поле = (п: keyof User) => {
    if (u[п] === undefined) return null; // колонки ещё нет в базе
    const слот = п === "slot_spins";
    return (
      <label key={п} className="text-[11px] font-semibold text-white/50">
        {ТА.поля[п]}
        <ПолеЧисла
          значение={слот ? уровеньОпытаСлота(u.slot_spins ?? 0).уровень : (u[п] as number)}
          мин={слот ? 1 : 0}
          onChange={(n) => onПоле(п, Number(n))}
          className={стильПоля}
        />
      </label>
    );
  };

  return (
    <div className={`card overflow-hidden !p-0 ${u.banned ? "ring-1 ring-red-500/40" : ""}`}>
      {/* Строка игрока */}
      <button onClick={() => setОткрыта(!открыта)} className="flex w-full items-center gap-2.5 px-3 py-3 text-left active:bg-white/5">
        <span className="text-2xl leading-none">{u.emoji}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate font-bold">{u.nickname}</span>
            {u.verified && <ЗначокУчастника размер={14} />}
            {u.is_bot && <span className="rounded-full bg-violet-500/20 px-1.5 text-[10px] font-bold text-violet-300">{ТА.бот}</span>}
            {u.banned && <span className="rounded-full bg-red-500/20 px-1.5 text-[10px] font-bold text-red-300">{ТА.забанен}</span>}
            {изменён && <span className="rounded-full bg-amber-400/20 px-1.5 text-[10px] font-bold text-amber-300">{ТА.неСохранено}</span>}
          </div>
          <div className="text-[11px] text-white/40">id {u.telegram_id}</div>
        </div>
        <span className="flex items-center gap-1 text-sm font-bold"><Иконка имя="хэпэшки" размер={16} />{u.hearts}</span>
        <span className={`text-lg text-white/40 transition-transform ${открыта ? "rotate-90" : ""}`}>›</span>
      </button>

      {открыта && (
        <div className="flex flex-col gap-2 border-t border-white/[.06] p-3">
          {РАЗДЕЛЫ.filter((р) => р.поля.some((п) => u[п] !== undefined)).map((р, i) => (
            <Раздел key={р.ключ} заголовок={ТА.разделы[р.ключ]} открыт={i === 0}
              итог={р.ключ === "баланс" ? `${u.hearts} ❤️ · ${u.chips} фишек · ${u.tickets} билетов` : undefined}>
              <div className="grid grid-cols-2 gap-2">{р.поля.map(поле)}</div>
            </Раздел>
          ))}

          {u.mastery !== undefined && (
            <Раздел заголовок={ТА.разделы.мастерство} итог={ИГРЫ_МАСТЕРСТВА.map((и) => уровни[и]).join(" · ")}>
              <p className="mb-2 text-[11px] leading-snug text-white/40">{ТА.мастерствоПодсказка(МАСТЕРСТВО.отрывУровней)}</p>
              <div className="mb-1 flex items-center gap-2 text-[10px] text-white/40">
                <span className="flex-1" /><span className="w-16 text-center">{ТА.колМастерство}</span><span className="w-16 text-center">{ТА.колПрестиж(ПРЕСТИЖ.максУровень)}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {ИГРЫ_МАСТЕРСТВА.map((игра) => {
                  const записан = уровеньМастерства(u.mastery?.[игра]?.xp ?? 0).уровень;
                  const вИгре = уровни[игра];
                  return (
                    <div key={игра} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm">{НАЗВАНИЯ_ИГР[игра] ?? игра}</span>
                      {вИгре < записан && <span className="text-[10px] text-amber-300">{ТА.вИгре(вИгре)}</span>}
                      <ПолеЧисла
                        значение={записан} мин={0} макс={МАСТЕРСТВО.максУровень}
                        onChange={(n) => onМастерство(игра, Number(n))}
                        className="h-9 w-16 rounded-xl bg-black/30 text-center text-base font-bold text-white outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-brand-blue"
                      />
                      <ПолеЧисла
                        значение={уровеньПрестижа(игра, u.mastery?.[ключПрестижа(игра)]?.xp ?? 0).уровень} мин={0} макс={ПРЕСТИЖ.максУровень}
                        onChange={(n) => onПрестиж(игра, Number(n))}
                        className="h-9 w-16 rounded-xl bg-fuchsia-950/40 text-center text-base font-bold text-fuchsia-200 outline-none ring-1 ring-fuchsia-400/30 focus:ring-2 focus:ring-fuchsia-400"
                      />
                    </div>
                  );
                })}
                {/* престиж слота: опыт — спины после 11-го уровня слота */}
                <div className="mt-1 flex items-center gap-2 border-t border-white/10 pt-2">
                  <span className="min-w-0 flex-1 truncate text-sm">{ТА.престижСлота}</span>
                  <span className="w-16" />
                  <ПолеЧисла
                    значение={уровеньПрестижаСлота(u.mastery?.[КЛЮЧ_ПРЕСТИЖА_СЛОТА]?.xp ?? 0).уровень} мин={0} макс={ПРЕСТИЖ_СЛОТА.максУровень}
                    onChange={(n) => onПрестиж("slot", Number(n))}
                    className="h-9 w-16 rounded-xl bg-fuchsia-950/40 text-center text-base font-bold text-fuchsia-200 outline-none ring-1 ring-fuchsia-400/30 focus:ring-2 focus:ring-fuchsia-400"
                  />
                </div>
              </div>
            </Раздел>
          )}

          {u.mastery !== undefined && (() => {
            const о = очкиПроклятий(u), с = состояниеБоя(u);
            return (
              <Раздел заголовок={ТА.разделы.рогалик} итог={`⚔️${о.rage} 🛡${о.shadow} 💚${о.life} · ${ТА.рогалик.стадия.toLowerCase()} ${с.s}`}>
                <РогаликИгрока u={u} сохраняется={сохраняется} onСохранить={onРогалик} />
              </Раздел>
            );
          })()}

          <Раздел заголовок={ТА.разделы.управление}>
            <label className="flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2.5">
              <input type="checkbox" checked={!!u.verified} onChange={(e) => onУчастник(e.target.checked)} className="h-5 w-5 accent-sky-400" />
              <span className="flex-1">
                <span className="block text-sm font-bold">{ТА.участник}</span>
                <span className="block text-[11px] text-white/40">{ТА.участникПодсказка}</span>
              </span>
            </label>
            <label className="mt-2 flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2.5">
              <input type="checkbox" checked={!!u.is_bot} onChange={(e) => onБот(e.target.checked)} className="h-5 w-5 accent-violet-400" />
              <span className="flex-1">
                <span className="block text-sm font-bold">{ТА.ботГалочка}</span>
                <span className="block text-[11px] text-white/40">{ТА.ботПодсказка}</span>
              </span>
            </label>
            <label className="mt-2 flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2.5">
              <input type="checkbox" checked={тестерПроклятых(u)} onChange={(e) => onТестер(e.target.checked)} className="h-5 w-5 accent-red-500" />
              <span className="flex-1">
                <span className="block text-sm font-bold">{ТА.тестерГалочка}</span>
                <span className="block text-[11px] text-white/40">{ТА.тестерПодсказка}</span>
              </span>
            </label>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <button onClick={() => onБан(!u.banned)} className={`rounded-xl px-3 py-2.5 text-sm font-bold ${u.banned ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>
                {u.banned ? ТА.разбанить : ТА.забанить}
              </button>
              <button onClick={onУдалить} className="rounded-xl bg-red-500/15 px-3 py-2.5 text-sm font-bold text-red-300">{ТА.удалить}</button>
            </div>
          </Раздел>

          <button onClick={onСохранить} disabled={сохраняется || !изменён} className="btn btn-primary mt-1 w-full !py-3 disabled:opacity-40">
            {сохраняется ? ТА.сохраняем : изменён ? ТА.сохранить : ТА.нетИзменений}
          </button>
        </div>
      )}
    </div>
  );
}
