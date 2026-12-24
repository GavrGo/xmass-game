import type { КолонкаРекорда } from "../api/users";
import { ИконкаБоя } from "./FightIcons";
import { Т } from "../texts";
import type { Мастерство, Срез } from "../lib/useMastery";
import { подсказкаТребования } from "../game/mastery";
import { useEffect, useState } from "react";
import { useGlobalRecord } from "../lib/useGlobalRecord";
import { Иконка } from "./Icon";
import Модалка from "./Modal";
import { useКлассМастерства } from "./MerchantSeal";
import { useUser } from "../store/UserContext";
import { КАТЕГОРИИ, категорияИгры, очкиПроклятий } from "../lib/curses";
import { множительПути, состояниеБоя } from "../lib/fight";
import { useСчётчик } from "../lib/juice";
import { событиеСБонусом } from "../lib/events";

/** Проклятая партия: крупно — сколько очков проклятий принесла, ниже — сколько теперь в каждой категории. */
function ОчкиПроклятий({ игра, очки }: { игра: string; очки: number }) {
  const { user } = useUser();
  const кат = категорияИгры(игра);
  const к = Т.проклятые.категории[кат];
  const всего = очкиПроклятий(user);
  const путь = множительПути(user);
  const видно = useСчётчик(очки, { мс: 900, задержка: 150 });
  return (
    <div className={`cursed-hero pill-curse-${кат}`}>
      <div className="cursed-hero-title">{Т.проклятые.итогПодпись}</div>
      <div className="cursed-hero-main">
        <span className="cursed-hero-icon"><ИконкаБоя вид={кат} размер="1em" /></span>
        <b>+{Math.round(видно).toLocaleString("ru-RU")}</b>
      </div>
      <div className="cursed-hero-name">{к.название}</div>
      {очки > 0 && путь > 1 && <div className="cursed-hero-path">{Т.проклятые.очкиМножитель(путь, состояниеБоя(user).best)}</div>}
      <div className="cursed-hero-cats">
        {КАТЕГОРИИ.map((c) => {
          const кк = Т.проклятые.категории[c];
          return (
            <span key={c} className={`pill-curse-${c} ${c === кат ? "on" : ""}`}>
              <ИконкаБоя вид={c} размер={14} className="mr-0.5 inline-block align-[-2px]" /> {всего[c].toLocaleString("ru-RU")}
              <small>{кк.название}</small>
            </span>
          );
        })}
      </div>
    </div>
  );
}

interface Кнопка { подпись: string; onClick: () => void; disabled?: boolean }

interface Props {
  заголовок: string;
  база: number;
  прокачкаПроц: number;
  мастерство: Мастерство;
  итог: number;
  прогресс: { подпись: string; значение: string };
  лучший: number;
  лучшийПодпись: string;
  колонка: КолонкаРекорда;
  форматРекорда?: (n: number) => string;
  основная: Кнопка;
  вторичная?: Кнопка;
  предупреждение?: string;
  ошибка?: string;
  /** Заезд не идёт в рекорды: вместо цифр рекорда показываем прочерки. */
  безРекорда?: boolean;
  шкала?: () => Срез;
  /** Проклятая партия: очки проклятий выходят на первое место, фишки и мастерство — ниже (рекорды — свои, `best_cursed_*`). */
  проклятье?: { игра: string; очки: number };
}

function Строка({ подпись, значение }: { подпись: string; значение: string }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-white/60">{подпись}</span>
      <span className="font-bold text-white">{значение}</span>
    </div>
  );
}

function Плитка({ подпись, значение, под }: { подпись: string; значение: string; под?: string }) {
  return (
    <div className="flex min-w-0 flex-col items-center rounded-xl bg-white/5 px-2 py-2.5 ring-1 ring-white/10">
      <span className="text-[10px] uppercase tracking-wider text-white/50">{подпись}</span>
      <span className="mt-0.5 text-base font-extrabold text-white">{значение}</span>
      {под && <span className="max-w-full truncate text-[10px] text-white/50">{под}</span>}
    </div>
  );
}

