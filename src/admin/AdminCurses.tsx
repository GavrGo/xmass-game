// Админка, вкладка «События», карточка «Мести торговца»: тест проклятых игр и боя с торговцем для себя.
// Включает престиж и проклятый режим на этом устройстве; очки проклятий и сброс боя пишутся в свой профиль.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { задатьТестПрестижа, тестПрестижа } from "../lib/events";
import { задатьПроклятыйРежим, очкиПроклятий, ключОчков, КАТЕГОРИИ } from "../lib/curses";
import { ПРЕФ_БОЯ, ПРЕФ_БОНУСА, состояниеБоя } from "../lib/fight";
import { ПРОКЛЯТЫЕ } from "../config";
import { Т } from "../texts";
import { выдатьЖетон, type ВидЖетона } from "../api/duels";

const ТА = Т.проклятые.админ;

export default function ПроклятыеАдмина({ onИзменение }: { onИзменение?: () => void } = {}) {
  const { user, change, telegramId } = useUser();
  const navigate = useNavigate();
  const [вкл, setВкл] = useState(() => тестПрестижа());
  const [занято, setЗанято] = useState(false);
  const о = очкиПроклятий(user);
  const с = состояниеБоя(user);

  const включить = () => {
    задатьТестПрестижа(true);
    задатьПроклятыйРежим(true);
    setВкл(true);
    onИзменение?.();
    navigate("/games");
  };
  const выключить = () => { задатьПроклятыйРежим(false); задатьТестПрестижа(false); setВкл(false); onИзменение?.(); };
  const сделать = async (ф: () => Promise<void>) => {
    if (занято) return;
    setЗанято(true);
    try { await ф(); } catch (e: any) { alert(e?.message ?? String(e)); } finally { setЗанято(false); }
  };
  const датьОчки = () => сделать(() => change({}, {}, Object.fromEntries(КАТЕГОРИИ.map((к) => [ключОчков(к), ПРОКЛЯТЫЕ.тестОчков]))));
  const жетон = (вид: ВидЖетона) => сделать(async () => { if (telegramId) { await выдатьЖетон(telegramId, вид); alert(ТА.жетонВыдан); } });
  const сброситьБой = () => {
    if (!confirm(ТА.сброситьПодтверждение)) return;
    сделать(() => change({}, (u: any) => ({ artifacts: (u.artifacts ?? []).filter((a: string) => !a.startsWith(ПРЕФ_БОЯ) && !a.startsWith(ПРЕФ_БОНУСА)) })));
  };

  return (
    <div className="rounded-lg bg-black/20 p-2">
      <div className="text-[11px] font-bold text-white/80">😈 {ТА.заголовок}</div>
      <p className="mt-0.5 text-[11px] text-white/45">{ТА.подсказка}</p>
      <button onClick={вкл ? выключить : включить} className={`mt-1.5 w-full rounded-lg py-1.5 text-[11px] font-bold ${вкл ? "bg-red-500/80" : "bg-red-700 text-white"}`}>
        {вкл ? ТА.выкл : ТА.вкл}
      </button>
      <div className="mt-1.5 text-[11px] text-white/60">{ТА.состояние(о.rage, о.shadow, о.life, с.s, с.k.length)}</div>
      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
        <button disabled={занято} onClick={датьОчки} className="rounded-lg bg-white/10 py-1.5 text-[11px] font-bold text-white/80 disabled:opacity-50">{ТА.очки(ПРОКЛЯТЫЕ.тестОчков)}</button>
        <button disabled={занято} onClick={сброситьБой} className="rounded-lg bg-white/10 py-1.5 text-[11px] font-bold text-white/80 disabled:opacity-50">{ТА.сбросить}</button>
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-1.5">
        {(["safe", "force"] as ВидЖетона[]).map((в) => (
          <button key={в} disabled={занято} onClick={() => жетон(в)} className="rounded-lg bg-white/10 py-1.5 text-[11px] font-bold text-white/80 disabled:opacity-50">{ТА.жетон(Т.дуэль.вид[в])}</button>
        ))}
      </div>
      {вкл && <button onClick={() => navigate("/games/merchant")} className="mt-1.5 w-full rounded-lg bg-white/10 py-1.5 text-[11px] font-bold text-white/80">{ТА.вБой}</button>}
    </div>
  );
}
