// Вкладка «Статистика» админки: дайджест ивента в виде инфографики.
// Сюда же перенесена подробная таблица, которая раньше жила на вкладке «Игроки».
import { useEffect, useMemo, useState } from "react";
import type { User } from "../types";
import type { СтрокаСтатистики, СтрокаДуэли, СтрокаРекорда } from "../lib/stats";
import type { ЗаписьЛенты } from "../lib/activity";
import { событийПоДням, загрузитьПартии, type ПартияЛенты } from "../lib/activity";
import { коротко } from "../lib/format";
import { РЕЙТИНГИ_АДМИНКИ, ПРОКЛЯТЫЕ } from "../config";
import { Картинка } from "../components/Icon";
import { Т } from "../texts";
import { уровеньОпытаСлота } from "../game/slotXp";
import { уровеньМастерства } from "../game/mastery";
import { СтрокаСобытия, НАЗВАНИЯ_ИГР, времяСобытия } from "./EventLine";
import { МАТЕРИАЛЫ, ОСОБЫЕ } from "../game/dice";
import { залогИгрока } from "../lib/merchant";
import { состояниеБоя } from "../lib/fight";
import type { ReactNode } from "react";
import { РостФишек, АктивностьПоЧасам } from "./AdminCharts";

const ТС = Т.админка.статистика;

// ---------- мелкие помощники ----------
const ч = (n: number) => Math.round(n || 0).toLocaleString("ru-RU");
const время = (сек: number) => {
  const с = Math.max(0, Math.round(сек || 0));
  if (с >= 3600) return `${Math.floor(с / 3600)} ч ${Math.floor((с % 3600) / 60)} м`;
  return `${Math.floor(с / 60)} м`;
};
/** Число из строки игрока/статистики без «undefined». */
const н = (v: unknown) => Number(v ?? 0) || 0;

type Строка = { u: User; s?: СтрокаСтатистики };

const МЕДАЛИ = ["#FFD000", "#C9D1DA", "#D08A45"]; // золото, серебро, бронза
const ТОП = 5; // сколько игроков показывать в каждой номинации и рейтинге

// Игры в блоке «Популярность»: колонка статистики + картинка/эмодзи
const ИГРЫ: { ключ: string; колонка: keyof СтрокаСтатистики; эмодзи: string }[] = [
  { ключ: "ksuha", колонка: "plays_ksuha", эмодзи: "🏃‍♀️" },
  { ключ: "match3", колонка: "plays_match3", эмодзи: "🍬" },
  { ключ: "babka", колонка: "plays_babka", эмодзи: "👵" },
  { ключ: "drift", колонка: "plays_drift", эмодзи: "🚗" },
  { ключ: "jira", колонка: "plays_jira", эмодзи: "🔷" },
  { ключ: "puzzle", колонка: "plays_puzzle", эмодзи: "🧩" },
  { ключ: "blackjack", колонка: "plays_blackjack", эмодзи: "🃏" },
];

// Рекорды по играм: колонка в users + ключ игры для названия
const РЕКОРДЫ_ИГР: { ключ: string; колонка: keyof User; эмодзи: string }[] = [
  { ключ: "ksuha", колонка: "best_ksuha_run", эмодзи: "🏃‍♀️" },
  { ключ: "match3", колонка: "best_match3", эмодзи: "🍬" },
  { ключ: "babka", колонка: "best_babka_crash", эмодзи: "👵" },
  { ключ: "drift", колонка: "best_drift_boss", эмодзи: "🚗" },
  { ключ: "jira", колонка: "best_jira_level", эмодзи: "🔷" },
  { ключ: "puzzle", колонка: "puzzles_solved", эмодзи: "🧩" },
];

// Рекорды проклятых игр: свои колонки best_cursed_* (миграция 034); у пятнашек — сколько проклятых собрано
const РЕКОРДЫ_ПРОКЛЯТЫХ: { ключ: string; колонка: keyof User; эмодзи: string }[] = [
  { ключ: "ksuha", колонка: "best_cursed_ksuha", эмодзи: "🏃‍♀️" },
  { ключ: "match3", колонка: "best_cursed_match3", эмодзи: "🍬" },
  { ключ: "babka", колонка: "best_cursed_babka", эмодзи: "👵" },
  { ключ: "drift", колонка: "best_cursed_drift", эмодзи: "🚗" },
  { ключ: "jira", колонка: "best_cursed_jira", эмодзи: "🔷" },
  { ключ: "puzzle", колонка: "best_cursed_puzzle", эмодзи: "🧩" },
];

// Колонки для «таблицы со всеми цифрами» (как было на вкладке «Игроки»)
const КОЛОНКИ_СТАТ = [
  "seconds_in_game", "slot_spins", "wheel_spins", "plays_ksuha", "plays_match3",
  "plays_puzzle", "plays_jira", "plays_babka", "plays_blackjack", "plays_drift", "duels_sent",
] as const;
const УРОВНИ = [
  { к: "slot", т: Т.админка.статистика.уровни.слот },
  { к: "babka", т: Т.админка.статистика.уровни.babka },
  { к: "match3", т: Т.админка.статистика.уровни.match3 },
  { к: "puzzle", т: Т.админка.статистика.уровни.puzzle },
  { к: "jira", т: Т.админка.статистика.уровни.jira },
  { к: "ksuha", т: Т.админка.статистика.уровни.ksuha },
  { к: "drift", т: Т.админка.статистика.уровни.drift },
];

function уровеньИгрока(u: User, к: string): number {
  if (к === "slot") return уровеньОпытаСлота(u.slot_spins ?? 0).уровень;
  return уровеньМастерства(u.mastery?.[к]?.xp ?? 0).уровень;
}

interface Props {
  игроки: User[];
  статистика: СтрокаСтатистики[];
  дуэли: СтрокаДуэли[];
  рекорды: СтрокаРекорда[];
  лента: ЗаписьЛенты[];
  /** Меняется при каждом обновлении данных админки (раз в несколько минут) — перезагрузить то, что статистика берёт из ленты. */
  метка?: number;
}

// Проклятые игры в своей таблице популярности (ключи — как в ленте, kind «проклятая»)
const ПРОКЛЯТЫЕ_ИГРЫ = [
  ...ИГРЫ.filter((и) => и.ключ in ПРОКЛЯТЫЕ.категория).map((и) => ({ ключ: и.ключ, эмодзи: и.эмодзи })),
  { ключ: "merchant", эмодзи: "😈" },
];

