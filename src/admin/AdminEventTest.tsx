// Админка, вкладка «События»: все события по расписанию в одном списке — статус, даты, тест для себя
// (только это устройство) и то, что относится к событию: казна у налога и розыгрыша, проклятья и престиж у «Мести торговца».
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { РАСПИСАНИЕ, тестИвента, задатьТест, сейчас, ВИДЫ_НАБЕГОВ, type IdИвента, type ВидНабега, type Ивент } from "../lib/events";
import { порогПроклятья, задатьРежимТеста, всеОсобыеОткрыты, задатьВсеОсобыеОткрыты, тестУдачи, задатьТестУдачи } from "../lib/dice";
import { Т } from "../texts";
import { useUser } from "../store/UserContext";
import КазнаАдмина from "./AdminTreasury";
import ПрестижАдмина from "./AdminPrestige";
import ПроклятыеАдмина from "./AdminCurses";

const ТТ = Т.ивенты.тест;
const дата = (мс: number) => new Date(мс).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const статус = (и: Ивент, т: number) => (т >= и.конец ? "прошло" : т >= и.начало ? "идёт" : "впереди") as "прошло" | "идёт" | "впереди";
const ЦВЕТ = { прошло: "bg-white/10 text-white/45", идёт: "bg-emerald-500/25 text-emerald-200", впереди: "bg-sky-500/20 text-sky-200" };

