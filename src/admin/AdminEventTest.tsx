// Админка, вкладка «События». Порядок: 1) что включено на этом устройстве (одной строкой, с выключением);
// 2) что открывается после «Мести торговца» — бросок удачи, престиж, проклятые игры и бой (тест для себя);
// 3) кости — 3D-стенд, кости торговца, особые кости; 4) события по расписанию — тест анонс/идёт/итог,
// казна у налога и розыгрыша, проклятья торговца и залог у «Мести». Ниже (AdminPage) — сила игроков.
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { РАСПИСАНИЕ, тестИвента, задатьТест, сейчас, ВИДЫ_НАБЕГОВ, тестПрестижа, задатьТестПрестижа, type IdИвента, type ВидНабега, type Ивент } from "../lib/events";
import { порогПроклятья, задатьРежимТеста, всеОсобыеОткрыты, задатьВсеОсобыеОткрыты, тестУдачи, задатьТестУдачи } from "../lib/dice";
import { Т } from "../texts";
import { useUser } from "../store/UserContext";
import КазнаАдмина from "./AdminTreasury";
import ПрестижАдмина from "./AdminPrestige";
import ПроклятыеАдмина from "./AdminCurses";
import { ПРЕСТИЖ } from "../config";
import { задатьПроклятыйРежим } from "../lib/curses";

const ТТ = Т.ивенты.тест;
const дата = (мс: number) => new Date(мс).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const статус = (и: Ивент, т: number) => (т >= и.конец ? "прошло" : т >= и.начало ? "идёт" : "впереди") as "прошло" | "идёт" | "впереди";
const ЦВЕТ = { прошло: "bg-white/10 text-white/45", идёт: "bg-emerald-500/25 text-emerald-200", впереди: "bg-sky-500/20 text-sky-200" };

export default function ТестИвентов() {
  const [всеОсобые, setВсеОсобые] = useState(всеОсобыеОткрыты);
  const [, обновить] = useState(0);
  const перерисовать = () => обновить((x) => x + 1);
  const navigate = useNavigate();
  const { change } = useUser();
  // Залог хранится в профиле (artifacts): сбросить, чтобы снова увидеть печать и окно «Залог»
  const сброситьЗалог = () => change({}, (u: any) => ({ artifacts: (u.artifacts ?? []).filter((a: string) => !/^seal(-base|-free)?:angry-merchant:/.test(a)) })).catch(() => {});
  const [тест, setТест] = useState(тестИвента());
  const задать = (id: IdИвента | null, режим?: "анонс" | "идёт" | "итог", набег?: ВидНабега) => { задатьТест(id, режим, набег); setТест(тестИвента()); };
  const т = сейчас();
  const удача = тестУдачи();
  const конецМести = РАСПИСАНИЕ.find((x) => x.id === ПРЕСТИЖ.открытиеПосле)?.конец;
  // что из тестов «для себя» сейчас включено (кроме события — оно отдельной строкой)
  const включено = [
    удача && { к: "удача", выкл: () => задатьТестУдачи(false) },
    тестПрестижа() && { к: "престиж", выкл: () => { задатьТестПрестижа(false); задатьПроклятыйРежим(false); } },
  ].filter(Boolean) as { к: string; выкл: () => void }[];
  const Раздел = ({ заголовок, children }: { заголовок: string; children: React.ReactNode }) => (
    <section className="mb-5">
      <h3 className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-white/45">{заголовок}</h3>
      {children}
    </section>
  );

  return (
    <div className="mt-4">
      <Раздел заголовок={ТТ.разделУстройство}>
        <div className={`flex items-center gap-2 rounded-xl p-2.5 text-xs ${тест ? "bg-brand-blue/30" : "bg-white/5"}`}>
          <div className="min-w-0 flex-1">
            {тест
              ? <span className="font-bold">{ТТ.тестСейчас(`${Т.ивенты.значки[тест.id]} ${Т.ивенты.названия[тест.id]}`, ТТ[тест.режим], тест.набег ? Т.ивенты.набеги[тест.набег] : "")}</span>
              : <span className="text-white/55">{ТТ.тестНет}</span>}
          </div>
          {тест && <button onClick={() => задать(null)} className="shrink-0 rounded-lg bg-red-500/80 px-3 py-1.5 font-bold">{ТТ.выкл}</button>}
          <Link to="/" className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 font-bold">{ТТ.вИгру}</Link>
        </div>
        {включено.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {включено.map((в) => (
              <button key={в.к} onClick={() => { в.выкл(); перерисовать(); }} className="rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200">
                {ТТ.включено[в.к]} <span className="text-red-300">✕</span>
              </button>
            ))}
          </div>
        )}
      </Раздел>

      <Раздел заголовок={ТТ.разделПосле}>
        {конецМести && <p className="-mt-1 mb-2 px-1 text-[11px] text-white/45">{ТТ.послеПодсказка(дата(конецМести))}</p>}
        <div className="card space-y-2 p-3">
          {/* бросок удачи: открыть на устройстве — плашка над мини-играми и броски без ожидания; бонус — по честному броску */}
          <div className="rounded-lg bg-black/20 p-2">
            <div className="text-[11px] font-bold text-white/80">🎲 {Т.стендКубика.удачаЗаголовок}</div>
            <p className="mt-0.5 text-[11px] text-white/45">{Т.стендКубика.удачаПодсказка}</p>
            <div className="mt-1.5 flex gap-1.5">
              <button onClick={() => { задатьТестУдачи(!удача); перерисовать(); }}
                className={`flex-1 rounded-lg py-1.5 text-[11px] font-bold ${удача ? "bg-red-500/80" : "bg-emerald-600/80 text-white"}`}>
                {удача ? Т.стендКубика.удачаВыкл : Т.стендКубика.удачаВкл}
              </button>
              {удача && <button onClick={() => { задатьРежимТеста("удача"); navigate("/games/dice"); }} className="rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white/80">{Т.стендКубика.удачаКости}</button>}
            </div>
          </div>
          <ПрестижАдмина onИзменение={перерисовать} />
          <ПроклятыеАдмина onИзменение={перерисовать} />
        </div>
      </Раздел>

      <Раздел заголовок={ТТ.разделКости}>
        <div className="grid grid-cols-3 gap-2">
          <Link to="/lab/dice3d" className="rounded-xl bg-amber-500/20 p-2.5 text-center text-xs font-bold text-amber-200">🎲 {Т.стендКубика.кнопка}</Link>
          <button onClick={() => { задатьРежимТеста("торговец"); navigate("/games/dice"); }} className="rounded-xl bg-red-500/20 p-2.5 text-xs font-bold text-red-200">{Т.стендКубика.торговец}</button>
          <button onClick={() => { задатьВсеОсобыеОткрыты(!всеОсобые); setВсеОсобые(!всеОсобые); }}
            className={`rounded-xl p-2.5 text-xs font-bold ${всеОсобые ? "bg-purple-500/30 text-purple-200" : "bg-white/10 text-white/70"}`}>{Т.стендКубика.всеОсобые(всеОсобые)}</button>
        </div>
      </Раздел>

      <Раздел заголовок={ТТ.разделРасписание}>
      <p className="-mt-1 mb-2 px-1 text-[11px] text-white/45">{ТТ.подсказка}</p>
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
                </>
              )}
            </div>
          );
        })}
      </div>
      </Раздел>
    </div>
  );
}
