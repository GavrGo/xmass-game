import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useUser } from "../store/UserContext";
import SlotReels from "../components/SlotReels";
import КнопкаСпин from "../components/SpinButton";
import КнопкаАвто from "../components/AutoSpinButton";
import КолесоФортуны from "../components/FortuneWheel";
import { Конфетти, Взрыв } from "../components/SlotEffects";
import { Иконка, Картинка } from "../components/Icon";
import { СИМВОЛЫ_СЛОТА, СИМВОЛ_WILD, путьКартинкиСимвола, СЛОТ, АССЕТЫ, АВТОМАТ, Награда, КОЛЬЦО_БУСТОВ, БУСТЫ, ИдБуста } from "../config";
import { крутитьСлот, случайныйСимвол, среднийСпин, спиновНаБаланс, доляФишекСлота } from "../game/slot";
import { прочитатьБусты, модыБустов, послеСпина, взятьКарту, пропустить, СостояниеБустов, ПУСТЫЕ_БУСТЫ, купленныеКарты, выплатаКопилки, сработавшие } from "../game/boosts";
import BoostRing from "../components/BoostRing";
import BoostShelf, { ПолкаБустов } from "../components/BoostShelf";
import BoostDraft from "../components/BoostDraft";
import { уровеньОпытаСлота } from "../game/slotXp";
import { ОПЫТ_СЛОТА } from "../config";
import SlotXpBar from "../components/SlotXpBar";
import { естьАртефакт } from "../game/artifacts";
import { шансБесплатнойКрутки } from "../game/effects";
import { естьФайл, useАссеты, картинкаUI } from "../lib/assets";
import { звук } from "../lib/sound";
import { хаптик, хаптикВыбор } from "../lib/haptic";
import { Т } from "../texts";
import { сокращённо } from "../lib/format";
import { стат } from "../lib/stats";
import { useIncomingDuels } from "../lib/useIncomingDuels";
import { журнал } from "../lib/activity";
import { ключБлока, ключФриспинов, ключОпытаСлота, ключБустов } from "../lib/slotStorage";
import { useИвенты, множительСлота, добавитьВыгоду } from "../lib/events";
import { послеДолга, добавитьПрогресс } from "../lib/merchant";
import { ЗолотоеЧисло, ЗолотойВзрыв } from "../components/GoldenSlot";

type Эффект = { вид: "конфетти"; эмодзи: string; id: string } | { вид: "взрыв" } | null;

const минСек = (с: number) => `${Math.floor(с / 60)}:${String(с % 60).padStart(2, "0")}`;
let уровеньМусора = 0;
let сWildВСлоте = false;
let уровеньОпытаВСлоте = 1;
const случайныйId = () => случайныйСимвол(уровеньМусора, сWildВСлоте, уровеньОпытаВСлоте).id;

// Награда в таблице: «+10 [значок]» для каждой валюты
function ВыплатаСтрока({ н, м, e, д = 1 }: { н: Награда; м: number; e: number; д?: number }) {
  const части: { имя: "фишки" | "билеты" | "хэпэшки"; n: number }[] = [];
  if (н.фишки) части.push({ имя: "фишки", n: Math.max(1, Math.round(н.фишки * м * д)) });
  if (н.билеты) части.push({ имя: "билеты", n: н.билеты * м });
  if (н.хэпэшки) части.push({ имя: "хэпэшки", n: н.хэпэшки * м });
  return (
    <div className="flex items-center justify-end gap-3">
      {части.map((ч) => (
        <span key={ч.имя} className="flex items-center gap-1.5 text-sm font-bold">
          {Т.общее.плюс(ч.n)} <Иконка имя={ч.имя} размер={Math.max(22, 26 * e)} />
        </span>
      ))}
    </div>
  );
}

