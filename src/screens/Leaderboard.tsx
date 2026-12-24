import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { supabase } from "../lib/supabase";
import { getLeaderboard, getPlaceByHearts, getFinalWinner, СтрокаЛидерборда } from "../api/users";
import type { Победитель } from "../api/users";
import { ЛИДЕРБОРД, АССЕТЫ } from "../config";
import { Иконка, Картинка } from "../components/Icon";
import { коротко } from "../lib/format";
import { ФИНАЛ_МС as ФИНАЛ } from "../lib/final";
import Fireworks from "../components/Fireworks";
import { Т } from "../texts";
import DuelModal from "../components/DuelModal";
import type { РежимДуэли } from "../components/DuelModal";
import { моиДуэли, обработатьПросроченные } from "../api/duels";
import { местаЛидерборда } from "../lib/leaderboard";
import ЗначокУчастника from "../components/VerifiedBadge";
import type { Дуэль } from "../api/duels";

const метка = (м: number) => (м === 1 ? "🥇" : м === 2 ? "🥈" : м === 3 ? "🥉" : String(м));


function форматТаймера(мс: number): string {
  const Е = Т.лидерборд.единицы;
  if (Number.isNaN(мс)) return Т.лидерборд.датаНеверна;
  if (мс <= 0) return Т.лидерборд.финал;
  const с = Math.floor(мс / 1000);
  const д = Math.floor(с / 86400);
  const ч = Math.floor((с % 86400) / 3600);
  const м = Math.floor((с % 3600) / 60);
  const сек = с % 60;
  if (д > 0) return `${д}${Е.дни} ${ч}${Е.часы} ${м}${Е.минуты} ${сек}${Е.секунды}`;
  if (ч > 0) return `${ч}${Е.часы} ${м}${Е.минуты} ${сек}${Е.секунды}`;
  return `${м}${Е.минуты} ${сек}${Е.секунды}`;
}