function ШкалаМастерства({ срез, игра }: { срез: Срез; игра: string }) {
  const ед = Т.престиж.единицы[игра] ?? "";
  const [xp, setXp] = useState(срез.от);
  useEffect(() => {
    const начало = performance.now();
    let кадр = 0;
    const шаг = (now: number) => {
      const k = Math.min(1, (now - начало) / 1400);
      setXp(срез.от + (срез.до - срез.от) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) кадр = requestAnimationFrame(шаг);
    };
    кадр = requestAnimationFrame(шаг);
    return () => cancelAnimationFrame(кадр);
  }, [срез]);
  const классМастерства = useКлассМастерства(); // «Месть торговца»: мастерство замедлено
  const старт = срез.перевести(срез.от);
  const вид = срез.перевести(xp);
  const п = вид.престиж; // после 150-го — шкала престижа
  const поднялся = п ? (п.уровень > (старт.престиж?.уровень ?? 0)) : вид.уровень > старт.уровень;
  const база = поднялся ? 1 : старт.прогресс;
  const заезд = поднялся
    ? { слева: 0, ширина: вид.прогресс }
    : { слева: база, ширина: Math.max(0, вид.прогресс - база) };
  return (
    <div className={`mt-4 rounded-2xl bg-white/5 px-4 py-3 text-left ring-1 ring-white/10 ${п ? "prestige-card" : ""}`}>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        {п
          ? <span className="prestige-text font-black">{Т.престиж.уровень(п.уровень)}</span>
          : <span className="font-bold">Мастерство · Ур. {вид.уровень}</span>}
        {п && <span className="text-[11px] font-semibold text-fuchsia-200/80">{п.нужно ? Т.престиж.прогресс(п.накоплено, п.нужно, ед) : Т.престиж.максимум}</span>}
      </div>
      <div className={`relative h-3 overflow-hidden rounded-full bg-black/50 ring-1 ring-white/10 ${п ? "prestige-track" : ""} ${классМастерства}`}>
        <div className={`absolute inset-y-0 left-0 ${п ? "prestige-fill" : "bg-gradient-to-r from-sky-600 to-sky-400"}`} style={{ width: `${база * 100}%` }} />
        <div
          className={`absolute inset-y-0 ${п ? "prestige-gain" : "bg-gradient-to-r from-sky-200 to-cyan-100 shadow-[0_0_8px_rgba(186,230,253,0.7)]"}`}
          style={{ left: `${заезд.слева * 100}%`, width: `${заезд.ширина * 100}%` }}
        />
      </div>
      <div className="mt-1.5 flex gap-3 text-[10px] text-white/50">
        <span className="inline-flex items-center gap-1"><i className={`h-2 w-2 rounded-full ${п ? "bg-fuchsia-500" : "bg-sky-500"}`} />{Т.престиж.легенда.до}</span>
        <span className="inline-flex items-center gap-1"><i className={`h-2 w-2 rounded-full ${п ? "bg-amber-100" : "bg-cyan-100"}`} />{Т.престиж.легенда.за}</span>
      </div>
      {вид.заблокирован && <p className="mt-1.5 text-[11px] text-orange-300">{подсказкаТребования(вид.следующее)}</p>}
    </div>
  );
}