export default function Home() {
  const { user, change, telegramId } = useUser();
  const входящиеДуэли = useIncomingDuels();
  useАссеты();

  const [барабаны, setБарабаны] = useState<string[]>(() => [случайныйId(), случайныйId(), случайныйId()]);
  const [соседи, setСоседи] = useState<[string, string][]>(() => [0, 1, 2].map(() => [случайныйId(), случайныйId()] as [string, string]));
  const [крутятся, setКрутятся] = useState<boolean[]>([false, false, false]);
  const [идёт, setИдёт] = useState(false);
  // Фриспины и блокировка слота хранятся в базе (миграция 020) — одинаковы на всех устройствах.
  // Пока колонок нет, работает старый вариант: копия в памяти телефона.
  const фриВБазе = typeof user?.free_spins === "number";
  const блокВБазе = !!user && "slot_lock_until" in user;
  const [фриЛокально, setФриЛокально] = useState<number>(() => {
    try { return Number(localStorage.getItem(ключФриспинов(telegramId))) || 0; } catch { return 0; }
  });
  // Каждое изменение сразу пишем в память; если сменился игрок — перечитываем его фриспины
  const фриспиныКлюч = useRef<number | null>(telegramId);
  useEffect(() => {
    if (фриспиныКлюч.current === telegramId) {
      try { localStorage.setItem(ключФриспинов(telegramId), String(фриЛокально)); } catch {}
      return;
    }
    фриспиныКлюч.current = telegramId;
    try { setФриЛокально(Number(localStorage.getItem(ключФриспинов(telegramId))) || 0); } catch { setФриЛокально(0); }
  }, [telegramId, фриЛокально]);
  const бесплатныеКрутки = фриВБазе ? user!.free_spins! : фриЛокально;
  // Один раз переносим в базу фриспины, накопленные на этом телефоне до появления колонки
  const фриПеренесены = useRef(false);
  useEffect(() => {
    if (!фриВБазе || фриПеренесены.current) return;
    фриПеренесены.current = true;
    if (фриЛокально <= 0) return;
    const сколько = фриЛокально;
    setФриЛокально(0);
    change({ free_spins: сколько }).catch(() => setФриЛокально(сколько));
  }, [фриВБазе]);
  // Опыт слота: копия в памяти телефона (работает всегда, даже если в базе ещё нет колонки)
  const [опытЛокально, setОпытЛокально] = useState<number>(() => {
    try { return Number(localStorage.getItem(ключОпытаСлота(telegramId))) || 0; } catch { return 0; }
  });
  const опытКлюч = useRef<number | null>(telegramId);
  useEffect(() => {
    if (опытКлюч.current === telegramId) {
      try { localStorage.setItem(ключОпытаСлота(telegramId), String(опытЛокально)); } catch {}
      return;
    }
    опытКлюч.current = telegramId;
    try { setОпытЛокально(Number(localStorage.getItem(ключОпытаСлота(telegramId))) || 0); } catch { setОпытЛокально(0); }
  }, [telegramId, опытЛокально]);
  // Если в базе есть опыт слота — главная она: подтягиваем копию телефона к базе
  // (иначе после удаления профиля или правки в админке оставался старый уровень).
  const опытВБазе = user?.slot_spins;
  useEffect(() => {
    if (typeof опытВБазе === "number") setОпытЛокально(опытВБазе);
  }, [опытВБазе]);
  // Кольцо и карты-усилители: в базе (миграция 021), без колонки — в памяти телефона
  const бустыВБазе = !!user && "slot_boosts" in user;
  const [бустыЛокально, setБустыЛокально] = useState<СостояниеБустов>(() => {
    try { return прочитатьБусты(JSON.parse(localStorage.getItem(ключБустов(telegramId)) || "{}")); } catch { return ПУСТЫЕ_БУСТЫ; }
  });
  useEffect(() => {
    if (бустыВБазе) return;
    try { localStorage.setItem(ключБустов(telegramId), JSON.stringify(бустыЛокально)); } catch {}
  }, [бустыЛокально, бустыВБазе, telegramId]);
  const бусты = useMemo(
    () => (бустыВБазе ? прочитатьБусты(user!.slot_boosts) : бустыЛокально),
    [бустыВБазе, user?.slot_boosts, бустыЛокально],
  );
  // Свежая копия для автоспина и быстрых нажатий
  const бустыRef = useRef(бусты);
  бустыRef.current = бусты;
  const [выборВидим, setВыборВидим] = useState(true);   // показываем выбор карт после анимации спина
  const [приземлилась, setПриземлилась] = useState<ИдБуста | null>(null);
  const полка = useRef<ПолкаБустов>(null);
  const [сообщение, setСообщение] = useState("");
  const [заморозка, setЗаморозка] = useState<{ chips: number; tickets: number; hearts: number } | null>(null);
  const [эффект, setЭффект] = useState<Эффект>(null);
  const [колесоОткрыто, setКолесоОткрыто] = useState(false);
  const [заблокированоДо, setЗаблокированоДо] = useState<number>(() => {
    if (user && "slot_lock_until" in user) return user.slot_lock_until ? Date.parse(user.slot_lock_until) || 0 : 0;
    try { return Number(localStorage.getItem(ключБлока(telegramId))) || 0; } catch { return 0; }
  });
  // Блокировка из базы (в т.ч. взорвали слот на другом устройстве или сняли в админке)
  const блокИзБазы = user?.slot_lock_until;
  useEffect(() => {
    if (блокВБазе) setЗаблокированоДо(блокИзБазы ? Date.parse(блокИзБазы) || 0 : 0);
  }, [блокВБазе, блокИзБазы]);
  // Копия блокировки в ref: автоспин должен видеть её сразу, не дожидаясь перерисовки экрана
  const заблокированоРеф = useRef(заблокированоДо);
  заблокированоРеф.current = заблокированоДо;
  const [сейчас, setСейчас] = useState(Date.now());
  const [множитель, setМножитель] = useState<number>(СЛОТ.множителиСтавки[0]);
  const [автоспин, setАвтоспин] = useState(false);
  const автоспинRef = useRef(false);
  // «Номер прогона» автоспина: каждый запуск получает свой номер, кнопка «стоп» его увеличивает.
  // После этого ни один ранее запущенный цикл не может снова начать крутить.
  const прогонRef = useRef(0);
  const крутитьRef = useRef<(платно?: boolean, жив?: () => boolean) => Promise<void>>();
  const занято = useRef(false);
  const [плавающие, setПлавающие] = useState<{ id: number; имя: "фишки" | "билеты" | "хэпэшки"; n: number; смещение: number; текст?: string; база?: number }[]>([]);
  // Золотой слот (ивент): золотое оформление, +50% к выплатам, золотые взрывы на выигрыше
  const ивенты = useИвенты();
  const золотой = ивенты.текущий?.id === "golden-slot";
  // Золотые картинки грузим заранее (пока идёт таймер), чтобы при старте ивента ничего не мигало
  const скороЗолото = золотой || ивенты.следующий?.id === "golden-slot";
  useEffect(() => {
    if (!скороЗолото) return;
    Object.values(АССЕТЫ.золотойСлот).forEach((ф) => { const i = new Image(); i.src = "/" + АССЕТЫ.папки.ивенты + ф; });
  }, [скороЗолото]);
  const [золотойВзрыв, setЗолотойВзрыв] = useState<{ ключ: number; сила: number } | null>(null);
  const счётПлавающих = useRef(0);

  // Ширина экрана → масштаб автомата (e = сколько пикселей в одной «единице рисунка»)
  const обёртка = useRef<HTMLDivElement>(null);
  const [ширина, setШирина] = useState(390);
  const [вПолёте, setВПолёте] = useState(0); // хэпэшки с карт, которые ещё летят к балансу
  useEffect(() => {
    const el = обёртка.current;
    if (!el) return;
    const f = () => setШирина(el.clientWidth || 390);
    f();
    const ro = new ResizeObserver(f);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Тикаем раз в полсекунды, пока слот заблокирован
  useEffect(() => {
    if (заблокированоДо <= Date.now()) return;
    setСейчас(Date.now());
    const t = setInterval(() => {
      setСейчас(Date.now());
      if (Date.now() >= заблокированоДо) clearInterval(t);
    }, 500);
    return () => clearInterval(t);
  }, [заблокированоДо]);

  if (!user) return null;
  уровеньМусора = user.trash_level ?? 0;
  // Копия с телефона — только если в базе нет колонки slot_spins
  const опытСлота = typeof user.slot_spins === "number" ? user.slot_spins : опытЛокально;
  уровеньОпытаВСлоте = уровеньОпытаСлота(опытСлота).уровень;
  сWildВСлоте = естьАртефакт(user, "wild");
  const опытСейчас = уровеньОпытаСлота(опытСлота);
  const средний = среднийСпин(user.free_spin_level, уровеньМусора, сWildВСлоте, опытСейчас.уровень, опытСейчас.множитель);
  const доляФишек = доляФишекСлота(средний); // фишки урезаются при сильной прокачке (СЛОТ.фишекНаБилетМакс)

  const A = АВТОМАТ;
  const e = ширина / A.видимаяШирина;
  const X = (x: number) => (x - A.сдвигСлева) * e;
  const Y = (y: number) => y * e;
  const S = (n: number) => n * e;
  const ПУТЬ = АССЕТЫ.папки.ui;
  const корпус = картинкаUI("автомат", золотой); // в Золотой слот — золотой корпус (нет файла — тонировка кодом)

  const осталосьБлок = Math.max(0, Math.ceil((заблокированоДо - сейчас) / 1000));
  const заблокирован = осталосьБлок > 0;

  const баланс = заморозка ?? user;
  // Хэпэшки с карт ещё летят к балансу — прибавим их, когда долетят
  const хэпэшкиНаЭкране = заморозка ? заморозка.hearts : Math.max(0, user.hearts - вПолёте);
  // Фриспины тоже стоят с учётом множителя: x3 «съедает» 3 фриспина, x10 — 10
  const фриСпиновХватает = бесплатныеКрутки >= множитель;
  const бесплатная = фриСпиновХватает;
  // Множитель применяется всегда — и к платной крутке, и к фриспинам
  const эфМножитель = множитель;
  const ставка = СЛОТ.билетовЗаКрутку * множитель; // сколько билетов спишется за обычную крутку
  // Большие ставки открываются, когда баланса хватит на долгую игру
  const балансСтавок = user.tickets + бесплатныеКрутки;
  const порогСтавки = (м: number) => (м < СЛОТ.открытиеСтавок.сМножителя ? 0 : м * СЛОТ.открытиеСтавок.билетовНаЕдиницуСтавки);
  const ставкаОткрыта = (м: number) => балансСтавок >= порогСтавки(м) || м === множитель;
  const спиновХватит = (м: number) => спиновНаБаланс(user.tickets, бесплатныеКрутки, м * СЛОТ.билетовЗаКрутку, средний);
  // Совет: самая крупная открытая ставка, на которой хватит хотя бы на советСпиновМинимум спинов
  const совет = СЛОТ.множителиСтавки.filter((м) => ставкаОткрыта(м) && спиновХватит(м) >= СЛОТ.советСпиновМинимум).pop() ?? СЛОТ.множителиСтавки[0];
  const хватаетБилетов = user.tickets >= ставка;
  const можноКрутить = !идёт && !заблокирован && (бесплатная || хватаетБилетов);

  // Короткая всплывающая награда: «+10» + значок валюты (вспышка, парит вверх, плавно гаснет)
  const показатьНаграду = (н: { chips: number; tickets: number; hearts: number }, надбавка?: { chips: number; tickets: number; hearts: number }) => {
    const список: { имя: "фишки" | "билеты" | "хэпэшки"; n: number; база?: number }[] = [];
    const база = (к: "chips" | "tickets" | "hearts") => (надбавка && надбавка[к] > 0 ? н[к] - надбавка[к] : undefined);
    if (н.chips > 0) список.push({ имя: "фишки", n: н.chips, база: база("chips") });
    if (н.tickets > 0) список.push({ имя: "билеты", n: н.tickets, база: база("tickets") });
    if (н.hearts > 0) список.push({ имя: "хэпэшки", n: н.hearts, база: база("hearts") });
    const новые = список.map((х, i) => ({ id: ++счётПлавающих.current, ...х, смещение: (i - (список.length - 1) / 2) * S(190) }));
    setПлавающие((п) => [...п, ...новые]);
    // Если несколько наград — показываем с задержкой 0.5с между ними
    новые.forEach((н, i) => {
      setTimeout(() => setПлавающие((п) => п.filter((х) => х.id !== н.id)), 1800 + i * 500);
    });
  };

  const показатьЭффект = (э: Эффект, секунд: number) => {
    setЭффект(э);
    setTimeout(() => setЭффект(null), секунд * 1000);
  };

  /** Анимация: барабаны мелькают и по очереди останавливаются на итоговых символах.
   *  жив() — «нужна ли ещё анимация». Если автоспин остановили, анимация мгновенно
   *  завершается, а не висит в таймерах: иначе цикл автоспина не может закончиться. */
  const анимировать = (итог: string[], жив: () => boolean = () => true, только?: number) =>
    new Promise<void>((готово) => {
      // только — крутится один барабан («Второй шанс»), остальные стоят
      const остановлен = [0, 1, 2].map((i) => только !== undefined && i !== только);
      let таймер: ReturnType<typeof setInterval> | undefined;
      let закрыто = false;
      const закончить = () => {
        if (закрыто) return;
        закрыто = true;
        clearInterval(таймер);
        setКрутятся([false, false, false]);
        setБарабаны(() => итог);
        готово();
      };
      setКрутятся(остановлен.map((x) => !x));
      таймер = setInterval(() => {
        if (!жив()) { закончить(); return; }
        хаптикВыбор(); // тик на каждый кадр прокрутки
        setБарабаны(() => итог.map((с, i) => (остановлен[i] ? с : случайныйId())));
        setСоседи((п) => п.map((с, i) => (остановлен[i] ? с : ([случайныйId(), случайныйId()] as [string, string]))));
      }, темп(СЛОТ.анимация.сменаКадраМс));
      итог.forEach((_, i) => {
        if (только !== undefined && i !== только) return;
        setTimeout(() => {
          if (закрыто) return;
          if (!жив()) { закончить(); return; }
          остановлен[i] = true;
          хаптик("medium"); // удар при остановке барабана
          setКрутятся((п) => п.map((x, j) => (j === i ? false : x)));
          setБарабаны((п) => п.map((с, j) => (j === i ? итог[i] : с)));
          if (остановлен.every(Boolean)) закончить();
        }, темп(СЛОТ.анимация.остановкаПервогоМс + (только !== undefined ? 0 : i * СЛОТ.анимация.паузаМеждуБарабанамиМс)));
      });
    });


  const крутить = async (платно = false, жив: () => boolean = () => true) => {
    // Все числа берём из ref: иначе во время автоспина замыкание держит старый множитель
    const мн = множительRef.current;
    const фриДоступно = бесплатныеRef.current >= мн;
    const бесплатная = !платно && фриДоступно;
    const ценаСпина = бесплатная ? 0 : СЛОТ.билетовЗаКрутку * мн;
    const билетов = билетыRef.current;
    if (занято.current) return;
    if (заблокированоРеф.current > Date.now()) return; // 💣💣💣 — слот взорван, крутить нельзя
    if (!бесплатная && билетов < ценаСпина) return; // не хватает билетов
    if (бустыRef.current.выбор) { setВыборВидим(true); return; } // сначала выбери карту
    занято.current = true;
    setВыборВидим(false);
    setИдёт(true);
    setСообщение("");
    звук.sfx("спин"); // ← звук начала крутки
    стат("slot_spins");

    const цена = ценаСпина;
    const опыт = уровеньОпытаСлота(опытСлота);
    // при бесплатной крутке множитель можно отключить в config (СЛОТ.бесплатнаяКруткаСМножителем)
    const множВыплаты = бесплатная && !СЛОТ.бесплатнаяКруткаСМножителем ? 1 : мн;
    const бустыДо = бустыRef.current;
    const моды = модыБустов(бустыДо);
    const крутитьРаз = () => крутитьСлот(user.free_spin_level, бесплатная, множВыплаты, user.trash_level ?? 0, сWildВСлоте, опыт.уровень, моды, доляФишек);
    const гарантия = (user.slot_pity ?? 0) >= ОПЫТ_СЛОТА.гарантияСпинов;
    let итог = крутитьРаз();
    for (let i = 0; гарантия && !((итог.награда.hearts ?? 0) > 0) && i < 500; i++) итог = крутитьРаз();
    const бомба = итог.тройка && !!(итог.символТройки ?? итог.символы[0]).бомба;
    // «Копилка»: любая тройка (кроме бомб) разбивает её и отдаёт накопленное (вылетает из карты, не из слота)
    const м = опыт.множитель;
    const изКопилки = итог.тройка && !бомба ? выплатаКопилки(бустыДо) : 0;
    const копилкаИтог = изКопилки > 0 ? Math.max(1, Math.floor(изКопилки * м + Math.random())) : 0;
    итог.награда.hearts = Math.floor((итог.награда.hearts ?? 0) * м + Math.random());
    // Золотой слот: фишки и хэпэшки × (дробь — случайным округлением, в среднем честно).
    // Билеты не умножаются: иначе слот возвращает больше билетов, чем стоит спин, и не кончается.
    const золото = множительСлота();
    const надбавка = { chips: 0, tickets: 0, hearts: 0 };
    if (золото > 1) {
      for (const к of ["chips", "hearts"] as const) {
        const x = итог.награда[к] ?? 0;
        if (x > 0) { const н = Math.floor(x * золото + Math.random()); надбавка[к] = н - x; итог.награда[к] = н; }
      }
    }
    // «Месть торговца»: если игрок сел на процент — торговец забирает долю выигрыша
    итог.награда = послеДолга(итог.награда);
    const былоHeart = (итог.награда.hearts ?? 0) > 0;
    // Карты тратят длительность, кольцо набирает очки; 💣💣💣 сжигает одну карту
    const { новое: бустыПосле, сгорела, взрыв, эвакуатор, утешение } = послеСпина(бустыДо, {
      ставка: мн * СЛОТ.билетовЗаКрутку,
      выигрыш: (итог.пара || итог.тройка) && !бомба,
      пара: итог.пара, тройка: итог.тройка, бомбы: бомба, огней: итог.огней,
      пустой: !итог.пара && !итог.тройка && (итог.огней ?? 0) < 2,
      купленные: купленныеКарты(user.artifacts),
    });
    const выигрыш = (итог.пара || итог.тройка) && !бомба;
    // Что сработало на картах: они вспыхнут на полке, а их хэпэшки вылетят из карты в баланс
    const сКарт = утешение + копилкаИтог;
    const сработали = сработавшие(бустыДо, {
      выигрыш, тройка: итог.тройка, бомбы: бомба, сердца: итог.символКомбо?.id === "heart", какТройка: !!итог.какТройка,
      перекручен: итог.перекручен !== undefined, эвакуатор: !!эвакуатор, утешение, копилка: копилкаИтог, нитро: выигрыш,
    });
    // Бомбы или взрыв «Берсерка» блокируют слот (если не спас «Эвакуатор»)
    const блокировка = (бомба && !эвакуатор) || !!взрыв;
    // Сожжённая карта держится на полке, пока крутятся барабаны, и рассыпается вместе со взрывом
    let отпустить = () => {};
    const послеБарабанов = new Promise<void>((r) => { отпустить = r; });
    for (const id of [сгорела, взрыв?.берсерк, взрыв?.сгорела]) if (id) полка.current?.рассыпать(id, послеБарабанов);
    if (!бустыВБазе) setБустыЛокально(бустыПосле);

    setЗаморозка({ chips: user.chips, tickets: билетов - цена, hearts: user.hearts });
    if (бесплатная && !фриВБазе) setФриЛокально((n) => n - мн); // x3 списывает 3 фриспина

    try {
      await Promise.all([
        // Вся крутка — одна запись в базу: баланс, опыт слота (+1 за потраченный билет),
        // гарантия сердечек и списание фриспинов. База прибавляет к своим значениям.
        change(
          {
            chips: итог.награда.chips,
            tickets: итог.награда.tickets - цена,
            hearts: итог.награда.hearts + сКарт,
            slot_spins: цена,
            ...(былоHeart ? {} : { slot_pity: 1 }),
            ...(бесплатная && фриВБазе ? { free_spins: -мн } : {}),
          },
          {
            ...(былоHeart ? { slot_pity: 0 } : {}),
            ...(бустыВБазе ? { slot_boosts: бустыПосле } : {}),
          },
        ),
        (async () => {
          const ids = итог.символы.map((с) => с.id);
          const п = итог.перекручен;
          if (п === undefined || !итог.доПерекрута) return анимировать(ids, жив);
          // «Второй шанс»: сначала барабаны встают как выпало, карта вспыхивает,
          // и докручивается только тот барабан, который не попал в пару
          await анимировать(ids.map((id, i) => (i === п ? итог.доПерекрута!.id : id)), жив);
          if (!жив()) return анимировать(ids, жив);
          полка.current?.сработали(["reroll"]);
          звук.sfx("карта");
          const id = ++счётПлавающих.current;
          setПлавающие((пл) => [...пл, { id, имя: "билеты" as const, n: 0, смещение: 0, текст: Т.бусты.второйШанс }]);
          setTimeout(() => setПлавающие((пл) => пл.filter((х) => х.id !== id)), 1800);
          await new Promise((r) => setTimeout(r, темп(450)));
          await анимировать(ids, жив, п);
        })(),
      ]);
      отпустить();
      if (надбавка.chips || надбавка.tickets || надбавка.hearts) {
        добавитьВыгоду("golden-slot", надбавка);
        setЗолотойВзрыв({ ключ: Date.now(), сила: итог.тройка ? 2 : 1 });
      }
      if (сработали.length) {
        полка.current?.сработали(сработали.filter((id) => !(id === "reroll" && итог.перекручен !== undefined)), [
          { id: "consolation", имя: "хэпэшки", n: утешение },
          { id: "piggy", имя: "хэпэшки", n: копилкаИтог },
        ]);
        if (сКарт > 0) {
          звук.sfx("бонус"); хаптик("light");
          setВПолёте((n) => n + сКарт);
          setTimeout(() => setВПолёте((n) => Math.max(0, n - сКарт)), 1300);
        }
      }
      // В ленту — только заметные спины: бомбы и выигрыши фишек/хэпэшек (пустые спины не шумят)
      if (бомба || (итог.награда.hearts ?? 0) + сКарт > 0 || (итог.награда.chips ?? 0) > 0) {
        журнал({
          вид: "слот", игра: "slot", ставка: цена, результат: бомба ? "lose" : "win",
          фишки: итог.награда.chips ?? 0, хэпэшки: (итог.награда.hearts ?? 0) + сКарт, билеты: итог.награда.tickets ?? 0,
        });
      }

      // Без колонки slot_spins опыт копится только на телефоне
      if (typeof user.slot_spins !== "number" && цена > 0) setОпытЛокально((о) => о + цена);

      if (взрыв) setСообщение(Т.бусты.взрывБерсерка(взрыв.сгорела && Т.бусты.карты[взрыв.сгорела].название));
      else if (сгорела) setСообщение(Т.бусты.сгорела(Т.бусты.карты[сгорела].название));
      else if (эвакуатор) setСообщение(Т.бусты.эвакуатор);
      else if (копилкаИтог > 0) setСообщение(Т.бусты.копилкаРазбита(копилкаИтог));

      // Три одинаковых → эффекты
      if (бомба) стат("slot_bombs");
      if (блокировка) {
        const до = Date.now() + СЛОТ.блокировкаПослеБомбСекунд * 1000;
        setЗаблокированоДо(до);
        заблокированоРеф.current = до; // автоспин увидит блокировку в этом же цикле
        if (блокВБазе) change({}, { slot_lock_until: new Date(до).toISOString() }).catch((e) => console.warn("slot lock save:", e));
        else try { localStorage.setItem(ключБлока(telegramId), String(до)); } catch {}
        показатьЭффект({ вид: "взрыв" }, СЛОТ.эффектыСекунд.взрыв);
        звук.sfx("взрыв");
        хаптик("heavy"); // мощная вибрация при взрыве
      } else if (бомба) {
        звук.sfx("бонус"); // бомбы увёз «Эвакуатор»
        хаптик("medium");
      } else if (итог.тройка) {
        показатьЭффект({ вид: "конфетти", эмодзи: (итог.символТройки ?? итог.символы[0]).эмодзи, id: (итог.символТройки ?? итог.символы[0]).id }, СЛОТ.эффектыСекунд.конфетти);
        звук.sfx("победа"); // ← звук джекпота
      } else if (итог.награда.chips || итог.награда.tickets || итог.награда.hearts) {
        звук.sfx("бонус"); // ← звук небольшого выигрыша
      }

      if (итог.бесплатнаяКрутка && !бомба) {
        if (фриВБазе) change({ free_spins: 1 }).catch((e) => console.warn("free spin save:", e));
        else setФриЛокально((n) => n + 1);
        // Показать надпись FREE SPIN
        const id = ++счётПлавающих.current;
        setПлавающие((п) => [...п, { id, имя: "билеты" as const, n: 0, смещение: 0, текст: "FREE SPIN" }]);
        setTimeout(() => setПлавающие((п) => п.filter((х) => х.id !== id)), 1800);
      }
      показатьНаграду(итог.награда, надбавка);
    } catch (er: any) {
      if (бесплатная && !фриВБазе) setФриЛокально((n) => n + мн); // возвращаем столько же фриспинов (в базе — откатится само)
      if (!бустыВБазе) setБустыЛокально(бустыДо);
      setСообщение(Т.слот.ошибкаСохранения(er.message));
      setКрутятся([false, false, false]);
      звук.sfx("ошибка");
    } finally {
      отпустить();
      setЗаморозка(null);
      setИдёт(false);
      занято.current = false;
      // Кольцо заполнилось — даём ему вспыхнуть и показываем карты
      if (бустыRef.current.выбор) setTimeout(() => setВыборВидим(true), 650);
      else setВыборВидим(true);
    }
  };

  /** Сохранить кольцо и карты (в базу или в память телефона). */
  const сохранитьБусты = (новое: СостояниеБустов) => {
    if (бустыВБазе) change({}, { slot_boosts: новое }).catch((e) => setСообщение(Т.слот.ошибкаСохранения(e.message)));
    else setБустыЛокально(новое);
  };
  const взять = (id: ИдБуста, заменить?: number) => {
    const выброшена = заменить !== undefined ? бустыRef.current.активные[заменить]?.id : undefined;
    if (выброшена && выброшена !== id) полка.current?.рассыпать(выброшена);
    сохранитьБусты(взятьКарту(бустыRef.current, id, заменить));
    if (БУСТЫ[id].спинов) {
      setПриземлилась(id);
      setTimeout(() => setПриземлилась(null), 600);
    }
  };

  крутитьRef.current = крутить;

  const [автоВкл, setАвтоВкл] = useState(false);
  const множительRef = useRef(множитель);
  множительRef.current = множитель;
  const билетыRef = useRef(user.tickets);
  билетыRef.current = user.tickets;
  const бесплатныеRef = useRef(бесплатныеКрутки);
  бесплатныеRef.current = бесплатныеКрутки;
  const темп = (мс: number) => (автоспинRef.current ? мс / 2 : мс);

  const остановитьАвто = () => {
    прогонRef.current++; // обнуляем номер прогона: ни один запущенный цикл больше не крутит
    автоспинRef.current = false;
    setАвтоспин(false);
    setАвтоВкл(false); // автоспин не остаётся «включённым» — обычная крутка снова работает как обычно
  };

  const запуститьАвто = async () => {
    const мн0 = множительRef.current;
    const естьФри = бесплатныеRef.current >= мн0;
    const естьБилеты = билетыRef.current >= СЛОТ.билетовЗаКрутку * мн0;
    if (автоспинRef.current || !(естьФри || естьБилеты)) return;
    if (заблокированоРеф.current > Date.now()) return; // слот взорван — автоспин не запускаем
    автоспинRef.current = true;
    setАвтоспин(true);
    setАвтоВкл(true);
    // Свой номер прогона: если циклов случайно окажется два, работать будет только последний
    const мойПрогон = ++прогонRef.current;
    const жив = () => мойПрогон === прогонRef.current;
    while (автоспинRef.current && жив()) {
      // 💣💣💣 взорвали слот: автоспин гасим, на затемнённом экране крутить нечего
      if (заблокированоРеф.current > Date.now()) { остановитьАвто(); break; }
      // Фриспины крутим, только если их хватает на выбранный множитель, иначе платим билетами
      const мн = множительRef.current;
      const фри = бесплатныеRef.current >= мн;
      if (!фри && билетыRef.current < СЛОТ.билетовЗаКрутку * мн) break;
      await крутитьRef.current?.(!фри, жив);
      if (!жив()) break; // остановили во время крутки — выходим сразу, не дожидаясь паузы
      // Кольцо заполнилось — ждём, пока игрок выберет карту, потом крутим дальше
      while (бустыRef.current.выбор && жив()) await new Promise((r) => setTimeout(r, 250));
      if (!жив()) break;
      await new Promise((r) => setTimeout(r, темп(400)));
    }
    // Цикл закончился сам (например, кончились билеты): гасим только «крутится»,
    // переключатель Auto остаётся включённым — как и было раньше.
    if (жив()) {
      автоспинRef.current = false;
      setАвтоспин(false);
    }
  };

  // Автоспин живёт только пока экран открыт и вкладка видна.
  // Раньше после сворачивания/ухода с экрана цикл продолжал работать в фоне и «накручивал» баланс.
  useEffect(() => {
    const приСкрытии = () => {
      if (document.visibilityState !== "visible") { прогонRef.current++; автоспинRef.current = false; setАвтоспин(false); setАвтоВкл(false); }
    };
    document.addEventListener("visibilitychange", приСкрытии);
    window.addEventListener("pagehide", приСкрытии);
    return () => {
      document.removeEventListener("visibilitychange", приСкрытии);
      window.removeEventListener("pagehide", приСкрытии);
      // Уход с экрана: гасим цикл, чтобы он не крутил за спиной игрока
      прогонRef.current++;
      автоспинRef.current = false;
    };
  }, []);

  const переключитьАвто = () => {
    if (автоспинRef.current || автоВкл) {
      остановитьАвто(); // выключаем
    } else {
      setАвтоВкл(true); // включаем заранее: дальше спин-кнопка сама запустит автоспин
    }
  };

  const нажатиеКнопки = () => {
    хаптик("light");
    if (автоспинRef.current) {
      остановитьАвто();
      return;
    }
    if (бусты.выбор) { setВыборВидим(true); return; } // сначала выбери карту
    if (автоВкл) {
      запуститьАвто();
      return;
    }
    if (можноКрутить) крутить();
    else if (!идёт) звук.sfx("ошибка");
  };

  // Символы, которые уже кем-то заменены (🧰 вместо 🪙 и т. д.), из таблицы прячем —
  // иначе в списке наград висели бы две картинки с одинаковым призом
  const уровеньСлотаСейчас = уровеньОпытаСлота(опытСлота).уровень;
  const заменённыеСейчас = new Set(
    СИМВОЛЫ_СЛОТА.filter((с) => с.заменяет && (с.открытьНаУровне ?? 1) <= уровеньСлотаСейчас).map((с) => с.заменяет as string)
  );

  const подписьКнопки = автоспин || идёт ? (
    Т.слот.кнопка.крутится
  ) : заблокирован ? (
    Т.слот.кнопка.блок(минСек(осталосьБлок))
  ) : бесплатная ? (
    Т.слот.кнопка.бесплатная(бесплатныеКрутки)
  ) : (
    <>
      {Т.слот.кнопка.крутить} • {ставка}
      <Иконка имя="билеты" размер={S(32)} className="brightness-0 invert" />
    </>
  );

  const градиентЕсть = естьФайл(ПУТЬ + АССЕТЫ.ui.градиентНиз) === true;
  const высотаГрадиента = S(A.видимаяШирина * 926 / 786); // пропорции slot-gradient.png (786×926)

  const панель = (р: { x: number; y: number; w: number; h: number }) => ({
    position: "absolute" as const, left: X(р.x), top: Y(р.y), width: S(р.w), height: S(р.h), zIndex: 40,
  });
  const пилюля = { display: "flex", alignItems: "center", gap: S(10), height: S(A.баланс.фишкиВысота), padding: `0 ${S(18)}px`, borderRadius: 9999, background: "rgba(0,0,0,0.5)", border: "1px solid rgba(255,255,255,0.1)", fontSize: S(28), fontWeight: 700 } as const;

  return (
    <div>
      {эффект?.вид === "конфетти" && <Конфетти эмодзи={эффект.эмодзи} id={эффект.id} />}
      {эффект?.вид === "взрыв" && <Взрыв />}
      {колесоОткрыто && <КолесоФортуны onЗакрыть={() => setКолесоОткрыто(false)} />}
      {бусты.выбор && выборВидим && !идёт && (
        <BoostDraft
          key={бусты.выбор.карты.join()}
          карты={бусты.выбор.карты}
          состояние={бусты}
          ставка={ставка}
          цель={(место) => полка.current?.место(место) ?? null}
          onВзять={взять}
          onПропуск={() => {
            сохранитьБусты(пропустить(бустыRef.current));
            // «Месть торговца»: пропуск карты идёт в задание залога
            const прогресс = добавитьПрогресс(user, "sk", 1);
            if (прогресс) change({}, прогресс).catch(() => {});
          }}
        />
      )}

      {/* ================= АВТОМАТ ================= */}
      <div ref={обёртка} className="relative mx-auto max-w-[520px] select-none overflow-hidden" style={{ marginTop: -S(30) }}>
        {/* Экран автомата (фон) */}
        <div style={{ position: "absolute", left: X(A.экран.x), top: Y(A.экран.y), width: S(A.экран.w), height: S(A.экран.h), zIndex: 5 }}>
          <Картинка путь={ПУТЬ + АССЕТЫ.ui.экранАвтомата} fallback={<div className="h-full w-full rounded-2xl bg-black" />} className="h-full w-full" />
        </div>

        {/* Барабаны */}
        <div style={{ position: "absolute", left: X(A.экран.x), top: Y(A.экран.y), width: S(A.экран.w), height: S(A.экран.h), zIndex: 10, overflow: "hidden" }}>
          <SlotReels символы={барабаны} соседи={соседи} крутятся={крутятся} e={e} />
        </div>

        {/* Золотой слот: тёплый ореол за автоматом */}
        {золотой && <div className="golden-halo pointer-events-none" style={{ position: "absolute", left: X(0) - S(60), top: -S(40), width: S(A.ширинаКорпуса + 120), height: S(A.высотаСцены * 0.75), zIndex: 1 }} />}

        {/* Корпус автомата (в Золотой слот — золотой ассет, а пока его нет — золотая тонировка) */}
        <Картинка
          путь={корпус.путь}
          fallback={<div className="absolute inset-x-2 top-2 rounded-[32px] border border-white/10 bg-[#181920]" style={{ height: S(A.высотаСцены), zIndex: 20 }} />}
          className={`pointer-events-none ${золотой && !корпус.золото ? "golden-tint" : ""}`}
          style={{ position: "absolute", left: X(0), top: 0, width: S(A.ширинаКорпуса), maxWidth: "none", zIndex: 20 }}
        />
        {/* Золотой блик, пробегающий по корпусу */}
        {золотой && (
          <div className="golden-shine-mask pointer-events-none" style={{ position: "absolute", left: X(0), top: 0, width: S(A.ширинаКорпуса), height: S(A.ширинаКорпуса * 1552 / 888), zIndex: 21, WebkitMaskImage: `url(/${ПУТЬ + АССЕТЫ.ui.автомат})`, maskImage: `url(/${ПУТЬ + АССЕТЫ.ui.автомат})` }}>
            <div className="golden-shine" />
          </div>
        )}
        {/* Золотой слот: «чёлка» сверху экрана автомата */}
        {золотой && (
          <div className="golden-notch pointer-events-none" style={{ position: "absolute", left: X(A.экран.x + A.экран.w / 2), top: Y(A.экран.y) - S(2), zIndex: 34, transform: "translateX(-50%)", fontSize: S(28), height: S(42), padding: `0 ${S(30)}px`, borderRadius: `0 0 ${S(22)}px ${S(22)}px` }}>
            {Т.ивенты.множитель(множительСлота())}
          </div>
        )}
        {/* Тёплый свет на барабанах */}
        {золотой && <div className="golden-screen pointer-events-none" style={{ position: "absolute", left: X(A.экран.x), top: Y(A.экран.y), width: S(A.экран.w), height: S(A.экран.h), zIndex: 31, borderRadius: S(30) }} />}

        {/* Блик на стекле */}
        <div style={{ position: "absolute", left: X(A.экран.x), top: Y(A.экран.y), width: S(472), height: S(A.экран.h), zIndex: 30, pointerEvents: "none" }}>
          <Картинка путь={ПУТЬ + АССЕТЫ.ui.бликЭкрана} fallback={null} className="h-full w-full" />
        </div>

        {/* Тёмная нижняя часть: плавный градиент под экраном и сплошной фон ниже */}
        {градиентЕсть ? (
          <>
            <div style={{ position: "absolute", left: 0, right: 0, top: Y(A.низГрадиентаY), height: высотаГрадиента, zIndex: 25, backgroundImage: `url(/${ПУТЬ + АССЕТЫ.ui.градиентНиз})`, backgroundSize: "100% 100%" }} />
            <div style={{ position: "absolute", left: 0, right: 0, top: Y(A.низГрадиентаY) + высотаГрадиента - 1, bottom: 0, zIndex: 25, background: "#1B1515" }} />
          </>
        ) : (
          <div style={{ position: "absolute", left: 0, right: 0, top: Y(A.низГрадиентаY), bottom: 0, zIndex: 25, background: `linear-gradient(rgba(27,21,21,0), #1B1515 ${S(300)}px)` }} />
        )}

        {/* Кольцо бустов вокруг экрана */}
        <div style={{ position: "absolute", left: X(A.экран.x) - S(10), top: Y(A.экран.y) - S(10), zIndex: 32, pointerEvents: "none" }}>
          <BoostRing
            доля={бусты.выбор ? 1 : бусты.кольцо / КОЛЬЦО_БУСТОВ.очковНаКольцо}
            полное={!!бусты.выбор}
            ширина={S(A.экран.w + 20)}
            высота={S(A.экран.h + 20)}
            радиус={S(40)}
            толщина={Math.max(3, S(9))}
            делений={КОЛЬЦО_БУСТОВ.очковНаКольцо / 2}
          />
        </div>

        {/* Блокировка после бомб: сажа на экране и таймер */}
        {заблокирован && (
          <div
            className="flex items-center justify-center text-center font-bold text-orange-300"
            style={{ position: "absolute", left: X(A.экран.x), top: Y(A.экран.y), width: S(A.экран.w), height: S(A.экран.h), zIndex: 35, fontSize: S(34), background: "radial-gradient(circle at center, rgba(0,0,0,0.88) 0%, rgba(40,20,0,0.7) 60%, rgba(0,0,0,0.35) 100%)", borderRadius: S(30) }}
          >
            {Т.слот.закоптился(минСек(осталосьБлок))}
          </div>
        )}

        {/* Панели «Лидеры» и «Колесо»: иконка наполовину выступает за верхнюю границу ячейки */}
        {([
          { ключ: "лидеры", иконка: "лидерборд" as const, текст: Т.главная.лидеры },
          { ключ: "колесо", иконка: "колесо" as const, текст: Т.главная.колесо },
        ]).map((п) => {
          const содержимое = (
            <>
              <div style={{ position: "absolute", left: "50%", top: -S(46), transform: "translateX(-50%)", filter: "drop-shadow(0 0 8px rgba(255, 123, 0, 0.5))" }}>
                <Иконка имя={п.иконка} размер={S(92)} />
              </div>
              {п.ключ === "лидеры" && входящиеДуэли > 0 && (
                <span className="duel-badge" style={{ top: -S(42), left: -S(7), minWidth: S(38), height: S(38), fontSize: S(24) }}>
                  {входящиеДуэли}
                </span>
              )}
              <span style={{ fontSize: S(24), marginBottom: S(16) }} className="font-semibold text-white/90">{п.текст}</span>
            </>
          );
          const класс = "flex flex-col items-center justify-end rounded-2xl border border-white/20 bg-white/10 backdrop-blur-sm active:brightness-125";
          return п.ключ === "лидеры" ? (
            <Link key={п.ключ} to="/leaderboard" style={панель(A.панели.лидеры)} className={класс}>{содержимое}</Link>
          ) : (
            <button key={п.ключ} onClick={() => { звук.sfx("клик"); setКолесоОткрыто(true); }} style={панель(A.панели.колесо)} className={класс}>{содержимое}</button>
          );
        })}

        {/* Баланс: хэпэшки крупно, фишки и билеты — «таблетками» */}
        <div style={{ position: "absolute", left: X(A.баланс.центрX - 220), width: S(440), top: Y(A.баланс.сердцеY), zIndex: 40 }} className="flex flex-col items-center">
          <div className="flex items-center justify-center" style={{ height: S(A.баланс.сердцеВысота), gap: S(22) }}>
            <Иконка имя="хэпэшки" размер={S(92)} />
            <span data-balance="хэпэшки" style={{ fontSize: S(70), lineHeight: 1 }} className="inline-block font-bold text-white">{сокращённо(хэпэшкиНаЭкране)}</span>
          </div>
          <div className="flex items-center" style={{ marginTop: S(A.баланс.фишкиY - A.баланс.сердцеY - A.баланс.сердцеВысота), gap: S(20) }}>
            <div style={пилюля}><Иконка имя="фишки" размер={S(34)} />{сокращённо(баланс.chips)}</div>
            <div style={пилюля}><Иконка имя="билеты" размер={S(34)} />{сокращённо(баланс.tickets)}</div>
          </div>
        </div>

        <div style={{ position: "absolute", left: X(A.панели.лидеры.x), width: S(A.панели.колесо.x + A.панели.колесо.w - A.панели.лидеры.x), top: Y(A.панели.лидеры.y + A.панели.лидеры.h + 13), height: S(22), zIndex: 41 }}>
          <SlotXpBar спинов={опытСлота} активна={идёт} />
        </div>

        {/* Всплывающие награды (+N и значок) над экраном */}
        {плавающие.map((п) => (
          <div key={п.id} className="pointer-events-none" style={{ position: "absolute", left: X(A.экран.x + A.экран.w / 2) + п.смещение, top: Y(A.экран.y + A.экран.h / 2), zIndex: 45, transform: "translate(-50%, -50%)" }}>
            <div className="reward-pop flex items-center gap-1 whitespace-nowrap font-extrabold text-white" style={{ fontSize: S(66), textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>
              {п.текст ? (
                <span className="block text-brand-yellow drop-shadow-lg" style={{ marginTop: "3.6em" }}>{п.текст}</span>
              ) : п.база !== undefined ? (
                <>
                  <ЗолотоеЧисло база={п.база} итог={п.n} />
                  <Иконка имя={п.имя} размер={S(78)} />
                </>
              ) : (
                <>
                  {Т.общее.плюс(сокращённо(п.n))}
                  <Иконка имя={п.имя} размер={S(78)} />
                </>
              )}
            </div>
          </div>
        ))}

        {/* Золотой взрыв монет из экрана на выигрыше */}
        {золотойВзрыв && (
          <div className="pointer-events-none" style={{ position: "absolute", left: X(A.экран.x + A.экран.w / 2), top: Y(A.экран.y + A.экран.h / 2), zIndex: 44 }}>
            <ЗолотойВзрыв key={золотойВзрыв.ключ} сила={золотойВзрыв.сила} размер={S(40)} />
          </div>
        )}

        {/* Активные карты-усилители: выглядывают из-за левого края рядом с кнопкой */}
        <div style={{ position: "absolute", left: 0, top: Y(A.кнопка.y + 6), zIndex: 41 }}>
          <BoostShelf ref={полка} состояние={бусты} ставка={ставка} карта={S(130)} шаг={S(62)} видно={S(120)} приземлилась={приземлилась} />
        </div>

        {/* Кнопка Spin */}
        <div style={{ position: "absolute", left: X(A.кнопка.x), top: Y(A.кнопка.y), zIndex: 40 }}>
          <КнопкаСпин e={e} золото={золотой} подпись={подписьКнопки} приглушена={!можноКрутить && !идёт} залипла={автоспин} onНажатие={нажатиеКнопки} />
        </div>
        <div style={{ position: "absolute", left: X(A.автоКнопка.x), top: Y(A.автоКнопка.y), zIndex: 40 }}>
          <КнопкаАвто e={e} золото={золотой} вкл={автоВкл} onНажатие={переключитьАвто} />
        </div>

        {/* Место под экран и кнопку */}
        <div style={{ height: S(A.высотаСцены) }} />

        {/* ===== Ниже кнопки: награда (множитель), подсказки, таблица ===== */}
        <div className="relative z-40 px-4 pb-2">
          <p className="mb-2 text-center text-xs text-white/70">{Т.слот.наградаМножитель}</p>
          <div className="grid grid-cols-4 gap-2">
            {СЛОТ.множителиСтавки.filter((м, i, все) => м < СЛОТ.открытиеСтавок.сМножителя || ставкаОткрыта(м) || ставкаОткрыта(все[i - 1])).map((м) => {
              const открыта = ставкаОткрыта(м);
              return (
                <button
                  key={м}
                  onClick={() => { if (открыта) { хаптикВыбор(); setМножитель(м); } else звук.sfx("ошибка"); }}
                  disabled={заблокирован}
                  className={`btn !rounded-xl !px-0 !py-2.5 ${м === множитель ? "btn-choice-on" : "btn-choice"} ${!открыта ? "opacity-45" : ""} ${открыта && м === совет && м !== множитель && м >= СЛОТ.открытиеСтавок.сМножителя ? "stake-hint" : ""}`}
                >
                  {открыта ? `x${м}` : (
                    <span className="flex flex-col items-center leading-none">
                      <span>🔒 x{м}</span>
                      <span className="mt-0.5 flex items-center gap-0.5 text-[9px] font-semibold text-white/60">{Т.слот.ставкаЗакрыта(порогСтавки(м))}<Иконка имя="билеты" размер={11} /></span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {!сообщение && (
            <p className="mt-2 text-center text-[11px] text-white/55">
              {совет > множитель && совет >= СЛОТ.открытиеСтавок.сМножителя
                ? Т.слот.совет(совет, спиновХватит(совет))
                : isFinite(спиновХватит(множитель)) ? Т.слот.хватит(спиновХватит(множитель)) : Т.слот.хватитМного}
            </p>
          )}
          {бесплатныеКрутки > 0 && !сообщение && (
            <p className="mt-2 text-center text-xs text-emerald-300">{Т.слот.фриспины(бесплатныеКрутки, множитель)}</p>
          )}
          {сообщение && <p className="mt-2 text-center text-xs text-red-300">{сообщение}</p>}

          {/* Таблица наград — строится из config.ts автоматически, значения умножаются на выбранный множитель */}
          <details className="mt-4 rounded-2xl border border-white/10 bg-black/30 p-3 text-sm">
            <summary className="cursor-pointer text-xs font-semibold text-white/80">{Т.слот.таблица.заголовок}</summary>
            <div className="mt-3 flex flex-col gap-2.5">
              {СИМВОЛЫ_СЛОТА.filter(с => !с.мусор && !заменённыеСейчас.has(с.id)).map((с) => {
                const закрыт = (с.открытьНаУровне ?? 1) > уровеньОпытаСлота(опытСлота).уровень;
                return (
                <div key={с.id}>
                {закрыт && <div className="mb-1 text-[11px] font-semibold text-amber-300">Разблокируется на {с.открытьНаУровне} уровень слота</div>}
                <div className={`flex items-center justify-between gap-2 ${закрыт ? "opacity-40" : ""}`}>
                  <div className="flex gap-1">{[0, 1, 2].map((k) => <Символ key={k} id={с.id} эм={с.эмодзи} />)}</div>
                  {с.бомба ? (
                    <span className="flex items-center gap-2 text-sm font-bold">{Т.слот.таблица.бан(СЛОТ.блокировкаПослеБомбСекунд)} <Символ id={с.id} эм={с.эмодзи} /></span>
                  ) : с.огонёк ? (
                    <span className="text-right text-sm font-bold text-orange-300">{Т.слот.огонёкВТаблицеПолное}</span>
                  ) : (
                    <ВыплатаСтрока н={с.за3} м={эфМножитель} e={e} д={доляФишек} />
                  )}
                </div>
                </div>
                );
              })}
              {сWildВСлоте && (
                <div className="flex items-center justify-between gap-2">
                  <Символ id={СИМВОЛ_WILD.id} эм={СИМВОЛ_WILD.эмодзи} />
                  <span className="text-right text-xs font-bold text-amber-300">{Т.слот.таблица.wild}</span>
                </div>
              )}
              <div className="my-1 border-t border-white/10" />
              {СИМВОЛЫ_СЛОТА.filter((с) => !с.мусор && (с.за2.фишки || с.за2.билеты || с.за2.хэпэшки)).map((с) => (
                <div key={"2" + с.id} className={`flex items-center justify-between gap-2 opacity-70 ${(с.открытьНаУровне ?? 1) > уровеньОпытаСлота(опытСлота).уровень ? "!opacity-40" : ""}`}>
                  <div className="flex gap-1">{[0, 1].map((k) => <Символ key={k} id={с.id} эм={с.эмодзи} />)}</div>
                  <ВыплатаСтрока н={с.за2} м={эфМножитель} e={e} д={доляФишек} />
                </div>
              ))}
              {СИМВОЛЫ_СЛОТА.filter((с) => с.огонёк).map((с) => (
                <div key={"2" + с.id} className="flex items-center justify-between gap-2 opacity-70">
                  <div className="flex gap-1">{[0, 1].map((k) => <Символ key={k} id={с.id} эм={с.эмодзи} />)}</div>
                  <span className="text-right text-sm font-bold text-orange-300">{Т.слот.огонёкВТаблице(КОЛЬЦО_БУСТОВ.заДваОгонька)}</span>
                </div>
              ))}
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}

// Маленькая картинка символа для таблицы наград
function Символ({ id, эм }: { id: string; эм: string }) {
  return (
    <span className="inline-flex h-8 w-8 items-center justify-center text-2xl">
      <Картинка путь={путьКартинкиСимвола(id)} fallback={<span>{эм}</span>} className="h-full w-full object-contain" />
    </span>
  );
}