export default function ТестИвентов() {
  const [всеОсобые, setВсеОсобые] = useState(всеОсобыеОткрыты);
  const [удача, setУдача] = useState(тестУдачи);
  const navigate = useNavigate();
  const { change } = useUser();
  // Залог хранится в профиле (artifacts): сбросить, чтобы снова увидеть печать и окно «Залог»
  const сброситьЗалог = () => change({}, (u: any) => ({ artifacts: (u.artifacts ?? []).filter((a: string) => !/^seal(-base|-free)?:angry-merchant:/.test(a)) })).catch(() => {});
  const [тест, setТест] = useState(тестИвента());
  const задать = (id: IdИвента | null, режим?: "анонс" | "идёт" | "итог", набег?: ВидНабега) => { задатьТест(id, режим, набег); setТест(тестИвента()); };
  const т = сейчас();

  return (
    <div className="mt-4">
      {/* что включено на этом устройстве — всегда сверху */}
      <div className={`mb-3 flex items-center gap-2 rounded-xl p-2.5 text-xs ${тест ? "bg-brand-blue/30" : "bg-white/5"}`}>
        <div className="min-w-0 flex-1">
          {тест
            ? <span className="font-bold">{ТТ.тестСейчас(`${Т.ивенты.значки[тест.id]} ${Т.ивенты.названия[тест.id]}`, ТТ[тест.режим], тест.набег ? Т.ивенты.набеги[тест.набег] : "")}</span>
            : <span className="text-white/55">{ТТ.тестНет}</span>}
        </div>
        {тест && <button onClick={() => задать(null)} className="shrink-0 rounded-lg bg-red-500/80 px-3 py-1.5 font-bold">{ТТ.выкл}</button>}
        <Link to="/" className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 font-bold">{ТТ.вИгру}</Link>
      </div>
      <div className="mb-3 flex gap-2">
        <Link to="/lab/dice3d" className="block flex-1 rounded-xl bg-amber-500/20 p-2.5 text-center text-xs font-bold text-amber-200">🎲 {Т.стендКубика.кнопка}</Link>
      </div>
      {/* кости — открыть нужный вид прямо сейчас (до перезапуска приложения), не трогая события */}
      <div className="mb-3 flex gap-2">
        <button onClick={() => { задатьРежимТеста("удача"); navigate("/games/dice"); }} className="flex-1 rounded-xl bg-emerald-500/20 p-2.5 text-xs font-bold text-emerald-200">{Т.стендКубика.удача}</button>
        <button onClick={() => { задатьРежимТеста("торговец"); navigate("/games/dice"); }} className="flex-1 rounded-xl bg-red-500/20 p-2.5 text-xs font-bold text-red-200">{Т.стендКубика.торговец}</button>
        <button onClick={() => { задатьВсеОсобыеОткрыты(!всеОсобые); setВсеОсобые(!всеОсобые); }}
          className={`flex-1 rounded-xl p-2.5 text-xs font-bold ${всеОсобые ? "bg-purple-500/30 text-purple-200" : "bg-white/10 text-white/70"}`}>{Т.стендКубика.всеОсобые(всеОсобые)}</button>
      </div>
      {/* бросок удачи — включить бонус на этом устройстве, чтобы посмотреть плашки и доход без броска */}
      <div className="mb-3 rounded-xl bg-emerald-500/10 p-2.5">
        <div className="mb-1.5 text-xs font-bold text-emerald-200">{Т.стендКубика.тестУдачи}</div>
        <div className="flex gap-1.5">
          {[null, 0.3, 0.6, -0.2].map((п) => (
            <button key={String(п)} onClick={() => { задатьТестУдачи(п); setУдача(п); }}
              className={`flex-1 rounded-lg p-2 text-xs font-bold ${удача === п ? "bg-emerald-500/40 text-white" : "bg-white/10 text-white/70"}`}>
              {п === null ? Т.стендКубика.тестУдачиВыкл : Т.стендКубика.тестУдачиЗнач(Math.round(п * 100))}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[10.5px] text-white/45">{Т.стендКубика.тестУдачиПодсказка}</p>
      </div>
      <p className="mb-3 px-1 text-[11px] text-white/45">{ТТ.подсказка}</p>

      <div className="space-y-2.5">
        {РАСПИСАНИЕ.map((и) => {
          const ст = статус(и, т);
          const мой = тест?.id === и.id;
          return (
            <div key={и.id} className={`card p-3 ${мой ? "ring-2 ring-brand-blue" : ""} ${ст === "прошло" && !мой ? "opacity-75" : ""}`}>
              <div className="flex items-start gap-2">
                <div className="text-2xl leading-none">{Т.ивенты.значки[и.id]}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold">{Т.ивенты.названия[и.id]}</div>
                  <div className="text-[11px] text-white/45">{дата(и.начало)} — {дата(и.конец)} МСК</div>
                </div>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${ЦВЕТ[ст]}`}>{ТТ.статус[ст]}</span>
              </div>

              <div className="mt-2 flex gap-1.5">
                {(["анонс", "идёт", "итог"] as const).map((р) => (
                  <button key={р} onClick={() => задать(и.id, р)}
                    className={`flex-1 rounded-lg py-1.5 text-xs font-bold ${мой && тест.режим === р && !тест.набег ? "bg-brand-blue text-white" : "bg-white/10 text-white/70"}`}>
                    {ТТ[р]}
                  </button>
                ))}
              </div>

              {(и.id === "tax" || и.id === "treasury") && <КазнаАдмина розыгрыш={и.id === "treasury"} />}
              {и.id === "treasury" && <Link to="/games/starfall" className="mt-2 block rounded-lg bg-yellow-400 py-1.5 text-center text-xs font-black text-black">💰 {Т.ивенты.казна.админ.открыть}</Link>}

              {и.набеги.length > 0 && (
                <div className="mt-2 rounded-lg bg-black/20 p-2">
                  <div className="text-[11px] font-bold text-white/80">😈 {ТТ.проклятья}</div>
                  <p className="mt-0.5 text-[11px] text-white/45">{ТТ.проклятьяПодсказка}</p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {ВИДЫ_НАБЕГОВ.map((в) => (
                      <button key={в} onClick={() => задать(и.id, "идёт", в)}
                        className={`rounded-lg px-2 py-1.5 text-left text-[11px] font-bold leading-tight ${мой && тест.набег === в ? "bg-red-600 text-white" : "bg-white/10 text-white/70"}`}>
                        {Т.ивенты.набеги[в]}
                        <span className="block text-[10px] font-semibold opacity-60">{ТТ.кости(порогПроклятья(в))}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {и.id === "angry-merchant" && (
                <>
                  <button onClick={сброситьЗалог} className="mt-2 w-full rounded-lg bg-white/10 py-1.5 text-[11px] font-bold text-white/70">{ТТ.сброситьЗалог}</button>
                  <ПрестижАдмина />
                  <ПроклятыеАдмина />
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