export default function Leaderboard() {
  const { user, telegramId } = useUser();
  const [строки, setСтроки] = useState<СтрокаЛидерборда[]>([]);
  const [моёМесто, setМоёМесто] = useState<number | null>(null);
  const [ошибка, setОшибка] = useState("");
  const [загрузка, setЗагрузка] = useState(true);
  const [осталось, setОсталось] = useState(ФИНАЛ - Date.now());
  const [победитель, setПобедитель] = useState<Победитель | null>(null);
  const [дуэли, setДуэли] = useState<Дуэль[]>([]);
  const [окно, setОкно] = useState<РежимДуэли | null>(null);

  const загрузитьДуэли = async () => {
    if (!telegramId) return;
    await обработатьПросроченные();
    try { setДуэли(await моиДуэли(telegramId)); } catch {}
  };

  useEffect(() => {
    const t = setInterval(() => setОсталось(ФИНАЛ - Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const финалНаступил = осталось <= 0;
  useEffect(() => {
    if (!финалНаступил || победитель) return;
    let актуально = true;
    getFinalWinner(ФИНАЛ)
      .then((в) => { if (актуально && в) setПобедитель(в); })
      .catch((e) => {
        // нет миграции 010 или база недоступна — показываем текущего лидера, но он уже не «замороженный»
        console.warn("leaderboard_final:", e?.message ?? e);
        if (актуально && строки[0]) setПобедитель({ telegram_id: строки[0].telegram_id, nickname: строки[0].nickname, emoji: строки[0].emoji, hearts: строки[0].hearts });
      });
    return () => { актуально = false; };
  }, [финалНаступил, победитель, строки.length]);

  const загрузить = async () => {
    try {
      // Порядок: 1–3 места — участники со значком, с 4-го — все вперемешку (см. src/lib/leaderboard.ts)
      setСтроки(await getLeaderboard(ЛИДЕРБОРД.сколькоПоказывать));
      setОшибка("");
    } catch (e: any) {
      setОшибка(Т.лидерборд.ошибкаЗагрузки(e.message ?? ""));
    }
    setЗагрузка(false);
  };

  useEffect(() => {
    загрузить();
    загрузитьДуэли();
    const chD = supabase
      .channel("duels-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "duels" }, () => загрузитьДуэли())
      .subscribe();
    // Список обновляем опросом раз в несколько секунд, а не живой подпиской на таблицу users:
    // подписка присылала полную строку игрока на каждый спин каждого игрока — это много трафика.
    // Пока приложение свёрнуто, не опрашиваем; вернулись — сразу обновляем.
    const опрос = setInterval(() => { if (document.visibilityState === "visible") загрузить(); }, ЛИДЕРБОРД.обновлятьСекунд * 1000);
    const приВозврате = () => { if (document.visibilityState === "visible") загрузить(); };
    document.addEventListener("visibilitychange", приВозврате);
    return () => { clearInterval(опрос); document.removeEventListener("visibilitychange", приВозврате); supabase.removeChannel(chD); };
  }, []);

  useEffect(() => {
    if (!user) return;
    getPlaceByHearts(user.hearts, user.verified).then(setМоёМесто).catch(() => setМоёМесто(null));
  }, [user?.hearts, user?.verified, строки]);

  if (!user) return null;

  const места = местаЛидерборда(строки);
  // Я в списке — место из него, чтобы карточка и строка не расходились; ниже списка — посчитанное базой
  const мояСтрока = строки.findIndex((с) => с.telegram_id === telegramId);
  const место = мояСтрока >= 0 ? места[мояСтрока] : моёМесто;

  return (
    <div className="px-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-bold">{Т.лидерборд.заголовок}</h2>
        <Link to="/" className="pill px-3 py-2 text-sm font-bold">{Т.лидерборд.назад}</Link>
      </div>

      {/* Таймер до финала; когда время вышло — тут же победитель и салют */}
      <div className="relative mb-4">
        {финалНаступил && <div className="pointer-events-none absolute -inset-x-3 -top-6 bottom-0"><Fireworks /></div>}
        <div className="relative overflow-hidden rounded-2xl border border-amber-500/40 bg-gradient-to-b from-amber-900/40 to-black/60 p-4 text-center shadow-[0_0_24px_rgba(255,180,50,0.35)]">
          <div className="pointer-events-none absolute inset-0 opacity-60" style={{ background: "radial-gradient(circle at 50% 0%, rgba(255,200,80,0.4), transparent 70%)" }} />
          {финалНаступил ? (
            <>
              <div className="relative text-xs font-semibold uppercase tracking-wider text-amber-200/80">{Т.лидерборд.победитель}</div>
              {победитель ? (
                <>
                  <div className="relative mt-1 flex items-center justify-center gap-2 text-2xl font-black text-amber-300">
                    <span className="text-3xl">{победитель.emoji}</span>
                    <ЗначокУчастника размер={20} />
                    <span className="min-w-0 truncate">{победитель.nickname}</span>
                  </div>
                  <div className="relative mt-0.5 text-lg font-extrabold text-white">{Т.лидерборд.поздравляем}</div>
                  <div className="relative text-xs text-amber-100/70">{Т.лидерборд.хэпэшекУПобедителя(победитель.hearts)}</div>
                </>
              ) : (
                <div className="relative mt-1 text-lg font-bold text-amber-300">{Т.лидерборд.подводимИтоги}</div>
              )}
            </>
          ) : (
            <>
              <div className="relative text-xs font-semibold uppercase tracking-wider text-amber-200/80">{Т.лидерборд.дедлайнПодпись}</div>
              <div className="relative mt-1 text-2xl font-black text-amber-300">{форматТаймера(осталось)}</div>
            </>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-8 overflow-hidden">
            {[...Array(6)].map((_, i) => (
              <span key={i} className="absolute bottom-0 h-1 w-1 rounded-full bg-amber-300" style={{ left: `${15 + i * 14}%`, animation: `float-up ${2 + i * 0.3}s ease-in infinite`, animationDelay: `${i * 0.2}s`, opacity: 0.7 }} />
            ))}
          </div>
        </div>
      </div>

      {/* Ваша карточка */}
      <div className="card mb-4 flex flex-col items-center p-4">
        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-surface2 text-5xl">
          <Картинка путь={АССЕТЫ.папки.персонажи + АССЕТЫ.персонажи.лидерборд} fallback={<span>{user.emoji}</span>} className="h-full w-full object-cover" />
        </div>
        <div className="mt-2 flex items-center justify-center gap-1.5 text-lg font-bold">
          {user.verified && <ЗначокУчастника размер={18} />}
          <span>{Т.лидерборд.выИмя(user.nickname)}</span>
        </div>
        <div className="mt-1 flex items-center gap-3 text-sm text-muted">
          <span>{Т.лидерборд.вашеМесто}:</span>
          <b className="text-brand-yellow">{место ? `#${место}` : "…"}</b>
          <span className="flex items-center gap-1 font-bold text-white"><Иконка имя="хэпэшки" размер={16} />{коротко(user.hearts)}</span>
        </div>
      </div>

      {ошибка && <p className="mb-2 text-sm text-red-400">{ошибка}</p>}
      {загрузка && <p className="text-center text-muted">{Т.лидерборд.загрузка}</p>}
      <p className="mb-2 text-center text-[11px] leading-snug text-muted">{Т.лидерборд.участникПодсказка}</p>

      <div className="mb-1 flex items-center px-3 text-[11px] font-semibold uppercase text-muted">
        <span className="w-10 text-center">{Т.лидерборд.колонкаМесто}</span>
        <span className="flex-1 pl-2">{Т.лидерборд.колонкаУчастники}</span>
        <span>{Т.лидерборд.колонкаОчки}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {строки.map((с, i) => {
          const я = с.telegram_id === telegramId;
          return (
            <div key={с.telegram_id} className={`flex items-center gap-2 rounded-2xl px-3 py-2.5 ${я ? "bg-brand-blue/20 ring-1 ring-brand-blue" : "bg-surface"}`}>
              <div className="w-10 text-center text-base font-bold">{метка(места[i])}</div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="text-2xl">{с.emoji}</span>
                {с.verified && <ЗначокУчастника размер={14} />}
              </div>
              <div className="min-w-0 flex-1 truncate font-bold">{с.nickname}</div>
              <div className="flex items-center gap-1 font-bold"><Иконка имя="хэпэшки" размер={16} />{коротко(с.hearts)}</div>
              {!я && (() => {
                const соперник = { id: с.telegram_id, nickname: с.nickname, emoji: с.emoji };
                const входящая = дуэли.find((д) => д.challenger_id === с.telegram_id && д.target_id === telegramId);
                const исходящая = дуэли.find((д) => д.target_id === с.telegram_id && д.challenger_id === telegramId);
                if (входящая) {
                  return (
                    <button onClick={() => setОкно({ вид: "reply", дуэль: входящая, соперник })} className="btn-duel-reply relative shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-bold">
                      {[0, 1, 2, 3].map((k) => (
                        <span key={k} className="duel-spark" style={{ left: `${15 + k * 22}%`, ["--sx" as any]: `${(k % 2 ? 1 : -1) * (4 + k * 3)}px`, animationDelay: `${k * 0.27}s` }} />
                      ))}
                      {Т.дуэль.ответить}
                    </button>
                  );
                }
                return (
                  <button
                    onClick={() => setОкно({ вид: "send", соперник })}
                    disabled={!!исходящая}
                    className="btn btn-secondary shrink-0 !rounded-lg !px-2.5 !py-1.5 text-xs"
                  >
                    {исходящая ? <><span className="duel-hourglass mr-1">⏳</span>{Т.дуэль.ждём}</> : Т.дуэль.кнопка}
                  </button>
                );
              })()}
            </div>
          );
        })}
        {!загрузка && строки.length === 0 && <p className="text-center text-muted">{Т.лидерборд.пусто}</p>}
      </div>

      <style>{`
        @keyframes float-up {
          0% { transform: translateY(0); opacity: 0.8; }
          100% { transform: translateY(-40px); opacity: 0; }
        }
      `}</style>
      {окно && <DuelModal режим={окно} onClose={() => setОкно(null)} onChange={загрузитьДуэли} />}
    </div>
  );
}