export default function GameResult({
  заголовок, база, прокачкаПроц, мастерство, итог, прогресс, лучший, лучшийПодпись,
  колонка, форматРекорда, основная, вторичная, предупреждение, ошибка, безРекорда, шкала, проклятье,
}: Props) {
  const рекорд = useGlobalRecord(колонка);
  const формат = форматРекорда ?? ((n: number) => n.toLocaleString("ru-RU"));
  const [срез] = useState(() => шкала?.());
  const бонусы = [
    прокачкаПроц > 0 && { подпись: Т.итогиИгры.зп, значение: `+${прокачкаПроц}%` },
    мастерство.процент > 0 && { подпись: `Мастерство · ур. ${мастерство.уровень}`, значение: `+${мастерство.процент}%` },
    мастерство.престижПроц > 0 && мастерство.престиж && { подпись: Т.престиж.уровень(мастерство.престиж.уровень), значение: `+${мастерство.престижПроц}%` },
    мастерство.золотоПроц > 0 && { подпись: Т.ивенты.бонусИгр[событиеСБонусом() ?? "golden-slot"].строка, значение: `+${мастерство.золотоПроц}%` },
    мастерство.костиПроц !== 0 && { подпись: Т.кости.строкаИтогов, значение: `${мастерство.костиПроц > 0 ? "+" : "−"}${Math.abs(мастерство.костиПроц)}%` },
    мастерство.бойПроц > 0 && { подпись: Т.бой.строкаИтогов, значение: `+${мастерство.бойПроц}%` },
    мастерство.рекордПроц > 0 && { подпись: Т.итогиИгры.рекорд, значение: `+${мастерство.рекордПроц}%` },
  ].filter(Boolean) as { подпись: string; значение: string }[];

  const фишки = (
    <div className={`${проклятье ? "mt-3 flex items-center justify-between rounded-2xl bg-white/5 px-4 py-2.5 ring-1 ring-white/10" : "mt-4 flex flex-col items-center"}`}>
      <span className="text-[11px] uppercase tracking-wider text-white/50">Итого фишек</span>
      <div className={`${проклятье ? "" : "mt-1"} flex items-center justify-center gap-2`}>
        <Иконка имя="фишки" размер={проклятье ? 24 : 38} />
        <span className={`${проклятье ? "text-2xl" : "text-5xl"} font-extrabold leading-none tabular-nums text-brand-yellow`}>{Math.round(итог).toLocaleString("ru-RU")}</span>
      </div>
    </div>
  );
  // разбивка свёрнута: «За забег» и общий процент бонусов; тап — список, из чего он сложен
  const [раскрыто, setРаскрыто] = useState(false);
  const всегоПроц = бонусы.reduce((s, б) => s + (parseFloat(б.значение.replace("−", "-").replace("+", "")) || 0), 0);
  const ТИ = Т.итогиИгры;
  const разбивка = (
    <div className={`${проклятье ? "mt-2 py-1 text-[12px]" : "mt-3 py-2"} rounded-2xl bg-white/5 px-4 text-left ring-1 ring-white/10`}>
      <Строка подпись={ТИ.заЗабег} значение={Math.round(база).toLocaleString("ru-RU")} />
      {бонусы.length > 0 && (
        <button type="button" onClick={() => setРаскрыто((р) => !р)} className="flex w-full items-center justify-between py-1.5 text-sm">
          <span className="flex items-center gap-1 text-white/60">
            {ТИ.бонусы}
            <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden className={`transition-transform ${раскрыто ? "rotate-180" : ""}`}><path d="M1.5 3.5 5 7l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </span>
          <span className="font-bold text-white">{всегоПроц >= 0 ? "+" : "−"}{Math.abs(Math.round(всегоПроц))}%</span>
        </button>
      )}
      {раскрыто && (
        <div className="mb-1 border-t border-white/10 pl-2 text-[12px]">
          {бонусы.map((б) => <Строка key={б.подпись} подпись={б.подпись} значение={б.значение} />)}
        </div>
      )}
    </div>
  );

  return (
    <Модалка режим="absolute">
      <div className="text-xs font-bold uppercase tracking-widest text-white/50">{заголовок}</div>

      {проклятье ? (
        <>
          <ОчкиПроклятий игра={проклятье.игра} очки={проклятье.очки} />
          {срез && <ШкалаМастерства срез={срез} игра={мастерство.игра} />}
          {фишки}
          {разбивка}
        </>
      ) : (
        <>
          {разбивка}
          {срез && <ШкалаМастерства срез={срез} игра={мастерство.игра} />}
          {фишки}
        </>
      )}

      <div className="mt-5 grid grid-cols-3 gap-2">
        <Плитка подпись={прогресс.подпись} значение={прогресс.значение} />
        <Плитка подпись={лучшийПодпись} значение={безРекорда ? "—" : формат(лучший)} />
        <Плитка подпись={проклятье ? Т.проклятые.рекордПроклятый : "Рекорд"} значение={безРекорда || !рекорд ? "—" : формат(рекорд.значение)} под={безРекорда ? undefined : рекорд?.nickname} />
      </div>

      {ошибка && <p className="mt-3 text-xs text-red-300">{ошибка}</p>}
      {предупреждение && <p className="mt-3 text-xs text-orange-300">{предупреждение}</p>}

      <div className="mt-5 flex gap-2">
        {вторичная && (
          <button onClick={вторичная.onClick} disabled={вторичная.disabled} className="btn btn-secondary flex-1 !py-3">{вторичная.подпись}</button>
        )}
        <button onClick={основная.onClick} disabled={основная.disabled} className="btn btn-primary flex-1 !py-3">{основная.подпись}</button>
      </div>
    </Модалка>
  );
}