export default function СтатистикаАдмина({ игроки, статистика, дуэли, рекорды, лента, метка = 0 }: Props) {
  // ---------- партии из ленты: кости и проклятые игры (с начала ленты события), обычные — за окно «перспективных» ----------
  const [изЛенты, setИзЛенты] = useState<{ особые: ПартияЛенты[]; недавние: ПартияЛенты[] } | null>(null);
  useEffect(() => {
    let жив = true;
    const П = РЕЙТИНГИ_АДМИНКИ.потенциал;
    Promise.all([
      загрузитьПартии(["кости", "проклятая", "прочее"], new Date(РЕЙТИНГИ_АДМИНКИ.лентаС)),
      загрузитьПартии(["игра", "проклятая"], new Date(Date.now() - П.окноДней * 86400_000)),
    ]).then(([особые, недавние]) => { if (жив) setИзЛенты({ особые, недавние }); }, () => {});
    return () => { жив = false; };
  }, [метка]);

  // ---------- склейка игроков со статистикой ----------
  const строки: Строка[] = useMemo(
    // боты (галочка в карточке игрока) в статистику и лучшие результаты не идут
    () => игроки.filter((u) => !u.is_bot).map((u) => ({ u, s: статистика.find((x) => x.telegram_id === u.telegram_id) })),
    [игроки, статистика],
  );

  // Победы в дуэлях — только текущего профиля: если игрок удалял профиль и зарегистрировался
  // заново (тот же telegram_id), дуэли до даты регистрации ему не засчитываем.
  const победыДуэлей = useMemo(() => {
    const сКогда = new Map(игроки.map((u) => [u.telegram_id, new Date(u.created_at).getTime()]));
    const м = new Map<number, number>();
    for (const д of дуэли) {
      if (д.status !== "finished" || !д.winner_id) continue;
      const с = сКогда.get(д.winner_id);
      if (с === undefined || new Date(д.created_at).getTime() < с) continue;
      м.set(д.winner_id, (м.get(д.winner_id) ?? 0) + 1);
    }
    return м;
  }, [дуэли, игроки]);

  // Побитые рекорды — тоже только текущего профиля
  const рекордыИгрока = useMemo(() => {
    const сКогда = new Map(игроки.map((u) => [u.telegram_id, new Date(u.created_at).getTime()]));
    const м = new Map<number, number>();
    for (const р of рекорды) {
      const с = сКогда.get(р.new_holder);
      if (с === undefined || new Date(р.created_at).getTime() < с) continue;
      м.set(р.new_holder, (м.get(р.new_holder) ?? 0) + 1);
    }
    return м;
  }, [рекорды, игроки]);

  const игрВсего = useMemo(
    () => строки.reduce((а, р) => а + ИГРЫ.reduce((б, и) => б + н(р.s?.[и.колонка]), 0), 0),
    [строки],
  );

  const сводка = [
    { значок: "👥", подпись: ТС.метрики.игроков, значение: ч(игроки.length), цвет: "#0A84FF" },
    { значок: "✅", подпись: ТС.метрики.участников, значение: ч(игроки.filter((u) => u.verified).length), цвет: "#59C3FF" },
    { значок: "🪙", подпись: ТС.метрики.фишекЗаработано, значение: ч(строки.reduce((а, р) => а + н(р.s?.chips_earned), 0)), цвет: "#FFD000" },
    { значок: "🔥", подпись: ТС.метрики.фишекПотрачено, значение: ч(строки.reduce((а, р) => а + н(р.s?.chips_spent), 0)), цвет: "#FFA23E" },
    { значок: "🎮", подпись: ТС.метрики.игрСыграно, значение: ч(игрВсего), цвет: "#3ED2A0" },
    { значок: "⏱", подпись: ТС.метрики.времяВИгре, значение: время(строки.reduce((а, р) => а + н(р.s?.seconds_in_game), 0)), цвет: "#B45CFF" },
    { значок: "⚔️", подпись: ТС.метрики.дуэлей, значение: ч(дуэли.filter((д) => д.status === "finished").length), цвет: "#FF5A5F" },
    { значок: "🏆", подпись: ТС.метрики.рекордов, значение: ч(рекорды.length), цвет: "#FFD000" },
    { значок: "🎫", подпись: ТС.метрики.билетов, значение: ч(строки.reduce((а, р) => а + н(р.s?.tickets_earned), 0)), цвет: "#59C3FF" },
    { значок: "❤️", подпись: ТС.метрики.хэпэшек, значение: ч(строки.reduce((а, р) => а + н(р.s?.hearts_won), 0)), цвет: "#FF5A5F" },
  ];

  // ---------- номинации «Герои ивента» ----------
  const номинации = [
    { значок: "🪙", подпись: ТС.герои_метрики.chips_earned, значение: (р: Строка) => н(р.s?.chips_earned), формат: ч },
    { значок: "💎", подпись: ТС.герои_метрики.max_chips_win, значение: (р: Строка) => н(р.s?.max_chips_win), формат: ч },
    { значок: "🎮", подпись: ТС.герои_метрики.plays, значение: (р: Строка) => ИГРЫ.reduce((а, и) => а + н(р.s?.[и.колонка]), 0), формат: ч },
    { значок: "⏱", подпись: ТС.герои_метрики.time, значение: (р: Строка) => н(р.s?.seconds_in_game), формат: время },
    { значок: "⚔️", подпись: ТС.герои_метрики.duels, значение: (р: Строка) => победыДуэлей.get(р.u.telegram_id) ?? 0, формат: ч },
    { значок: "🏆", подпись: ТС.герои_метрики.records, значение: (р: Строка) => рекордыИгрока.get(р.u.telegram_id) ?? 0, формат: ч },
    { значок: "🎰", подпись: ТС.герои_метрики.wheel, значение: (р: Строка) => н(р.s?.wheel_x100), формат: ч },
    { значок: "🧾", подпись: ТС.герои_метрики.chips_spent, значение: (р: Строка) => н(р.s?.chips_spent), формат: ч },
  ];

  const неБоты = useMemo(() => new Set(строки.map((р) => р.u.telegram_id)), [строки]);
  /** Партий и разных игроков по ключу игры (из ленты). */
  const посчитать = (записи: ПартияЛенты[], ключ: (з: ПартияЛенты) => string | null) => {
    const м = new Map<string, { всего: number; люди: Set<number> }>();
    for (const з of записи) {
      if (з.telegram_id == null || !неБоты.has(з.telegram_id)) continue;
      const к = ключ(з); if (!к) continue;
      const x = м.get(к) ?? { всего: 0, люди: new Set<number>() };
      x.всего++; x.люди.add(з.telegram_id); м.set(к, x);
    }
    return м;
  };
  const популярность = useMemo(() => {
    const поКостям = посчитать(изЛенты?.особые ?? [], (з) => (з.kind !== "кости" ? null : з.title === "тренировка" ? "кости-тренировка" : "кости"));
    const кости = поКостям.get("кости"), тренировка = поКостям.get("кости-тренировка");
    const список: { ключ: string; эмодзи: string; всего: number; людей: number; сЛенты?: boolean }[] = [
      ...ИГРЫ.map((и) => ({
        ключ: и.ключ, эмодзи: и.эмодзи,
        всего: строки.reduce((а, р) => а + н(р.s?.[и.колонка]), 0),
        людей: строки.filter((р) => н(р.s?.[и.колонка]) > 0).length,
      })),
      { ключ: "кости", эмодзи: "🎲", всего: кости?.всего ?? 0, людей: кости?.люди.size ?? 0, сЛенты: true },
      { ключ: "кости-тренировка", эмодзи: "🎲", всего: тренировка?.всего ?? 0, людей: тренировка?.люди.size ?? 0, сЛенты: true },
    ].sort((а, б) => б.всего - а.всего);
    const макс = Math.max(1, ...список.map((и) => и.всего));
    return { список, макс };
  }, [строки, изЛенты, неБоты]);
  // Какие кости выбирают: на бросок (4 кости) и на переброс — из записей костей в ленте (opponent: «старт|перебросы»)
  // Печати «Мести торговца»: по artifacts игроков и дуэлям — видно и тех, кто выполнил задания до записи в ленту
  const печати = useMemo(() => {
    const з = игроки.map((u) => залогИгрока(u, дуэли)).filter((x): x is NonNullable<typeof x> => !!x);
    const поЗаданиям: Record<string, number> = { wheel: 0, skip: 0, duel: 0, dice: 0, mastery: 0 };
    for (const x of з) for (const id of x.выполнены) поЗаданиям[id] = (поЗаданиям[id] ?? 0) + 1;
    return {
      всего: з.length,
      задания: з.filter((x) => x.снят === "tasks").length,
      платят: з.filter((x) => x.снят === "debt").length,
      поЗаданиям,
    };
  }, [игроки, дуэли]);

  const выборКостей = useMemo(() => {
    const м = new Map<string, { бросок: number; переброс: number; люди: Set<number> }>();
    const добавить = (мат: string, где: "бросок" | "переброс", id: number) => {
      if (!мат) return;
      const x = м.get(мат) ?? { бросок: 0, переброс: 0, люди: new Set<number>() };
      x[где]++; x.люди.add(id); м.set(мат, x);
    };
    let бросков = 0;
    for (const з of изЛенты?.особые ?? []) {
      if (з.kind !== "кости" || !з.opponent || з.telegram_id == null || !неБоты.has(з.telegram_id)) continue;
      const [старт, переброс] = з.opponent.split("|");
      бросков++;
      старт.split(",").forEach((мат) => добавить(мат, "бросок", з.telegram_id!));
      (переброс ?? "").split(",").forEach((мат) => добавить(мат, "переброс", з.telegram_id!));
    }
    const список = [...МАТЕРИАЛЫ, ...ОСОБЫЕ.filter((id) => !МАТЕРИАЛЫ.includes(id))].map((id) => {
      const x = м.get(id);
      return { id, особая: ОСОБЫЕ.includes(id), бросок: x?.бросок ?? 0, переброс: x?.переброс ?? 0, людей: x?.люди.size ?? 0 };
    }).sort((а, б) => б.бросок + б.переброс - (а.бросок + а.переброс));
    return { список, бросков, макс: Math.max(1, ...список.map((x) => x.бросок + x.переброс)) };
  }, [изЛенты, неБоты]);

  const популярностьПроклятых = useMemo(() => {
    const м = посчитать(изЛенты?.особые ?? [], (з) => (з.kind === "проклятая" ? з.game : null));
    const победыБоя = (изЛенты?.особые ?? []).filter((з) => з.kind === "проклятая" && з.game === "merchant" && з.result === "win" && з.telegram_id != null && неБоты.has(з.telegram_id)).length;
    const список = ПРОКЛЯТЫЕ_ИГРЫ.map((и) => ({ ...и, всего: м.get(и.ключ)?.всего ?? 0, людей: м.get(и.ключ)?.люди.size ?? 0 }))
      .sort((а, б) => б.всего - а.всего);
    return { список, макс: Math.max(1, ...список.map((и) => и.всего)), победыБоя };
  }, [изЛенты, неБоты]);

  const лучшие = useMemo(
    () =>
      РЕКОРДЫ_ИГР.map((и) => ({
        ...и,
        топ: игроки
          .map((u) => ({ имя: u.nickname, эмодзи: u.emoji, значение: н(u[и.колонка]) }))
          .filter((x) => x.значение > 0)
          .sort((а, б) => б.значение - а.значение)
          .slice(0, ТОП),
      })),
    [игроки],
  );

  const лучшиеПроклятые = useMemo(
    () =>
      РЕКОРДЫ_ПРОКЛЯТЫХ.map((и) => ({
        ...и,
        топ: игроки.filter((u) => !u.is_bot)
          .map((u) => ({ имя: u.nickname, эмодзи: u.emoji, значение: н(u[и.колонка]) }))
          .filter((x) => x.значение > 0)
          .sort((а, б) => б.значение - а.значение)
          .slice(0, ТОП),
      })),
    [игроки],
  );

  // ---------- рогалик (бой с торговцем): стадии — из состояния игроков (mfight: в artifacts), бои, откупы и покупки — из ленты ----------
  const рогалик = useMemo(() => {
    const лента = (изЛенты?.особые ?? []).filter((з) => з.telegram_id != null && неБоты.has(з.telegram_id));
    const поИгроку = new Map<number, { побед: number; поражений: number; сдался: number; откупов: number }>();
    const игрок = (id: number) => { let x = поИгроку.get(id); if (!x) { x = { побед: 0, поражений: 0, сдался: 0, откупов: 0 }; поИгроку.set(id, x); } return x; };
    let побед = 0, поражений = 0, сдался = 0, откупХ = 0, откупО = 0;
    const покупки = new Map<string, { n: number; люди: Set<number> }>(), зелья = new Map<string, { n: number; люди: Set<number> }>();
    const счёт = (м: typeof покупки, к: string, id: number) => { const x = м.get(к) ?? { n: 0, люди: new Set<number>() }; x.n++; x.люди.add(id); м.set(к, x); };
    for (const з of лента) {
      const id = з.telegram_id!;
      if (з.kind === "проклятая" && з.game === "merchant") {
        if (з.result === "win") { побед++; игрок(id).побед++; }
        else if (з.title === "сдался") { сдался++; игрок(id).сдался++; }
        else { поражений++; игрок(id).поражений++; }
      } else if (з.kind === "прочее" && з.game === "merchant-buyout") {
        if (з.title === "amulet") откупО++; else откупХ++;
        игрок(id).откупов++;
      } else if (з.kind === "прочее" && з.game === "merchant-shop") {
        const [что, к] = з.title.split(":");
        if (что === "card") счёт(покупки, к, id);
        if (что === "potion") счёт(зелья, к, id);
      }
    }
    // состояние игроков: стадия, лучшая, купленные карты сейчас, прокачка карт
    const состояния = игроки.filter((u) => !u.is_bot).map((u) => ({ u, с: состояниеБоя(u) }))
      .filter(({ u, с }) => с.s > 1 || с.best > 0 || с.k.length > 0 || Object.keys(с.up ?? {}).length > 0 || поИгроку.has(u.telegram_id));
    const вКолодах = new Map<string, number>();
    const прокачка = new Map<string, { уровней: number; люди: number; макс: number }>();
    for (const { с } of состояния) {
      for (const к of с.k) вКолодах.set(к, (вКолодах.get(к) ?? 0) + 1);
      for (const [к, ур] of Object.entries(с.up ?? {})) {
        if (!ур) continue;
        const x = прокачка.get(к) ?? { уровней: 0, люди: 0, макс: 0 };
        x.уровней += ур; x.люди++; x.макс = Math.max(x.макс, ур); прокачка.set(к, x);
      }
    }
    const стадии = состояния.map(({ u, с }) => ({ u, s: с.s, best: с.best, hp: с.hp, ...(поИгроку.get(u.telegram_id) ?? { побед: 0, поражений: 0, сдался: 0, откупов: 0 }) }))
      .sort((а, б) => б.s - а.s || б.best - а.best);
    // распределение по стадиям: корзины по 5
    const корзины = new Map<number, number>();
    for (const x of стадии) { const к = Math.floor((x.s - 1) / 5); корзины.set(к, (корзины.get(к) ?? 0) + 1); }
    const распределение = [...корзины.entries()].sort((а, б) => а[0] - б[0]).map(([к, n]) => ({ от: к * 5 + 1, до: к * 5 + 5, n }));
    const вСписок = (м: Map<string, { n: number; люди: Set<number> }>) => [...м.entries()].map(([к, x]) => ({ к, n: x.n, людей: x.люди.size })).sort((а, б) => б.n - а.n);
    return {
      игроков: стадии.length, побед, поражений, сдался, откупХ, откупО, стадии, распределение,
      покупки: вСписок(покупки), зелья: вСписок(зелья),
      вКолодах: [...вКолодах.entries()].map(([к, n]) => ({ к, n })).sort((а, б) => б.n - а.n),
      прокачка: [...прокачка.entries()].map(([к, x]) => ({ к, ...x })).sort((а, б) => б.уровней - а.уровней),
    };
  }, [игроки, изЛенты, неБоты]);

  // ---------- бросок удачи: какую ставку (порог) берут, сколько выигрывают и проигрывают — из ленты (kind «кости», game dice) ----------
  const удача = useMemo(() => {
    const м = new Map<number, { n: number; win: number; lose: number; crash: number; люди: Set<number> }>();
    let n = 0, win = 0, crash = 0, тренировок = 0;
    for (const з of изЛенты?.особые ?? []) {
      if (з.kind !== "кости" || з.game !== "dice" || з.telegram_id == null || !неБоты.has(з.telegram_id)) continue;
      if (з.title === "тренировка") { тренировок++; continue; }
      const порог = н(з.bet);
      const x = м.get(порог) ?? { n: 0, win: 0, lose: 0, crash: 0, люди: new Set<number>() };
      x.n++; x.люди.add(з.telegram_id);
      if (з.result === "win") { x.win++; win++; } else if (з.result === "crash") { x.crash++; crash++; } else x.lose++;
      м.set(порог, x); n++;
    }
    const ставки = [...м.entries()].map(([порог, x]) => ({ порог, n: x.n, win: x.win, lose: x.lose, crash: x.crash, людей: x.люди.size })).sort((а, б) => а.порог - б.порог);
    return { n, win, crash, тренировок, ставки, макс: Math.max(1, ...ставки.map((x) => x.n)) };
  }, [изЛенты, неБоты]);

  // ---------- дуэли ----------
  const дуэлиИтог = useMemo(() => {
    const завершённые = дуэли.filter((д) => д.status === "finished");
    const банк = завершённые.reduce((а, д) => а + д.bet * 2, 0);
    const крупная = дуэли.reduce((а, д) => Math.max(а, д.bet), 0);
    const пончасам = Array.from({ length: 24 }, () => 0);
    for (const д of завершённые) {
      const дата = new Date(д.finished_at || д.created_at);
      if (!Number.isNaN(дата.getTime())) пончасам[дата.getHours()] += 1;
    }
    return {
      сколько: завершённые.length,
      банк,
      средняя: завершённые.length ? Math.round(банк / 2 / завершённые.length) : 0,
      крупная,
      пончасам,
      максЧас: Math.max(1, ...пончасам),
    };
  }, [дуэли]);

  const топДуэлянтов = useMemo(
    () =>
      [...победыДуэлей.entries()]
        .map(([id, v]) => {
          const u = игроки.find((x) => x.telegram_id === id);
          return { имя: u?.nickname ?? `#${id}`, эмодзи: u?.emoji ?? "👤", значение: v };
        })
        .sort((а, б) => б.значение - а.значение)
        .slice(0, ТОП),
    [победыДуэлей, игроки],
  );

  // ---------- активность по дням: база считает события за каждый день (не по последним 120 из ленты) ----------
  const [дниАктивности, setДниАктивности] = useState<{ дата: Date; v: number }[]>([]);
  useEffect(() => {
    let жив = true;
    событийПоДням(31).then((д) => { if (жив) setДниАктивности(д.slice(д.findIndex((x) => x.v > 0) >= 0 ? д.findIndex((x) => x.v > 0) : д.length)); }, () => {});
    return () => { жив = false; };
  }, [метка]);
  const поДням = { дни: дниАктивности, макс: Math.max(1, ...дниАктивности.map((д) => д.v)) };

  // ---------- рейтинги ----------
  const рейтинги = useMemo(() => {
    const Р = РЕЙТИНГИ_АДМИНКИ;
    const игрИгрока = (р: Строка) => ИГРЫ.reduce((а, и) => а + н(р.s?.[и.колонка]), 0);
    const мастерство = (u: User) =>
      Object.entries(u.mastery ?? {}).filter(([к]) => !к.includes(":")).reduce((а, [, м]) => а + уровеньМастерства(м?.xp ?? 0).уровень, 0);
    const прокачка = (u: User) =>
      н(u.free_spin_level) + н(u.salary_level) + н(u.time_level) + н(u.exchange_level) + н(u.trash_level) + уровеньОпытаСлота(u.slot_spins ?? 0).уровень;
    // Рекорды, которые игрок держит сейчас (ничья — у всех, кто делит первое место)
    const держит = new Map<number, number>();
    for (const и of РЕКОРДЫ_ИГР) {
      const лучший = Math.max(0, ...строки.map((р) => н(р.u[и.колонка])));
      if (лучший > 0) for (const р of строки) if (н(р.u[и.колонка]) === лучший) держит.set(р.u.telegram_id, (держит.get(р.u.telegram_id) ?? 0) + 1);
    }
    const показатели: Record<string, (р: Строка) => number> = {
      хэпэшки: (р) => н(р.u.hearts),
      заработок: (р) => н(р.s?.chips_earned),
      игры: игрИгрока,
      время: (р) => н(р.s?.seconds_in_game),
      прокачка: (р) => прокачка(р.u),
      мастерство: (р) => мастерство(р.u),
      рекорды: (р) => (держит.get(р.u.telegram_id) ?? 0) * 3 + (рекордыИгрока.get(р.u.telegram_id) ?? 0),
      дуэли: (р) => победыДуэлей.get(р.u.telegram_id) ?? 0,
    };
    // Место по показателю: доля игроков, у которых меньше (0…1); ноль — всегда 0
    const места: Record<string, Map<number, number>> = {};
    for (const [к, f] of Object.entries(показатели)) {
      const значения = строки.map(f);
      места[к] = new Map(строки.map((р, i) => {
        const v = значения[i];
        return [р.u.telegram_id, v <= 0 ? 0 : значения.filter((x) => x < v).length / Math.max(1, строки.length - 1)];
      }));
    }
    const веса = Р.весаMVP as Record<string, number>;
    const сумВесов = Object.values(веса).reduce((а, в) => а + в, 0);
    const mvp = строки
      .map((р) => {
        const части = Object.keys(веса).map((к) => ({ к, вклад: веса[к] * (места[к].get(р.u.telegram_id) ?? 0) }));
        const v = Math.round((части.reduce((а, ч) => а + ч.вклад, 0) / сумВесов) * 100);
        const лучшее = [...части].sort((а, б) => б.вклад / веса[б.к] - а.вклад / веса[а.к]).slice(0, 2).map((ч) => ч.к);
        return { р, v, лучшее };
      })
      .filter((x) => x.v > 0)
      .sort((а, б) => б.v - а.v)
      .slice(0, Р.показыватьMVP);

    // Потенциал («редко, но метко»): по ленте за последние окноДней — фишек в среднем за партию мини-игры
    // у тех, кто сыграл за это время не больше медианы партий (кто играет много — уже не «редко»).
    // Обычные и проклятые партии; лут казны и бой с торговцем не в счёт.
    const заОкно = new Map<number, { партий: number; фишек: number }>();
    for (const з of изЛенты?.недавние ?? []) {
      if (з.telegram_id == null || з.game === "starfall" || з.game === "merchant") continue;
      const x = заОкно.get(з.telegram_id) ?? { партий: 0, фишек: 0 };
      x.партий++; x.фишек += Math.max(0, н(з.chips)); заОкно.set(з.telegram_id, x);
    }
    const партии = строки.map((р) => заОкно.get(р.u.telegram_id)?.партий ?? 0).filter((v) => v > 0).sort((а, б) => а - б);
    const медиана = партии.length ? партии[Math.floor((партии.length - 1) / 2)] : 0;
    const потенциал = строки
      .map((р) => ({ р, x: заОкно.get(р.u.telegram_id) }))
      .filter(({ x }) => !!x && x.партий >= Р.потенциал.минИгр && x.партий <= медиана)
      .map(({ р, x }) => ({ р, v: Math.round(x!.фишек / x!.партий) }));

    const топ = (f: (р: Строка) => number) =>
      строки.map((р) => ({ р, v: f(р) })).filter((x) => x.v > 0).sort((а, б) => б.v - а.v).slice(0, ТОП);
    return {
      mvp, медиана,
      потенциал: потенциал.filter((x) => x.v > 0).sort((а, б) => б.v - а.v).slice(0, ТОП),
      слот: топ((р) => н(р.u.slot_spins)),
      колесо: топ((р) => н(р.s?.wheel_spins)),
      колесоПроигрыш: топ((р) => н(р.s?.max_wheel_loss_bet)),
      хэпэшкиВыиграл: топ((р) => н(р.s?.hearts_won)),
      хэпэшкиПроиграл: топ((р) => н(р.s?.hearts_lost)),
      мастерство: топ((р) => мастерство(р.u)),
    };
  }, [строки, победыДуэлей, рекордыИгрока, изЛенты]);
  const ТР = ТС.рейтинг;

  return (
    <div className="flex flex-col gap-2">
      <Группа текст={ТС.группы.обзор} />
      <Раздел ид="digest" открыт значок="🎄" текст={ТС.дайджест} подпись={ТС.дайджестПодпись}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {сводка.map((м) => (
            <div key={м.подпись} className="card p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-white/50">
                <span>{м.значок}</span>
                <span className="truncate">{м.подпись}</span>
              </div>
              <div className="mt-1 text-xl font-extrabold" style={{ color: м.цвет }}>{м.значение}</div>
            </div>
          ))}
        </div>
      </Раздел>

      <Раздел ид="heroes" значок="🏅" текст={ТС.герои}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {номинации.map((ном) => (
            <Номинация
              key={ном.подпись}
              значок={ном.значок}
              подпись={ном.подпись}
              строки={строки
                .map((р) => ({ р, v: ном.значение(р) }))
                .filter((x) => x.v > 0)
                .sort((а, б) => б.v - а.v)
                .slice(0, ТОП)}
              формат={ном.формат}
            />
          ))}
        </div>
      </Раздел>

      <Раздел ид="mvp" значок="👑" текст={ТР.mvp}>
        <div className="card p-3">
          <div className="mb-2 text-[10px] leading-snug text-white/40">{ТР.mvpПодпись}</div>
          {рейтинги.mvp.length === 0 ? (
            <div className="text-[11px] text-white/30">{ТС.нетДанных}</div>
          ) : (
            <div className="flex flex-col gap-2">
              {рейтинги.mvp.map(({ р, v, лучшее }, i) => (
                <div key={р.u.telegram_id}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-xs">
                      <span className="mr-1 font-bold" style={{ color: МЕДАЛИ[i] ?? "#ffffff55" }}>{i + 1}</span>
                      <span className="font-semibold text-sky-300">{р.u.emoji} {р.u.nickname}</span>
                    </span>
                    <span className={`shrink-0 font-extrabold tabular-nums text-brand-yellow ${i === 0 ? "text-base" : "text-xs"}`}>{v}</span>
                  </div>
                  <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div className="h-1.5 rounded-full" style={{ width: `${v}%`, background: МЕДАЛИ[i] ?? "linear-gradient(90deg,#0A84FF,#B45CFF)" }} />
                  </div>
                  <div className="mt-0.5 text-[10px] text-white/35">{ТР.mvpЛучшее} {лучшее.map((к) => ТР.части[к]).join(", ")}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Раздел>

      <Раздел ид="ratings" значок="📊" текст={ТС.рейтинги} подпись={ТС.рейтингиПодпись}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Номинация значок="🎯" подпись={ТР.потенциал} пояснение={изЛенты ? ТР.потенциалПодпись(РЕЙТИНГИ_АДМИНКИ.потенциал.окноДней, рейтинги.медиана) : ТС.загрузкаЛенты} строки={рейтинги.потенциал} формат={(n) => ТР.заПартию(ч(n))} />
          <Номинация значок="🎰" подпись={ТР.слот} строки={рейтинги.слот} формат={(n) => ТР.слотЕд(ч(n))} />
          <Номинация значок="🎡" подпись={ТР.колесо} строки={рейтинги.колесо} формат={ч} />
          <Номинация значок="💸" подпись={ТР.колесоПроигрыш} строки={рейтинги.колесоПроигрыш} формат={ч} />
          <Номинация значок="❤️" подпись={ТР.хэпэшкиВыиграл} строки={рейтинги.хэпэшкиВыиграл} формат={ч} />
          <Номинация значок="💔" подпись={ТР.хэпэшкиПроиграл} строки={рейтинги.хэпэшкиПроиграл} формат={ч} />
          <Номинация значок="🎓" подпись={ТР.мастерство} строки={рейтинги.мастерство} формат={ч} />
        </div>
      </Раздел>

      <Группа текст={ТС.группы.игры} />
      <Раздел ид="popular" значок="🎮" текст={ТС.популярность} подпись={ТС.популярностьПодпись}>
        <СписокПопулярности список={популярность.список} макс={популярность.макс} />
      </Раздел>

      <Раздел ид="best" значок="🥇" текст={ТС.лучшиеРезультаты}>
        <ТопРекордов список={лучшие} />
      </Раздел>

      <Группа текст={ТС.группы.проклятые} />
      <Раздел ид="popular-cursed" значок="😈" текст={ТС.популярностьПроклятых} подпись={ТС.популярностьПроклятыхПодпись}>
        <СписокПопулярности список={популярностьПроклятых.список} макс={популярностьПроклятых.макс} проклятые сверху={ТС.побед(ч(популярностьПроклятых.победыБоя))} />
      </Раздел>

      <Раздел ид="best-cursed" значок="😈" текст={ТС.лучшиеПроклятые} подпись={ТС.лучшиеПроклятыеПодпись}>
        <ТопРекордов список={лучшиеПроклятые} проклятые />
      </Раздел>
      <Раздел ид="rogue" значок="⚔️" текст={ТС.рогалик.заголовок} подпись={ТС.рогалик.подпись}>
        <Рогалик р={рогалик} загрузка={!изЛенты} />
      </Раздел>
      <Группа текст={ТС.группы.кости} />
      <Раздел ид="luck" значок="🍀" текст={ТС.удача.заголовок} подпись={ТС.удача.подпись(ч(удача.n), ч(удача.тренировок))}>
        <БросокУдачи у={удача} />
      </Раздел>
      <Раздел ид="dice-pick" значок="🎲" текст={ТС.кости.заголовок} подпись={ТС.кости.подпись(ч(выборКостей.бросков))}>
        <div className="card flex flex-col gap-2.5 p-3">
          <div className="text-[11px] leading-snug text-white/45">{ТС.кости.пояснение}</div>
          {выборКостей.список.map((x) => (
            <div key={x.id}>
              <div className="mb-0.5 flex items-baseline justify-between gap-2 text-xs">
                <span className={`truncate font-semibold ${x.особая ? "text-purple-300" : "text-emerald-300"}`}>{Т.кости.материалы[x.id]?.название ?? x.id}</span>
                <span className="shrink-0 text-white/45">
                  <b className="font-extrabold tabular-nums text-brand-yellow">{ч(x.бросок)}</b> {ТС.кости.вБросок} · <b className="font-extrabold tabular-nums text-orange-300">{ч(x.переброс)}</b> {ТС.кости.наПереброс} · {ч(x.людей)} {ТС.уникальных}
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-white/10">
                <div className="h-2" style={{ width: `${(x.бросок / выборКостей.макс) * 100}%`, background: "linear-gradient(90deg,#0A84FF,#3ED2A0)" }} />
                <div className="h-2" style={{ width: `${(x.переброс / выборКостей.макс) * 100}%`, background: "linear-gradient(90deg,#FF8A2A,#FFB35C)" }} />
              </div>
            </div>
          ))}
        </div>
      </Раздел>

      <Группа текст={ТС.группы.события} />
      <Раздел ид="seals" значок="🔒" текст={ТС.печати.заголовок} подпись={ТС.печати.подпись}>
        <div className="card flex flex-col gap-3 p-3">
          {печати.всего === 0 ? <div className="text-xs text-white/45">{ТС.печати.пусто}</div> : <>
            <div className="grid grid-cols-2 gap-2 text-center">
              {[
                { подпись: ТС.печати.вЗалоге, n: печати.всего, цвет: "text-white" },
                { подпись: ТС.печати.задания, n: печати.задания, цвет: "text-emerald-300" },
                { подпись: ТС.печати.платят, n: печати.платят, цвет: "text-red-300" },
                { подпись: ТС.печати.ещё, n: печати.всего - печати.задания - печати.платят, цвет: "text-amber-200" },
              ].map((к) => (
                <div key={к.подпись} className="rounded-xl bg-black/25 px-2 py-2">
                  <div className={`text-xl font-black tabular-nums ${к.цвет}`}>{ч(к.n)}</div>
                  <div className="text-[11px] leading-tight text-white/50">{к.подпись}</div>
                </div>
              ))}
            </div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/40">{ТС.печати.поЗаданиям}</div>
            {Object.entries(печати.поЗаданиям).map(([id, n]) => (
              <div key={id}>
                <div className="mb-0.5 flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-amber-200">{ТС.печати.названия[id] ?? id}</span>
                  <span className="text-white/45"><b className="font-extrabold tabular-nums text-brand-yellow">{ч(n)}</b> / {ч(печати.всего)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div className="h-2 rounded-full" style={{ width: `${(n / печати.всего) * 100}%`, background: "linear-gradient(90deg,#C9A227,#FFD66B)" }} />
                </div>
              </div>
            ))}
          </>}
        </div>
      </Раздел>

      <Группа текст={ТС.группы.дуэли} />
      <Раздел ид="duels" значок="⚔️" текст={ТС.дуэли}>
        <div className="card p-3">
          <div className="grid grid-cols-2 gap-2">
            <МиниПлитка подпись={ТС.дуэлиБанк} значение={ч(дуэлиИтог.банк)} значок="🏦" />
            <МиниПлитка подпись={ТС.дуэлиСредняя} значение={ч(дуэлиИтог.средняя)} значок="🎯" />
            <МиниПлитка подпись={ТС.дуэлиКрупная} значение={ч(дуэлиИтог.крупная)} значок="💥" />
            <МиниПлитка подпись={ТС.метрики.дуэлей} значение={ч(дуэлиИтог.сколько)} значок="🤝" />
          </div>

          {/* Когда играют: столбики по часам */}
          <div className="mt-3">
            <div className="mb-1 text-[11px] text-white/45">{ТС.дуэлиЧасы}</div>
            <div className="flex h-14 items-end gap-[3px]">
              {дуэлиИтог.пончасам.map((v, час) => (
                <div key={час} className="group relative flex-1" title={`${String(час).padStart(2, "0")}:00 — ${v}`}>
                  <div
                    className="w-full rounded-t-sm"
                    style={{
                      height: `${Math.max(2, (v / дуэлиИтог.максЧас) * 52)}px`,
                      background: v ? "linear-gradient(180deg,#FF5A5F,#8C1D2A)" : "rgba(255,255,255,.08)",
                    }}
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-between text-[9px] text-white/30">
              <span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>23:00</span>
            </div>
          </div>

          {/* Топ дуэлянтов */}
          {топДуэлянтов.length > 0 && (
            <div className="mt-3">
              <div className="mb-1 text-[11px] text-white/45">{ТС.дуэлиПобеды}</div>
              <div className="flex flex-col gap-1">
                {топДуэлянтов.map((д, i) => (
                  <div key={д.имя + i} className="flex items-center gap-2 text-xs">
                    <span className="w-4 text-center font-bold" style={{ color: МЕДАЛИ[i] ?? "#ffffff55" }}>{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-sky-300">{д.эмодзи} {д.имя}</span>
                    <span className="font-extrabold tabular-nums text-brand-yellow">{ч(д.значение)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Раздел>

      <Раздел ид="records" значок="🏆" текст={ТС.рекордыПоследние}>
        <div className="card flex flex-col gap-1.5 p-3">
          {рекорды.length === 0 && <div className="text-xs text-white/35">{ТС.нетДанных}</div>}
          {рекорды.slice(0, 6).map((р) => (
            <div key={р.id} className="flex items-start gap-2 text-[12px] leading-snug">
              <span className="text-sm">🏆</span>
              <div className="min-w-0 flex-1 text-white/80">
                <span className="font-bold text-sky-300">{р.new_nick}</span> побил рекорд{" "}
                <span className="font-bold text-sky-300">{р.old_nick}</span> в{" "}
                <span className="font-semibold text-emerald-300">{НАЗВАНИЯ_ИГР[ключРекорда(р.column_key)] ?? р.column_key}</span>
                {": "}
                <span className="font-extrabold tabular-nums text-brand-yellow">{ч(р.value)}</span>
              </div>
              <span className="shrink-0 text-[10px] tabular-nums text-white/30">{времяСобытия(р.created_at)}</span>
            </div>
          ))}
        </div>
      </Раздел>

      <Группа текст={ТС.группы.активность} />
      <Раздел ид="days" значок="📈" текст={ТС.активность} подпись={ТС.активностьПодпись}>
        <div className="card p-3">
          {поДням.дни.length === 0 ? (
            <div className="text-xs text-white/35">{ТС.нетДанных}</div>
          ) : (
            <div className={`flex h-24 items-end ${поДням.дни.length > 10 ? "gap-[2px]" : "gap-2"}`}>
              {поДням.дни.map((д, i, все) => {
                // Много дней: число над каждым столбиком не влезает — пишем его (с тысячами «k») и дату через раз
                const много = все.length > 10;
                const подпись = !много || i % Math.ceil(все.length / 8) === 0 || i === все.length - 1;
                return (
                <div key={д.дата.toISOString()} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${д.дата.toLocaleDateString("ru-RU")}: ${ч(д.v)}`}>
                  <span className={`font-bold tabular-nums text-brand-yellow ${много ? "text-[8px]" : "text-[10px]"}`}>{много ? (подпись ? коротко(д.v) : "\u00a0") : ч(д.v)}</span>
                  <div
                    className="w-full rounded-t-md"
                    style={{
                      height: `${Math.max(3, (д.v / поДням.макс) * 56)}px`,
                      background: "linear-gradient(180deg,#3ED2A0,#0A84FF)",
                    }}
                  />
                  <span className="whitespace-nowrap text-[9px] text-white/35">
                    {подпись ? `${String(д.дата.getDate()).padStart(2, "0")}.${String(д.дата.getMonth() + 1).padStart(2, "0")}` : "\u00a0"}
                  </span>
                </div>
                );
              })}
            </div>
          )}
        </div>
      </Раздел>

      <Раздел ид="hours" значок="🕐" текст={ТС.активностьЧасы} подпись={ТС.активностьЧасыПодпись}>
        <div className="card p-3"><АктивностьПоЧасам /></div>
      </Раздел>

      <Раздел ид="growth" значок="💹" текст={ТС.ростФишек} подпись={ТС.ростФишекПодпись}>
        <div className="card p-3"><РостФишек игроки={игроки} /></div>
      </Раздел>

      <Раздел ид="feed" значок="📡" текст={ТС.лентаПоследние} подпись={ТС.лентаВсе}>
        <div className="card flex flex-col gap-1.5 p-2.5">
          {лента.length === 0 && <div className="text-xs text-white/35">{ТС.нетДанных}</div>}
          {лента.slice(0, 6).map((з) => (
            <СтрокаСобытия key={з.id} запись={з} компакт />
          ))}
        </div>
      </Раздел>

      <Раздел ид="table" значок="📋" текст={ТС.таблица} подпись={ТС.таблицаПодпись}>
        <div className="card overflow-x-auto p-3">
          <table className="w-full whitespace-nowrap text-left text-xs">
            <thead className="text-white/50">
              <tr>
                <th className="pr-3 pb-2">{ТС.игрок}</th>
                <th className="px-2 pb-2 text-right">🪙 +</th>
                <th className="px-2 pb-2 text-right">🪙 −</th>
                <th className="px-2 pb-2 text-right">💎</th>
                {КОЛОНКИ_СТАТ.map((к) => <th key={к} className="px-2 pb-2 text-right">{ТС.колонки[к]}</th>)}
                {УРОВНИ.map((у) => <th key={у.к} className="px-2 pb-2 text-right">{у.т}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...строки]
                .sort((а, б) => н(б.s?.seconds_in_game) - н(а.s?.seconds_in_game))
                .map(({ u, s }) => (
                  <tr key={u.telegram_id} className="border-t border-white/10">
                    <td className="py-1.5 pr-3 font-bold">{u.emoji} {u.nickname}</td>
                    <td className="px-2 text-right tabular-nums text-brand-yellow">{ч(н(s?.chips_earned))}</td>
                    <td className="px-2 text-right tabular-nums text-white/60">{ч(н(s?.chips_spent))}</td>
                    <td className="px-2 text-right tabular-nums text-white/70">{ч(н(s?.max_chips_win))}</td>
                    {КОЛОНКИ_СТАТ.map((к) => (
                      <td key={к} className="px-2 text-right tabular-nums">
                        {к === "seconds_in_game" ? время(н(s?.[к])) : ч(н(s?.[к]))}
                      </td>
                    ))}
                    {УРОВНИ.map((у) => <td key={у.к} className="px-2 text-right tabular-nums">{уровеньИгрока(u, у.к)}</td>)}
                  </tr>
                ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-white/30 font-bold text-brand-yellow">
                <td className="pt-2 pr-3">{ТС.всего}</td>
                <td className="px-2 pt-2 text-right tabular-nums">{ч(строки.reduce((а, р) => а + н(р.s?.chips_earned), 0))}</td>
                <td className="px-2 pt-2 text-right tabular-nums">{ч(строки.reduce((а, р) => а + н(р.s?.chips_spent), 0))}</td>
                <td className="px-2 pt-2 text-right tabular-nums">{ч(строки.reduce((а, р) => а + н(р.s?.max_chips_win), 0))}</td>
                {КОЛОНКИ_СТАТ.map((к) => {
                  const сумма = строки.reduce((а, р) => а + н(р.s?.[к]), 0);
                  return <td key={к} className="px-2 pt-2 text-right tabular-nums">{к === "seconds_in_game" ? время(сумма) : ч(сумма)}</td>;
                })}
                {УРОВНИ.map((у) => <td key={у.к} />)}
              </tr>
            </tfoot>
          </table>
        </div>
      </Раздел>
    </div>
  );
}

// ---------- мелкие блоки ----------
// Раздел статистики сворачивается; какие открыты — помнит этот телефон (localStorage)
const КЛЮЧ_ОТКРЫТЫХ = "100hp_admin_stats_open";
const открытыеРазделы = (): Record<string, boolean> => { try { return JSON.parse(localStorage.getItem(КЛЮЧ_ОТКРЫТЫХ) ?? "{}"); } catch { return {}; } };
function Раздел({ ид, значок, текст, подпись, открыт = false, children }: { ид: string; значок: string; текст: string; подпись?: string; открыт?: boolean; children: ReactNode }) {
  const [вкл, setВкл] = useState(() => открытыеРазделы()[ид] ?? открыт);
  const переключить = () => {
    const н = !вкл; setВкл(н);
    try { localStorage.setItem(КЛЮЧ_ОТКРЫТЫХ, JSON.stringify({ ...открытыеРазделы(), [ид]: н })); } catch { /* нет */ }
  };
  return (
    <section className="overflow-hidden rounded-2xl bg-white/[.03] ring-1 ring-white/[.06]">
      <button type="button" onClick={переключить} className="flex w-full items-baseline gap-1.5 px-3 py-2.5 text-left active:bg-white/5">
        <span>{значок}</span>
        <h2 className="shrink-0 text-sm font-bold">{текст}</h2>
        {подпись && <span className="min-w-0 truncate text-[10px] text-white/35">{подпись}</span>}
        <span className={`ml-auto shrink-0 text-white/40 transition-transform ${вкл ? "rotate-90" : ""}`}>›</span>
      </button>
      {вкл && <div className="px-2 pb-2">{children}</div>}
    </section>
  );
}
function Группа({ текст }: { текст: string }) {
  return <div className="mt-3 px-1 text-[11px] font-bold uppercase tracking-wider text-white/40 first:mt-0">{текст}</div>;
}

type ТопИгры = { ключ: string; эмодзи: string; топ: { имя: string; эмодзи: string; значение: number }[] };
/** Лучшие результаты по играм: топ игроков в каждой (обычные и проклятые — одинаковые карточки). */
function ТопРекордов({ список, проклятые = false }: { список: ТопИгры[]; проклятые?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {список.map((и) => (
        <div key={и.ключ} className={`card p-2.5 ${проклятые ? "stat-cursed" : ""}`}>
          <div className={`mb-1 flex items-center gap-1 text-[11px] font-semibold ${проклятые ? "text-orange-300" : "text-emerald-300"}`}>
            <span>{и.эмодзи}</span>
            <span className="truncate">{НАЗВАНИЯ_ИГР[и.ключ]}</span>
          </div>
          {и.топ.length ? (
            <div className="flex flex-col gap-0.5">
              {и.топ.map((x, i) => (
                <div key={x.имя + i} className="flex items-baseline gap-1.5">
                  <span className="w-3 shrink-0 text-center text-[10px] font-bold" style={{ color: МЕДАЛИ[i] ?? "#ffffff55" }}>{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[11px] text-white/70">{x.эмодзи} {x.имя}</span>
                  <span className={`shrink-0 font-extrabold tabular-nums text-brand-yellow ${i === 0 ? "text-base" : "text-xs"}`}>{ч(x.значение)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-1 text-[11px] text-white/35">{ТС.нетДанных}</div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Полоски «название — число» (покупки карт, прокачка, зелья). */
function Полоски({ строки, цвет = "linear-gradient(90deg,#7a0d06,#ff5a1f)" }: { строки: { к: string; имя: string; n: number; справа: string }[]; цвет?: string }) {
  const макс = Math.max(1, ...строки.map((x) => x.n));
  if (!строки.length) return <div className="text-[11px] text-white/35">{ТС.нетДанных}</div>;
  return (
    <div className="flex flex-col gap-1.5">
      {строки.map((x) => (
        <div key={x.к}>
          <div className="mb-0.5 flex items-baseline justify-between gap-2 text-xs">
            <span className="truncate font-semibold text-orange-200">{x.имя}</span>
            <span className="shrink-0 text-white/45">{x.справа}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-1.5 rounded-full" style={{ width: `${(x.n / макс) * 100}%`, background: цвет }} /></div>
        </div>
      ))}
    </div>
  );
}

/** Подблок внутри раздела: свой заголовок, длинные списки — «показать все». */
function Подблок({ заголовок, children }: { заголовок: string; children: ReactNode }) {
  return (
    <div className="card p-3">
      <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-white/45">{заголовок}</div>
      {children}
    </div>
  );
}
function Список<T>({ строки, сразу = 8, строка }: { строки: T[]; сразу?: number; строка: (x: T, i: number) => ReactNode }) {
  const [все, setВсе] = useState(false);
  return (
    <>
      {(все ? строки : строки.slice(0, сразу)).map(строка)}
      {строки.length > сразу && (
        <button type="button" onClick={() => setВсе(!все)} className="mt-1.5 w-full rounded-lg bg-white/5 py-1.5 text-[11px] font-bold text-white/60">
          {все ? ТС.свернуть : ТС.показатьВсе(строки.length)}
        </button>
      )}
    </>
  );
}

type ДанныеРогалика = {
  игроков: number; побед: number; поражений: number; сдался: number; откупХ: number; откупО: number;
  стадии: { u: User; s: number; best: number; hp?: number; побед: number; поражений: number; сдался: number; откупов: number }[];
  распределение: { от: number; до: number; n: number }[];
  покупки: { к: string; n: number; людей: number }[]; зелья: { к: string; n: number; людей: number }[];
  вКолодах: { к: string; n: number }[]; прокачка: { к: string; уровней: number; люди: number; макс: number }[];
};
function Рогалик({ р, загрузка }: { р: ДанныеРогалика; загрузка: boolean }) {
  const ТР = ТС.рогалик;
  const имяКарты = (id: string) => Т.бой.карты[id] ?? id;
  const максКорзины = Math.max(1, ...р.распределение.map((x) => x.n));
  return (
    <div className="flex flex-col gap-2">
      {загрузка && <div className="px-1 text-[11px] text-white/40">{ТС.загрузкаЛенты}</div>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <МиниПлитка значок="🧍" подпись={ТР.игроков} значение={ч(р.игроков)} />
        <МиниПлитка значок="🏆" подпись={ТР.побед} значение={ч(р.побед)} />
        <МиниПлитка значок="💀" подпись={ТР.поражений} значение={`${ч(р.поражений)} · ${ТР.сдались(ч(р.сдался))}`} />
        <МиниПлитка значок="💰" подпись={ТР.откупов} значение={`${ч(р.откупХ + р.откупО)} · ❤️${ч(р.откупХ)} 🧿${ч(р.откупО)}`} />
      </div>
      <Подблок заголовок={ТР.распределение}>
        {р.распределение.length === 0 ? <div className="text-[11px] text-white/35">{ТС.нетДанных}</div> : р.распределение.map((x) => (
          <div key={x.от} className="mb-1 flex items-center gap-2 text-xs">
            <span className="w-14 shrink-0 text-white/55">{x.от}–{x.до}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"><div className="h-2 rounded-full" style={{ width: `${(x.n / максКорзины) * 100}%`, background: "linear-gradient(90deg,#7a0d06,#ff5a1f)" }} /></div>
            <b className="w-8 shrink-0 text-right tabular-nums text-brand-yellow">{x.n}</b>
          </div>
        ))}
      </Подблок>
      <Подблок заголовок={ТР.ктоГде}>
        <div className="mb-1 grid grid-cols-[1fr_auto_auto_auto_auto] gap-x-2 text-[10px] text-white/40">
          <span>{ТС.игрок}</span><span className="text-right">{ТР.стадия}</span><span className="text-right">🏆</span><span className="text-right">💀</span><span className="text-right">💰</span>
        </div>
        <Список строки={р.стадии} строка={(x, i) => (
          <div key={x.u.telegram_id} className="grid grid-cols-[1fr_auto_auto_auto_auto] items-baseline gap-x-2 border-t border-white/5 py-1 text-xs">
            <span className="min-w-0 truncate"><span className="mr-1 font-bold" style={{ color: МЕДАЛИ[i] ?? "#ffffff55" }}>{i + 1}</span>{x.u.emoji} {x.u.nickname}</span>
            <span className="text-right font-extrabold tabular-nums text-brand-yellow">{x.s}<span className="font-normal text-white/35"> / {x.best}</span></span>
            <span className="text-right tabular-nums text-emerald-300">{x.побед}</span>
            <span className="text-right tabular-nums text-red-300">{x.поражений + x.сдался}</span>
            <span className="text-right tabular-nums text-amber-200">{x.откупов}</span>
          </div>
        )} />
        <div className="mt-1 text-[10px] text-white/35">{ТР.ктоГдеПодпись}</div>
      </Подблок>
      <Подблок заголовок={ТР.покупают}>
        <Список строки={р.покупки} строка={(x) => (
          <Полоски key={x.к} строки={[{ к: x.к, имя: имяКарты(x.к), n: x.n, справа: ТР.раз(ч(x.n), ч(x.людей), ч(р.вКолодах.find((в) => в.к === x.к)?.n ?? 0)) }]} />
        )} />
        {р.покупки.length === 0 && <div className="text-[11px] text-white/35">{ТР.покупкиПусто}</div>}
      </Подблок>
      <Подблок заголовок={ТР.прокачивают}>
        <Список строки={р.прокачка} строка={(x) => (
          <Полоски key={x.к} цвет="linear-gradient(90deg,#15803d,#4ade80)" строки={[{ к: x.к, имя: имяКарты(x.к), n: x.уровней, справа: ТР.уровней(ч(x.уровней), ч(x.люди), x.макс) }]} />
        )} />
        {р.прокачка.length === 0 && <div className="text-[11px] text-white/35">{ТС.нетДанных}</div>}
      </Подблок>
      <Подблок заголовок={ТР.зелья}>
        <Полоски цвет="linear-gradient(90deg,#6d28d9,#c084fc)" строки={р.зелья.map((x) => ({ к: x.к, имя: Т.бой.зелья[x.к]?.название ?? x.к, n: x.n, справа: ТР.раз(ч(x.n), ч(x.людей)) }))} />
      </Подблок>
    </div>
  );
}

type ДанныеУдачи = { n: number; win: number; crash: number; тренировок: number; макс: number; ставки: { порог: number; n: number; win: number; lose: number; crash: number; людей: number }[] };
function БросокУдачи({ у }: { у: ДанныеУдачи }) {
  const ТУ = ТС.удача;
  const проц = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        <МиниПлитка значок="🎲" подпись={ТУ.бросков} значение={ч(у.n)} />
        <МиниПлитка значок="🍀" подпись={ТУ.выиграли} значение={проц(у.win, у.n)} />
        <МиниПлитка значок="💀" подпись={ТУ.крах} значение={проц(у.crash, у.n)} />
      </div>
      <Подблок заголовок={ТУ.поСтавкам}>
        {у.ставки.length === 0 ? <div className="text-[11px] text-white/35">{ТС.нетДанных}</div> : у.ставки.map((x) => (
          <div key={x.порог} className="mb-1.5">
            <div className="mb-0.5 flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-300">{ТУ.ставка(x.порог)}</span>
              <span className="shrink-0 text-white/45"><b className="font-extrabold tabular-nums text-brand-yellow">{ч(x.n)}</b> {ТС.игр} · {ч(x.людей)} {ТС.уникальных} · {ТУ.итоги(проц(x.win, x.n), проц(x.crash, x.n))}</span>
            </div>
            <div className="flex h-2 overflow-hidden rounded-full bg-white/10" style={{ width: `${(x.n / у.макс) * 100}%` }}>
              <div style={{ flex: x.win, background: "#3ED2A0" }} />
              <div style={{ flex: x.lose, background: "#8E8E93" }} />
              <div style={{ flex: x.crash, background: "#ff4a3a" }} />
            </div>
          </div>
        ))}
        <div className="mt-1 flex gap-3 text-[10px] text-white/45">
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#3ED2A0]" />{ТУ.легенда.win}</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#8E8E93]" />{ТУ.легенда.lose}</span>
          <span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-[#ff4a3a]" />{ТУ.легенда.crash}</span>
        </div>
      </Подблок>
    </div>
  );
}
function МиниПлитка({ подпись, значение, значок }: { подпись: string; значение: string; значок: string }) {
  return (
    <div className="rounded-xl bg-black/30 p-2">
      <div className="flex items-center gap-1 text-[10px] text-white/45">
        <span>{значок}</span>
        <span className="truncate">{подпись}</span>
      </div>
      <div className="text-base font-extrabold tabular-nums">{значение}</div>
    </div>
  );
}

/** Полоски «Популярность игр»: партий и разных игроков по каждой игре. */
function СписокПопулярности({ список, макс, проклятые = false, сверху }: {
  список: { ключ: string; эмодзи: string; всего: number; людей: number; сЛенты?: boolean }[]; макс: number; проклятые?: boolean; сверху?: string;
}) {
  return (
    <div className={`card flex flex-col gap-2.5 p-3 ${проклятые ? "stat-cursed" : ""}`}>
      {сверху && <div className="text-[11px] font-semibold text-orange-200/70">{сверху}</div>}
      {список.map((и) => (
        <div key={и.ключ} className="flex items-center gap-2">
          <Картинка
            путь={и.ключ === "merchant" ? ПРОКЛЯТЫЕ.бой.артТорговца : `assets/ui/game-${и.ключ}${проклятые ? "-cursed.webp" : ".png"}`}
            fallback={<span className="text-base">{и.эмодзи}</span>}
            className="h-6 w-6 shrink-0 rounded-md object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="mb-0.5 flex items-baseline justify-between gap-2 text-xs">
              <span className={`truncate font-semibold ${проклятые ? "text-orange-300" : "text-emerald-300"}`}>
                {НАЗВАНИЯ_ИГР[и.ключ] ?? и.ключ}
                {и.сЛенты && <span className="ml-1 font-normal text-white/35">{ТС.сЛенты}</span>}
              </span>
              <span className="shrink-0 text-white/45">
                <b className="font-extrabold tabular-nums text-brand-yellow">{ч(и.всего)}</b> {ТС.игр} · {ч(и.людей)} {ТС.уникальных}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-2 rounded-full" style={{ width: `${(и.всего / макс) * 100}%`, background: проклятые ? "linear-gradient(90deg,#7a0d06,#ff5a1f)" : "linear-gradient(90deg,#0A84FF,#3ED2A0)" }} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function Номинация({
  значок, подпись, строки, формат, пояснение,
}: {
  значок: string;
  подпись: string;
  пояснение?: string;
  строки: { р: Строка; v: number }[];
  формат: (n: number) => string;
}) {
  const макс = строки[0]?.v ?? 1;
  return (
    <div className="card p-2.5">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold">
        <span>{значок}</span>
        <span className="truncate">{подпись}</span>
      </div>
      {пояснение && <div className="-mt-1 mb-1.5 text-[10px] leading-snug text-white/35">{пояснение}</div>}
      {строки.length === 0 ? (
        <div className="text-[11px] text-white/30">{ТС.нетДанных}</div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {строки.map(({ р, v }, i) => (
            <div key={р.u.telegram_id}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-xs">
                  <span className="mr-1 font-bold" style={{ color: МЕДАЛИ[i] }}>{i + 1}</span>
                  <span className="font-semibold text-sky-300">{р.u.emoji} {р.u.nickname}</span>
                </span>
                <span className="shrink-0 text-xs font-extrabold tabular-nums text-brand-yellow">{формат(v)}</span>
              </div>
              <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-1 rounded-full" style={{ width: `${(v / макс) * 100}%`, background: МЕДАЛИ[i] ?? "#0A84FF" }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Ключ игры по названию колонки рекорда. */
function ключРекорда(колонка: string): string {
  return колонка
    .replace(/^best_/, "")
    .replace(/_run$/, "")
    .replace(/_level$/, "")
    .replace(/_crash$/, "")
    .replace(/_boss$/, "")
    .replace(/^puzzles_solved$/, "puzzle");
}
