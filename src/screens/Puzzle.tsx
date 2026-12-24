import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Т } from "../texts";
import Эм from "../components/Emoji";
import GameMenu from "../components/GameMenu";
import GameResult from "../components/GameResult";
import { звук } from "../lib/sound";
import { стат } from "../lib/stats";
import { useNoSwipes } from "../lib/useNoSwipes";
import { useUser } from "../store/UserContext";
import { послеДолга } from "../lib/merchant"; // «Месть торговца»: доля с выигрыша, если игрок на проценте
import { useMastery, сБонусом } from "../lib/useMastery";
import { ПЯТНАШКИ } from "../config";
import { бонусВремениСек } from "../game/effects";
import { перемешать, сдвинуть, собрана, наградаЗаПазл, ПУСТАЯ, Режим } from "../game/puzzle";
import { выбратьКартинку } from "../game/puzzleImages";
import { getPuzzleLeader, ЛидерПазлов } from "../api/users";
import { журнал } from "../lib/activity";
import { бонусКостей } from "../lib/dice";
import { множительПути } from "../lib/fight";
import { проклятаяПартия, множительФишек, очкиЗаПартию, прибавкаОчков, колонкаРекорда, нетКолонки } from "../lib/curses";
import { ПлашкаПроклятья, строкаПроклятья } from "../components/CursedTag";
import { useУходы } from "../lib/useLeaves";

type Фаза = "menu" | "loading" | "playing" | "ending" | "won" | "lost";

interface Итог {
  победа: boolean;
  режим: Режим;
  награда: ReturnType<typeof наградаЗаПазл>;
  секунд: number;
  ходов: number;
  всего: number;                                  // сколько пазлов собрано всего (с этим)
  лидер: ЛидерПазлов | null | "ошибка" | undefined; // undefined — ещё грузим
  сохранение: "готово" | "ошибка";
  предупреждение?: string;
  текстОшибки?: string;
  очкиПроклятий: number; // проклятые пятнашки: очки 💚 Живучести за победу
}

const N = ПЯТНАШКИ.размер;
const мм = (с: number) => `${Math.floor(с / 60)}:${String(с % 60).padStart(2, "0")}`;

export default function Puzzle() {
  const { user, change, telegramId } = useUser();
  const { бонус, мастерство, начатьЗабег, шкала, начислить: начислитьМастерство, результат } = useMastery("puzzle");
  const navigate = useNavigate();
  useNoSwipes(); // игра управляется только тапами
  const уходы = useУходы("puzzle"); // антифрод: выходы из игры посреди партии

  const [фаза, setФаза] = useState<Фаза>("menu");
  const [проклято] = useState(() => проклятаяПартия("puzzle")); // темнота: видно только плитки у пустой клетки, без подсказки
  const колонка = колонкаРекорда("puzzle", "puzzles_solved", проклято); // проклятые сборки считаются отдельно (best_cursed_puzzle)
  const [режим, setРежим] = useState<Режим>("zen");
  const [доска, setДоска] = useState<number[]>([]);
  const [картинка, setКартинка] = useState("");
  const [ходов, setХодов] = useState(0);
  const [осталось, setОсталось] = useState(0);
  const [прошло, setПрошло] = useState(0);
  const [раскрыта, setРаскрыта] = useState(false);  // показать последнюю плитку после сборки
  const [номера, setНомера] = useState(false);
  const [подсказка, setПодсказка] = useState(false);
  const [подсказкаЗаперта, setПодсказкаЗаперта] = useState(false); // проклятье: подсказку можно открыть один раз за партию
  const [итог, setИтог] = useState<Итог | null>(null);

  const началоRef = useRef(0);
  const конецRef = useRef(0);
  const ходовRef = useRef(0);
  const завершено = useRef(false);
  const прошлаяКартинка = useRef<string | null>(null);
  const свежее = useRef({ user, change, режим });
  свежее.current = { user, change, режим };

  /** Кнопка «Старт»: выбираем картинку, перемешиваем, запускаем таймер. */
  const старт = async () => {
    стат("plays_puzzle");
    уходы.начать();
    setФаза("loading");
    const src = await выбратьКартинку(прошлаяКартинка.current);
    прошлаяКартинка.current = src;
    setКартинка(src);
    setДоска(перемешать());
    setХодов(0); ходовRef.current = 0;
    setПодсказкаЗаперта(false); setПодсказка(false);
    setРаскрыта(false); setПодсказка(false); setИтог(null);

    const лимит = ПЯТНАШКИ.наВремя.времяСек + (user ? бонусВремениСек(user) : 0);
    const сейчас = Date.now();
    началоRef.current = сейчас;
    конецRef.current = сейчас + лимит * 1000;
    setОсталось(лимит); setПрошло(0);
    завершено.current = false;
    начатьЗабег();
    setФаза("playing");
  };

  /** Игра закончилась (победа или время вышло): награда, сохранение, окно результата. */
  const завершить = async (победа: boolean) => {
    if (завершено.current) return;
    завершено.current = true;
    const { user: u, change: изменить, режим: р } = свежее.current;
    if (!u) return;

    setФаза("ending");
    звук.sfx(победа ? "победа" : "поражение"); // ← звук победы / поражения
    if (победа) setРаскрыта(true);

    const награда = сБонусом(наградаЗаПазл(р, победа, u.salary_level), бонус * множительФишек("puzzle", проклято)); // проклятая сборка платит больше
    const секунд = Math.round((Date.now() - началоRef.current) / 1000);
    const всего = (u[колонка] ?? 0) + (победа ? 1 : 0);
    уходы.закончить({ победа });
    журнал({ вид: проклято ? "проклятая" : "игра", игра: "puzzle", очки: победа ? всего : 0, фишки: награда.итого });

    let сохранение: Итог["сохранение"] = "готово";
    let предупреждение: string | undefined;
    let текстОшибки: string | undefined;
    if (победа) результат(1); // престиж: опыт — победы
    const очкиП = проклято && победа ? очкиЗаПартию("puzzle", награда.база, бонусКостей(u), множительПути(u)) : 0;
    const прибавка = прибавкаОчков("puzzle", очкиП);
    try {
      if (награда.итого > 0 || победа) {
        начислитьМастерство(награда.итого);
        // обычные — счётчик прибавляется; проклятые — свой счётчик, пишется как рекорд (только растёт)
        await изменить({ ...послеДолга({ chips: награда.итого }), ...(победа && !проклято ? { puzzles_solved: 1 } : {}) }, победа && проклято ? { best_cursed_puzzle: всего } : {}, прибавка);
      }
    } catch (e: any) {
      if (победа && нетКолонки(e, колонка)) {
        // В базе нет колонки счётчика — хотя бы зачисляем фишки
        try {
          начислитьМастерство(награда.итого);
          await изменить(послеДолга({ chips: награда.итого }), {}, прибавка);
          предупреждение = проклято ? Т.предупреждения.проклятый : Т.предупреждения.puzzle;
        } catch (e2: any) { сохранение = "ошибка"; текстОшибки = e2.message; }
      } else { сохранение = "ошибка"; текстОшибки = e?.message; }
    }

    await new Promise((r) => setTimeout(r, победа ? 900 : 300)); // дать увидеть собранную картинку
    setИтог({ победа, режим: р, награда, секунд, ходов: ходовRef.current, всего, лидер: undefined, сохранение, предупреждение, текстОшибки, очкиПроклятий: очкиП });
    setФаза(победа ? "won" : "lost");

    try {
      const л = await getPuzzleLeader();
      setИтог((п) => (п ? { ...п, лидер: л } : п));
    } catch {
      setИтог((п) => (п ? { ...п, лидер: "ошибка" } : п));
    }
  };
  const завершитьRef = useRef(завершить);
  завершитьRef.current = завершить;

  /** Нажатие на плитку. */
  const нажать = (позиция: number) => {
    if (фаза !== "playing") return;
    const новая = сдвинуть(доска, позиция);
    if (!новая) return;
    звук.sfx("ход"); // ← звук хода
    setДоска(новая);
    ходовRef.current += 1;
    setХодов(ходовRef.current);
    if (собрана(новая)) завершитьRef.current(true);
  };

  // Таймер
  useEffect(() => {
    if (фаза !== "playing") return;
    const t = setInterval(() => {
      const now = Date.now();
      setПрошло(Math.floor((now - началоRef.current) / 1000));
      if (свежее.current.режим === "timed") {
        const ост = Math.max(0, Math.ceil((конецRef.current - now) / 1000));
        setОсталось(ост);
        if (ост <= 0) завершитьRef.current(false);
      }
    }, 250);
    return () => clearInterval(t);
  }, [фаза]);

  const выйти = () => {
    if (фаза === "playing" && !confirm(Т.игры.пятнашки.выходПодтверждение)) return;
    navigate("/games");
  };

  if (!user) return null;
  const лимитТекст = ПЯТНАШКИ.наВремя.времяСек + бонусВремениСек(user);
  const плитки = Array.from({ length: N * N - 1 }, (_, t) => t);
  const стиль = (t: number) => ({
    backgroundImage: `url("${картинка}")`,
    backgroundSize: `${N * 100}% ${N * 100}%`,
    backgroundPosition: `${((t % N) / (N - 1)) * 100}% ${(Math.floor(t / N) / (N - 1)) * 100}%`,
  });
  const ТП = Т.игры.пятнашки;

  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center overflow-y-auto bg-app px-4 pb-4 pt-3 select-none" style={{ touchAction: "manipulation" }}>
      {/* Шапка */}
      <div className="flex w-full max-w-md items-center justify-between">
        <button onClick={выйти} className="btn btn-secondary !px-3 !py-2 text-sm">{Т.общее.назад}</button>
        <h2 className="text-xl font-bold">{ТП.заголовокМеню}</h2>
        <div className={`pill min-w-[64px] px-3 py-2 text-center text-sm font-bold ${режим === "timed" && осталось <= 10 && фаза === "playing" ? "text-red-400" : ""}`}>
          {фаза === "menu" || фаза === "loading" ? "—" : режим === "timed" ? `⏱ ${мм(осталось)}` : `⏱ ${мм(прошло)}`}
        </div>
      </div>

      {/* Панель под шапкой */}
      <div className="mt-3 flex w-full max-w-md items-center justify-between text-sm text-white/70">
        <span>{ТП.ходов(ходов)}</span>
        <div className="flex gap-2">
          {/* проклятье: без номеров, подсказка — один взгляд, потом замок */}
          {!проклято && <button onClick={() => setНомера(!номера)} className={`btn !rounded-lg !px-3 !py-1 ${номера ? "btn-primary" : "btn-secondary"}`}>{ТП.номера}</button>}
          {!проклято && <button onClick={() => setПодсказка(!подсказка)} className={`btn !rounded-lg !px-3 !py-1 ${подсказка ? "btn-primary" : "btn-secondary"}`}>{ТП.подсказкаКнопка}</button>}
          {проклято && (
            <button disabled={подсказкаЗаперта} onClick={() => setПодсказка(true)} className={`btn !rounded-lg !px-3 !py-1 ${подсказкаЗаперта ? "btn-secondary opacity-60" : "btn-secondary"}`}>
              {подсказкаЗаперта ? Т.проклятые.подсказкаЗаперта : Т.проклятые.подсказкаРаз}
            </button>
          )}
        </div>
      </div>

      {/* Поле */}
      <div className="relative mt-3" style={{ width: "min(92vw, calc(100dvh - 190px), 520px)", aspectRatio: "1 / 1" }}>
        <div className={`absolute inset-0 overflow-hidden rounded-xl ${проклято ? "puzzle-cursed" : "bg-black/50 ring-2 ring-brand-yellow/60"}`}>
          {картинка && доска.length > 0 && (
            <>
              {плитки.map((t) => {
                const поз = доска.indexOf(t);
                const r = Math.floor(поз / N), c = поз % N;
                // проклятье: светло только вокруг пустой клетки, дальше — темнота
                const пуст = доска.indexOf(ПУСТАЯ);
                const даль = Math.abs(Math.floor(пуст / N) - r) + Math.abs((пуст % N) - c);
                const тьма = проклято && фаза === "playing" ? Math.min(0.92, Math.max(0, (даль - 1) * 0.34)) : 0;
                return (
                  <div
                    key={t}
                    onClick={() => нажать(поз)}
                    className="absolute left-0 top-0 box-border cursor-pointer rounded-sm border border-black/40 active:brightness-125"
                    style={{
                      width: `${100 / N}%`, height: `${100 / N}%`,
                      transform: `translate(${c * 100}%, ${r * 100}%)`,
                      transition: `transform ${ПЯТНАШКИ.анимацияМс}ms ease-out`,
                      ...стиль(t),
                    }}
                  >
                    {тьма > 0 && <span className="puzzle-dark" style={{ opacity: тьма }} />}
                    {номера && !проклято && <span className="absolute left-1 top-1 z-[1] rounded bg-black/60 px-1 text-xs font-bold">{t + 1}</span>}
                  </div>
                );
              })}
              {/* Последняя плитка: появляется, когда пазл собран */}
              <div
                className="pointer-events-none absolute left-0 top-0 box-border transition-opacity duration-700"
                style={{
                  width: `${100 / N}%`, height: `${100 / N}%`,
                  transform: `translate(${((доска.indexOf(ПУСТАЯ) % N) * 100)}%, ${Math.floor(доска.indexOf(ПУСТАЯ) / N) * 100}%)`,
                  opacity: раскрыта ? 1 : 0,
                  ...стиль(ПУСТАЯ),
                }}
              />
            </>
          )}
          {фаза === "loading" && <div className="absolute inset-0 flex items-center justify-center text-white/70">{ТП.готовим}</div>}
        </div>

        {/* Подсказка: уменьшенная картинка */}
        {подсказка && картинка && !проклято && (
          <img src={картинка} alt="" className="pointer-events-none absolute right-2 top-2 w-1/3 rounded-lg opacity-95 ring-2 ring-white/70" />
        )}
        {/* проклятье: подсказка открыта поверх поля; тап куда угодно — закрывается и запирается */}
        {подсказка && картинка && проклято && (
          <div className="puzzle-peek fixed inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-black/70 px-6" onClick={() => { setПодсказка(false); setПодсказкаЗаперта(true); }}>
            <img src={картинка} alt="" className="puzzle-cursed-hint w-full max-w-xs rounded-xl ring-2 ring-red-400/70" />
            <span className="text-sm text-white/70">{Т.проклятые.подсказкаЗакрыть}</span>
          </div>
        )}
      </div>

      {фаза === "playing" && <p className="mt-3 text-center text-xs text-white/50">{ТП.справка}</p>}

      {/* ===== МЕНЮ ===== */}
      {фаза === "menu" && (
        <GameMenu
          колонка={колонка}
          название={Т.игры.пятнашки.название}
          форматРекорда={(n) => `${n}`}
          мастерство={мастерство}
          сложности={[
            { id: "timed", название: Т.общее.наВремя, подпись: ТП.режимВремя(мм(лимитТекст), ПЯТНАШКИ.наВремя.наградаЗаСборку, ПЯТНАШКИ.наВремя.утешительнаяНаграда) },
            { id: "zen", название: Т.общее.дзен, подпись: ТП.режимДзен(ПЯТНАШКИ.дзен.награда) },
          ]}
          выбрана={режим}
          onВыбор={(id) => setРежим(id as typeof режим)}
          onСтарт={старт}
          onНазад={() => navigate("/games")}
          сверху={проклято ? <ПлашкаПроклятья игра="puzzle" /> : undefined}
        />
      )}

      {/* ===== РЕЗУЛЬТАТ ===== */}
      {(фаза === "won" || фаза === "lost") && итог && (
        <GameResult
          заголовок={итог.победа ? ТП.победа : ТП.времяВышло}
          база={итог.награда.база * множительФишек("puzzle", проклято)}
          прокачкаПроц={итог.награда.бонусПроц}
          мастерство={мастерство} шкала={шкала}
          итог={итог.награда.итого}
          прогресс={{ подпись: "Ходов", значение: String(итог.ходов) }}
          лучший={user[колонка] ?? 0}
          лучшийПодпись="Решено"
          колонка={колонка}
          форматРекорда={(n) => `${n}`}
          проклятье={строкаПроклятья("puzzle", итог.очкиПроклятий, проклято)}
          предупреждение={итог.предупреждение}
          ошибка={итог.сохранение === "ошибка" ? Т.общее.ошибкаСохранения(итог.текстОшибки) : undefined}
          основная={{ подпись: Т.общее.игратьЕщё, onClick: старт }}
          вторичная={{ подпись: Т.общее.забратьИВыйти, onClick: () => navigate("/games") }}
        />
      )}

    </div>
  );
}

/** Глобальный рекорд пазлов для единого блока: рекордсмен — лидер из базы или вы, если у вас не меньше. */
function глобальныйПазлов(итог: Итог, мойНик: string): { nickname: string; значение: number } | null | "ошибка" | undefined {
  const л = итог.лидер;
  if (л === undefined || л === "ошибка") return л;
  if (!л || итог.всего >= л.count) return итог.всего > 0 ? { nickname: мойНик, значение: итог.всего } : null;
  return { nickname: л.nickname, значение: л.count };
}
