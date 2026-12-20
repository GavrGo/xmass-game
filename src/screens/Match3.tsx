import { ИконкаЧерепа } from "../components/Skull";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Т } from "../texts";
import Эм from "../components/Emoji";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { стат } from "../lib/stats";
import { звук } from "../lib/sound";
import { useNoSwipes } from "../lib/useNoSwipes";
import { useUser } from "../store/UserContext";
import { послеДолга } from "../lib/merchant"; // «Месть торговца»: доля с выигрыша, если игрок на проценте
import { бонусЗарплатыПроц } from "../game/effects";
import { useMastery, сБонусом } from "../lib/useMastery";
import { спиральныйПереход } from "../lib/spiralTransition";
import { ТРИ_В_РЯД as К } from "../config";
import { getGlobalRecord, Рекорд } from "../api/users";
import { глобальныйРекорд } from "../game/records";
import ВспышкиCanvas, { Вспышка } from "../components/FlashesCanvas";
import ПолосаОчков from "../components/MatchProgress";
import GameMenu from "../components/GameMenu";
import GameResult from "../components/GameResult";
import LevelBanner from "../components/LevelBanner";
import { навыкиИгры, открытыеНавыки } from "../game/skills";
import { createPortal } from "react-dom";
import { ПЛЮС_НАВЫКИ } from "../config";
import {
  КОЛ, СТР, Поле, соседи, поменять, найтиСерии, разрушения, упасть, естьХод, начальноеПоле, перемешатьПоле,
  очкиЗаШаг, цельЭтапа, ходовЭтапа, наградаЭтапа, ТЕКСТ_ЭФФЕКТА, поставитьЧерепа, тикЧерепов, черепаРядом,
} from "../game/match3";
import { ПРОКЛЯТЫЕ } from "../config";
import { бонусКостей } from "../lib/dice";
import { проклятаяПартия, очкиЗаПартию, прибавкаОчков, колонкаРекорда, нетКолонки } from "../lib/curses";
import { ПлашкаПроклятья, строкаПроклятья } from "../components/CursedTag";
import { журнал, партияИдёт, партияКончилась } from "../lib/activity";
import { useУходы } from "../lib/useLeaves";

type Фаза = "menu" | "playing" | "over";

interface Итог {
  база: number;
  причина: "ходы" | "выход";
  пройдено: number;
  фишек: number;
  личный: number;
  глобальный: Рекорд | null | "ошибка" | undefined;
  очкиПроклятий: number; // проклятый 3 в ряд: очки 💚 Живучести за этапы
}

// Лёгкое покачивание иконки в покое (у каждой свой ритм)
const idle = (id: number) => ({
  animation: "idle-sway 3s ease-in-out infinite",
  animationDuration: `${(2.8 + (id % 5) * 0.25).toFixed(2)}s`,
  animationDelay: `-${((id * 0.37) % 3).toFixed(2)}s`,
});

const пауза = (мс: number) => new Promise<void>((r) => setTimeout(r, мс));
const кадр = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

export default function Match3() {
  const { user, change } = useUser();
  const { бонус, мастерство, начатьЗабег, шкала, начислить: начислитьМастерство, результат, потолок } = useMastery("match3");
  const navigate = useNavigate();
  const [проклято] = useState(() => проклятаяПартия("match3")); // черепа на поле, режим выбирают над списком игр
  const колонка = колонкаРекорда("match3", "best_match3", проклято); // у проклятой — свой рекорд
  // в проклятой партии навыки не работают (ни больших взрывов, ни копилки, ни тактики)
  const открытые = new Set(проклято ? [] : открытыеНавыки("match3", мастерство.уровень).map((н) => н.id));
  useNoSwipes(); // игра управляется только тапами

  const [фаза, setФаза] = useState<Фаза>("menu");
  const [поле, setПоле] = useState<Поле>([]);
  const [новые, setНовые] = useState<Set<number>>(new Set());
  const [удаляются, setУдаляются] = useState<Set<number>>(new Set());
  const [выбранная, setВыбранная] = useState<number | null>(null);
  const [этап, setЭтап] = useState(1);
  const [очки, setОчки] = useState(0);
  const [цель, setЦель] = useState(0);
  const [ходы, setХоды] = useState(0);
  const [тост, setТост] = useState("");
  const [вспышки, setВспышки] = useState<Вспышка[]>([]);
  const счётВспышек = useRef(0);
  const [фото, setФото] = useState<Record<string, boolean>>({});
  const [готово, setГотово] = useState(false);
  const [итог, setИтог] = useState<Итог | null>(null);
  const [импульс, setИмпульс] = useState(0);
  const [попап, setПопап] = useState<{ id: number; текст: string } | null>(null);
  const [баннер, setБаннер] = useState<{ id: number; текст: string } | null>(null);
  const баннерСчёт = useRef(0);
  const летRef = useRef<HTMLDivElement>(null);
  const полеWrapRef = useRef<HTMLDivElement>(null);
  const [полеВт, setПолеВт] = useState(0);
  useLayoutEffect(() => {
    const el = полеWrapRef.current;
    if (!el) return;
    const пересчитать = () => setПолеВт(Math.floor(Math.min(el.clientWidth, (el.clientHeight * КОЛ) / СТР)));
    пересчитать();
    const наблюдатель = new ResizeObserver(пересчитать);
    наблюдатель.observe(el);
    return () => наблюдатель.disconnect();
  }, []);
  const полосаRef = useRef<HTMLDivElement>(null);
  const визРef = useRef(0);
  const визТокен = useRef(0);
  const попапСчёт = useRef(0);

  const доскаRef = useRef<HTMLDivElement>(null);
  const полеRef = useRef<Поле>([]);
  const очкиRef = useRef(0);
  const ходыRef = useRef(0);
  const цельRef = useRef(0);
  const переносRef = useRef(0);
  const тактикRef = useRef(0);
  const этапRef = useRef(1);
  const занято = useRef(false);
  const сессия = useRef({ пройдено: 0, фишек: 0, сырых: 0, чистых: 0, проклятых: 0 }); // чистых — доход партии для мягкого потолка
  const таймерТоста = useRef<ReturnType<typeof setTimeout>>();
  const свежее = useRef({ user, change });
  свежее.current = { user, change };

  // ---------- Антифрод: таймер хода и уходы из партии ----------
  const уходы = useУходы("match3");
  const дедлайн = useRef(0);
  const [секНаХод, setСекНаХод] = useState(0);
  const сброситьТаймерХода = () => {
    if (!К.секундНаХод) return;
    дедлайн.current = Date.now() + К.секундНаХод * 1000;
    setСекНаХод(К.секундНаХод);
  };

  // Проверяем, какие картинки из public/match3/ есть (для остальных рисуем эмодзи)
  useEffect(() => {
    let жив = true;
    Promise.all(
      К.символы.map(
        (с) =>
          new Promise<[string, boolean]>((ok) => {
            const img = new Image();
            img.onload = () => ok([с.id, true]);
            img.onerror = () => ok([с.id, false]);
            img.src = К.папка + с.файл;
          })
      )
    ).then((рез) => {
      if (!жив) return;
      setФото(Object.fromEntries(рез));
      setГотово(true);
    });
    return () => { жив = false; };
  }, []);

  const показатьТост = (текст: string) => {
    setТост(текст);
    clearTimeout(таймерТоста.current);
    таймерТоста.current = setTimeout(() => setТост(""), 1400);
  };

  /** Яркая вспышка в центре взрыва (4 в ряд). */
  const добавитьВспышку = (центр: number) => {
    const id = ++счётВспышек.current;
    const r = Math.floor(центр / КОЛ), c = центр % КОЛ;
    setВспышки((в) => [...в, { id, x: (c + 0.5) / КОЛ, y: (r + 0.5) / СТР, радиус: (К.радиусВзрыва + 1.4) / КОЛ, старт: performance.now() }]);
    setTimeout(() => setВспышки((в) => в.filter((x) => x.id !== id)), 700);
  };

  const показатьБаннер = (текст: string) => {
    const id = ++баннерСчёт.current;
    setБаннер({ id, текст });
    setTimeout(() => setБаннер((б) => (б?.id === id ? null : б)), 1700);
  };

  /** Новый этап (n = 1, 2, 3 ...). */
  const начатьЭтап = (n: number) => {
    этапRef.current = n; setЭтап(n);
    цельRef.current = цельЭтапа(n); setЦель(цельRef.current);
    ходыRef.current = ходовЭтапа(n); setХоды(ходыRef.current);
    очкиRef.current = переносRef.current; переносRef.current = 0; тактикRef.current = открытые.has("tacticPlus") ? 2 : 1; визРef.current = очкиRef.current; визТокен.current++; setОчки(очкиRef.current);
    const п = проклято ? поставитьЧерепа(начальноеПоле(), n) : начальноеПоле();
    полеRef.current = п; setПоле(п);
    setНовые(new Set()); setУдаляются(new Set()); setВыбранная(null);
    начатьЗабег();
    setФаза("playing");
    сброситьТаймерХода();
  };

  const старт = () => {
    стат("plays_match3");
    сессия.current = { пройдено: 0, фишек: 0, сырых: 0, чистых: 0, проклятых: 0 };
    setИтог(null);
    уходы.начать();
    начатьЭтап(1);
  };

  const показатьПопап = (текст: string) => {
    const id = ++попапСчёт.current;
    setПопап({ id, текст });
    const вспышкаId = ++счётВспышек.current;
    setВспышки((в) => [...в, { id: вспышкаId, x: 0.5, y: 0.5, радиус: 0.9, старт: performance.now() }]);
    setTimeout(() => setВспышки((в) => в.filter((x) => x.id !== вспышкаId)), 700);
    setTimeout(() => setПопап((п) => (п?.id === id ? null : п)), 1700);
  };

  const прибавитьВизуально = (сумма: number) => {
    визРef.current += сумма;
    setОчки(Math.round(визРef.current));
    setИмпульс((н) => н + 1);
  };

  const улететь = (индексы: Set<number>, п: Поле, очкиБатча: number) => {
    const доска = доскаRef.current, слой = летRef.current, цель = полосаRef.current;
    const части = [...индексы].filter((i) => п[i]);
    const токен = визТокен.current;
    if (!доска || !слой || !цель || !части.length) {
      прибавитьВизуально(очкиБатча);
      return;
    }
    const р = доска.getBoundingClientRect(), ц = цель.getBoundingClientRect();
    const шагX = р.width / КОЛ, шагY = р.height / СТР;
    const заполнено = Math.min(1, визРef.current / цельRef.current);
    const tx = ц.left + ц.width * заполнено, ty = ц.top + ц.height / 2;
    const доляОчков = очкиБатча / части.length;
    части.forEach((i, n) => {
      const размер = Math.min(шагX, шагY) * 0.7;
      const x0 = р.left + (i % КОЛ) * шагX + (шагX - размер) / 2;
      const y0 = р.top + Math.floor(i / КОЛ) * шагY + (шагY - размер) / 2;
      // фишка сгорает на месте (класс m3-burn), к полосе прогресса летит её уголёк, вокруг — искры
      const cx = x0 + размер / 2, cy = y0 + размер / 2;
      for (let k = 0; k < К.испепеление.искр; k++) {
        const ис = document.createElement("div");
        const r = 2 + Math.random() * 3;
        const пепел = k % 3 === 2;
        ис.style.cssText = `position:absolute;left:${cx - r}px;top:${cy - r}px;width:${r * 2}px;height:${r * 2}px;border-radius:50%;pointer-events:none;will-change:transform,opacity;` +
          (пепел ? "background:#3a2a26;" : `background:${Math.random() < 0.5 ? "#ffd27a" : "#ff7a1a"};box-shadow:0 0 6px 2px rgba(255,120,30,.8);`);
        слой.appendChild(ис);
        const ugol = Math.random() * Math.PI * 2, dist = размер * (0.25 + Math.random() * 0.45);
        const sx = Math.cos(ugol) * dist, sy = Math.sin(ugol) * dist * 0.6 - размер * (0.35 + Math.random() * 0.6);
        ис.animate(
          [
            { transform: "translate(0,0) scale(1)", opacity: 1 },
            { transform: `translate(${sx}px,${sy}px) scale(${пепел ? 0.8 : 0.3})`, opacity: 0 },
          ],
          { duration: К.испепеление.мс * (1.2 + Math.random()), delay: n * 20 + Math.random() * 120, easing: "cubic-bezier(.2,.7,.4,1)", fill: "backwards" }
        ).finished.then(() => ис.remove(), () => ис.remove());
      }
      const el = document.createElement("div");
      const ру = размер * 0.22;
      el.style.cssText = `position:absolute;left:${cx - ру}px;top:${cy - ру}px;width:${ру * 2}px;height:${ру * 2}px;border-radius:50%;pointer-events:none;will-change:transform,opacity;` +
        "background:radial-gradient(circle,#fff6c8 0%,#ffb03a 40%,rgba(255,90,20,0) 72%);";
      слой.appendChild(el);
      const dx = tx - cx, dy = ty - cy;
      const подъём = -(50 + Math.random() * 40);
      const анимация = el.animate(
        [
          { transform: "translate(0px,0px) scale(0.4)", opacity: 0 },
          { transform: `translate(${dx * 0.15}px,${подъём * 0.6}px) scale(1.3)`, opacity: 1, offset: 0.3 },
          { transform: `translate(${dx * 0.4}px,${подъём}px) scale(1)`, opacity: 1, offset: 0.5 },
          { transform: `translate(${dx}px,${dy}px) scale(0.5)`, opacity: 0.7 },
        ],
        { duration: К.испепеление.мс + 420, delay: n * 25, easing: "cubic-bezier(.5,0,.85,.5)", fill: "forwards" }
      );
      анимация.finished.then(
        () => { el.remove(); if (токен === визТокен.current) прибавитьВизуально(доляОчков); },
        () => el.remove()
      );
    });
  };

  const удар = (размер: number, сильно: boolean) => {
    if (размер < 5 && !сильно) return;
    доскаRef.current?.animate(
      [{ transform: "translate(0,0)" }, { transform: "translate(-6px,3px)" }, { transform: "translate(6px,-3px)" }, { transform: "translate(0,0)" }],
      { duration: 320, easing: "ease-out" }
    );
  };

  /** Игра окончена (ходы закончились или игрок вышел). */
  const завершить = async (причина: Итог["причина"]) => {
    const u = свежее.current.user;
    if (!u) return;
    const пройдено = сессия.current.пройдено;
    const личный = Math.max(u[колонка] ?? 0, пройдено);
    setИтог({ причина, пройдено, фишек: сессия.current.фишек, база: сессия.current.сырых, личный, глобальный: undefined, очкиПроклятий: сессия.current.проклятых });
    setФаза("over");
    уходы.закончить({ уровней: пройдено });
    партияКончилась();
    if (причина !== "выход" || сессия.current.фишек > 0) {
      журнал({ вид: проклято ? "проклятая" : "игра", игра: "match3", очки: пройдено, фишки: сессия.current.фишек });
    }
    if (причина === "ходы") звук.sfx("конецИгры"); // ← ходы закончились
    try {
      const г = await getGlobalRecord(колонка);
      const рекордсмен: Рекорд | null =
        г && г.значение >= личный ? г : личный > 0 ? { telegram_id: u.telegram_id, nickname: u.nickname, значение: личный } : null;
      setИтог((п) => (п ? { ...п, глобальный: рекордсмен } : п));
    } catch {
      setИтог((п) => (п ? { ...п, глобальный: "ошибка" } : п));
    }
  };

  /** Этап пройден: награда сразу зачисляется (и рекорд обновляется). */
  const этапПройден = async (пропуск = false) => {
    const { user: u, change: изменить } = свежее.current;
    if (!u) return;
    const н = этапRef.current;
    const избыток = Math.max(0, очкиRef.current - цельRef.current);
    переносRef.current = открытые.has("piggy") ? (пропуск ? избыток : Math.floor(избыток * (открытые.has("piggyPlus") ? ПЛЮС_НАВЫКИ.копилкаПлюсМножитель : 1))) : 0;
    const сырая = наградаЭтапа(н, ходыRef.current, u.salary_level);
    const пт = потолок(сырая.итого, сессия.current.чистых);
    сессия.current.чистых += пт.чистая;
    const награда = { ...сырая, итого: пт.итого };
    const рекорд = u[колонка] ?? 0;
    let сохранилось = true;
    let предупреждение: string | undefined;
    результат(1); // престиж: опыт — пройденные этапы
    const очкиП = проклято ? очкиЗаПартию("match3", сырая.база + сырая.заХоды, бонусКостей(u)) : 0; // проклятье: очки Живучести за каждый этап (дальше — больше)
    const прибавка = прибавкаОчков("match3", очкиП);
    try {
      начислитьМастерство(награда.итого);
      await изменить(послеДолга({ chips: награда.итого }), н > рекорд ? { [колонка]: н } : {}, прибавка);
    } catch (e: any) {
      if (н > рекорд && нетКолонки(e, колонка)) {
        try {
          начислитьМастерство(награда.итого);
          await изменить(послеДолга({ chips: награда.итого }), {}, прибавка);
          предупреждение = проклято ? Т.предупреждения.проклятый : Т.предупреждения.match3;
        } catch { сохранилось = false; }
      } else { сохранилось = false; }
    }
    if (сохранилось) {
      сессия.current.фишек += награда.итого;
      сессия.current.сырых += (сырая.база + сырая.заХоды) * пт.k; // без прокачки ЗП — она в итогах отдельной строкой
      сессия.current.проклятых += очкиП;
    }
    сессия.current.пройдено = н;
    // закроет приложение посреди партии — в ленту она попадёт при следующем входе
    if (сессия.current.фишек > 0) партияИдёт({ вид: проклято ? "проклятая" : "игра", игра: "match3", очки: н, фишки: сессия.current.фишек });
    звук.sfx("этапПройден"); // ← этап пройден
    if (!сохранилось) показатьПопап(ТМ.ошибкаНаграды);
    else if (предупреждение) показатьПопап(предупреждение);
    if (переносRef.current >= цельЭтапа(н + 1)) {
      начатьЭтап(н + 1);
      звук.sfx("новыйЭтап"); // ← начался новый этап
      await этапПройден(true);
      return;
    }
    await спиральныйПереход(доскаRef.current, () => {
      начатьЭтап(н + 1);
      звук.sfx("новыйЭтап"); // ← начался новый этап
      показатьБаннер(ТМ.баннерЭтапа(н + 1));
    });
  };

  /** Ход игрока: обмен двух соседних клеток и вся цепочка последствий. */
  const сделатьХод = async (a: number, b: number) => {
    if (занято.current || фаза !== "playing" || !соседи(a, b)) return;
    занято.current = true;
    setВыбранная(null);
    хаптик("light");
    const ходовДо = ходыRef.current;
    try {
      let п = поменять(полеRef.current, a, b);
      полеRef.current = п; setПоле(п);
      звук.sfx("смена"); // ← символы меняются местами
      await пауза(К.анимацияМс);

      let серии = найтиСерии(п);
      if (!серии.length && открытые.has("tactic") && тактикRef.current > 0) {
        тактикRef.current -= 1;
        звук.sfx("ход");
        ходыRef.current -= 1;
        setХоды(ходыRef.current);
        if (ходыRef.current <= 0) await завершить("ходы");
        return;
      }

      if (!серии.length) {
        // Совпадения нет — возвращаем обратно, ход не тратится
        п = поменять(п, a, b);
        полеRef.current = п; setПоле(п);
        await пауза(К.анимацияМс);
        return;
      }

      ходыRef.current -= 1;
      setХоды(ходыRef.current);
      звук.sfx("ход"); // ← звук хода

      let каскад = 1;
      let центры = [a, b];
      while (серии.length) {
        const форма = открытые.has("boomPlus") ? { радиус: К.радиусБабахаПлюс, ромб: false } : открытые.has("boom") ? { радиус: К.радиусБабаха, ромб: true } : { радиус: К.радиусВзрыва, ромб: false };
        const р = разрушения(п, серии, центры, форма.радиус, форма.ромб);
        центры = [];
        if (проклято) {
          // Черепа рядом с собранной линией (и попавшие под взрыв) убираются вместе с ней
          черепаРядом(п, серии).forEach((j) => р.индексы.add(j));
          const снято = [...р.индексы].filter((j) => п[j]?.череп).length;
          if (снято) { показатьТост(Т.проклятые.черепаСняты(снято)); хаптик("medium"); }
        }
        const очкиБатча = очкиЗаШаг(р.индексы.size, каскад);
        очкиRef.current += очкиБатча;
        улететь(р.индексы, п, очкиБатча);
        // Взрыв (4 в ряд) показываем вспышкой, остальные эффекты — надписью
        // Звук зависит от того, что собралось: 3 / 4 / 5 / 6+ (см. src/config.ts → ЗВУКИ.эффекты)
        const звукСовпадения =
          р.эффект === "ультра" || р.эффект === "тип" ? "ультраЛазер"
          : р.эффект === "линия" ? "лазер"
          : р.эффект === "взрыв" ? "сбор4"
          : "сбор3";
        звук.sfx(звукСовпадения);
        // Каскад: отдельный звук цепочки
        if (каскад > 1) звук.sfx("каскад");
        р.взрывы.forEach(добавитьВспышку);
        удар(р.индексы.size, р.эффект !== null);
        if (р.эффект && р.эффект !== "взрыв") показатьПопап(ТЕКСТ_ЭФФЕКТА[р.эффект]);
        else if (каскад > 1) показатьПопап(Т.игры.три_в_ряд.каскад(каскад));

        setУдаляются(new Set([...р.индексы].map((i) => п[i]!.id)));
        await пауза(К.испепеление.мс);

        const после = [...п];
        р.индексы.forEach((i) => { после[i] = null; });
        const г = упасть(после);
        п = г.поле;
        полеRef.current = п;
        setУдаляются(new Set());
        режимПадения.current = true;
        setНовые(г.новые);
        setПоле(п);
        await кадр();
        setНовые(new Set());
        await пауза(340);
        режимПадения.current = false;

        серии = найтиСерии(п);
        каскад++;
      }

      if (проклято) {
        const т = тикЧерепов(п, этапRef.current);
        п = т.поле;
        полеRef.current = п; setПоле(п);
        if (т.заражены.length) { показатьТост(Т.проклятые.заражение); хаптикУведомление("warning"); await пауза(250); }
      }

      if (!естьХод(п)) {
        показатьТост(Т.игры.три_в_ряд.нетХодов);
        п = перемешатьПоле(п);
        полеRef.current = п; setПоле(п);
        await пауза(К.анимацияМс + 100);
      }

      if (очкиRef.current >= цельRef.current) await этапПройден();
      else if (ходыRef.current <= 0) await завершить("ходы");
    } finally {
      занято.current = false;
      if (ходыRef.current < ходовДо) сброситьТаймерХода(); // ход потрачен — новый отсчёт (пустой обмен таймер не сбрасывает)
    }
  };

  // Таймер хода идёт по часам, а не по кадрам: свернул игру — время всё равно уходит.
  const таймерФ = useRef({ завершить, показатьТост });
  таймерФ.current = { завершить, показатьТост };
  useEffect(() => {
    if (фаза !== "playing" || !К.секундНаХод) return;
    const т = setInterval(() => {
      if (занято.current) return;
      const осталось = дедлайн.current - Date.now();
      setСекНаХод(Math.max(0, Math.ceil(осталось / 1000)));
      if (осталось > 0) return;
      ходыRef.current -= 1;
      setХоды(ходыRef.current);
      хаптикУведомление("warning");
      таймерФ.current.показатьТост(Т.игры.три_в_ряд.времяХодаВышло);
      if (ходыRef.current <= 0) { дедлайн.current = Infinity; таймерФ.current.завершить("ходы"); }
      else сброситьТаймерХода();
    }, 250);
    return () => clearInterval(т);
  }, [фаза]);

  // ---------- Нажатия по полю (только тапы) ----------
  const индексПоТочке = (x: number, y: number): number => {
    const el = доскаRef.current;
    if (!el) return -1;
    const р = el.getBoundingClientRect();
    const c = Math.floor(((x - р.left) / р.width) * КОЛ), r = Math.floor(((y - р.top) / р.height) * СТР);
    return c < 0 || c >= КОЛ || r < 0 || r >= СТР ? -1 : r * КОЛ + c;
  };
  const нажатьКлетку = (e: React.PointerEvent) => {
    if (фаза !== "playing") return;
    const idx = индексПоТочке(e.clientX, e.clientY);
    if (idx < 0) return;
    if (занято.current) { setВыбранная(idx); return; }
    if (выбранная === null) { setВыбранная(idx); звук.sfx("выбор1"); } // ← выбрана первая клетка
    else if (выбранная === idx) setВыбранная(null);
    else if (соседи(выбранная, idx)) сделатьХод(выбранная, idx);
    else { setВыбранная(idx); звук.sfx("выбор2"); } // ← выбор перенесён на другую клетку
  };

  const выйти = () => {
    if (занято.current) return;
    if (фаза === "playing") {
      if (!confirm(Т.игры.три_в_ряд.выходПодтверждение)) return;
      завершить("выход");
    } else {
      navigate("/games");
    }
  };

  const прошлыеПозиции = useRef(new Map<number, { r: number; c: number }>());
  const режимПадения = useRef(false);
  useLayoutEffect(() => {
    const доска = доскаRef.current;
    const прежние = прошлыеПозиции.current;
    const текущие = new Map<number, { r: number; c: number }>();
    поле.forEach((к, i) => { if (к) текущие.set(к.id, { r: Math.floor(i / КОЛ), c: i % КОЛ }); });
    прошлыеПозиции.current = текущие;
    if (!доска) return;
    доска.querySelectorAll<HTMLElement>("[data-cell]").forEach((el) => {
      const id = Number(el.dataset.cell);
      const т = текущие.get(id);
      if (!т) return;
      const был = прежние.get(id) ?? (новые.has(id) ? { r: т.r - СТР, c: т.c } : null);
      if (!был || (был.r === т.r && был.c === т.c)) return;
      el.animate(
        [
          { transform: `translate(${был.c * 100}%, ${был.r * 100}%)` },
          { transform: `translate(${т.c * 100}%, ${т.r * 100}%)` },
        ],
        режимПадения.current
          ? { duration: 320, easing: "cubic-bezier(.3,1.35,.55,1)" }
          : { duration: 140, easing: "ease-out" }
      );
    });
  }, [поле]);

  if (!user) return null;
  const доля = цель > 0 ? Math.min(100, (очки / цель) * 100) : 0;
  const ТМ = Т.игры.три_в_ряд;
  const размерВзрыва = `${К.радиусВзрыва * 2 + 1}×${К.радиусВзрыва * 2 + 1}`;

  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center overflow-hidden bg-app px-2 pb-3 pt-3 select-none" style={{ touchAction: "manipulation" }}>
      {/* Шапка */}
      <div className="flex w-full max-w-md items-center justify-between">
        <button onClick={выйти} className="btn btn-secondary !px-3 !py-2 text-sm">{фаза === "playing" ? Т.общее.выйти : Т.общее.назад}</button>
        <h2 className="text-xl font-bold">{ТМ.заголовокМеню}</h2>
        <div className="pill min-w-[72px] px-3 py-2 text-center text-sm font-bold">{фаза === "menu" ? "—" : ТМ.этап(этап)}</div>
      </div>

      {/* Очки и ходы */}
      <div className="mt-3 w-full max-w-md">
        <div className="flex justify-between text-sm text-white/80">
          <span>{ТМ.очки}: <b>{очки}</b> / {цель}</span>
          <span>
            {ТМ.ходов}: <b className={ходы <= 3 && фаза === "playing" ? "text-red-400" : ""}>{ходы}</b>
            {К.секундНаХод > 0 && фаза === "playing" && (
              <span className={`ml-2 tabular-nums ${секНаХод <= 5 ? "font-bold text-red-400" : "text-white/60"}`}>⏱ {секНаХод}</span>
            )}
          </span>
        </div>
        <div className="mt-1">
          <ПолосаОчков ref={полосаRef} доля={доля / 100} импульс={импульс} />
        </div>
      </div>

      {/* Поле */}
      <div ref={полеWrapRef} className="relative mt-3 flex min-h-0 w-full flex-1 items-center justify-center">
        <div className="relative" style={{ width: полеВт, aspectRatio: `${КОЛ} / ${СТР}` }}>
        <div
          ref={доскаRef}
          onPointerDown={нажатьКлетку}
          className={`absolute inset-0 isolate overflow-hidden rounded-xl ${проклято ? "m3-cursed" : "bg-black/40 ring-2 ring-brand-yellow/60"}`}
        >
          {поле.map((к, i) => {
            if (!к) return null;
            const r = Math.floor(i / КОЛ), c = i % КОЛ;
            const новая = новые.has(к.id);
            const удал = удаляются.has(к.id);
            const выбрана = выбранная === i;
            const сим = К.символы[к.тип];
            return (
              <div
                key={к.id}
                data-cell={к.id}
                className="pointer-events-none absolute left-0 top-0"
                style={{
                  width: `${100 / КОЛ}%`, height: `${100 / СТР}%`,
                  transform: `translate(${c * 100}%, ${(новая ? r - СТР : r) * 100}%)`,
                  transition: "none",
                }}
              >
                <div className={`h-full w-full p-[4%] transition-transform duration-200 ${удал ? "m3-burn" : ""} ${выбрана ? "scale-110" : ""}`} style={удал ? ({ "--m3t": `${К.испепеление.мс}ms` } as React.CSSProperties) : undefined}>
                  <div className={`relative flex h-full w-full items-center justify-center rounded-lg ${выбрана ? "bg-white/30 ring-2 ring-brand-yellow" : к.череп ? "m3-skull-cell" : "bg-white/10"}`}>
                    {фото[сим.id] ? (
                      <img src={К.папка + сим.файл} alt="" draggable={false} data-sym className="h-[84%] w-[84%] object-contain" style={idle(к.id)} />
                    ) : (
                      <span data-sym className="inline-block" style={{ fontSize: "clamp(22px, 9vw, 52px)", lineHeight: 1, ...idle(к.id) }}>{сим.эмодзи}</span>
                    )}
                    {к.череп ? (
                      <>
                        <span className="m3-skull"><ИконкаЧерепа размер="62%" кость="#f3e6e0" дыры="#2a0303" /></span>
                        <span className={`m3-skull-n ${к.череп <= 1 ? "m3-skull-hot" : ""}`}>{к.череп}</span>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <ВспышкиCanvas вспышки={вспышки} />

        <div ref={летRef} className="pointer-events-none fixed inset-0 z-40" />

        {попап && (
          <div key={попап.id} className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <span className="reward-pop whitespace-nowrap text-3xl font-extrabold text-brand-yellow drop-shadow-lg" style={{ textShadow: "0 2px 8px rgba(0,0,0,0.7)" }}>{попап.текст}</span>
          </div>
        )}

        {тост && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 z-20 -translate-y-1/2 text-center">
            <span className="inline-block rounded-2xl bg-black/75 px-4 py-2 text-lg font-bold text-brand-yellow ring-2 ring-brand-yellow"><Эм размер={20}>{тост}</Эм></span>
          </div>
        )}
        </div>
      </div>

      {/* ===== МЕНЮ ===== */}
      {фаза === "menu" && (
        <GameMenu
          навыки={проклято ? undefined : навыкиИгры("match3")}
          колонка={колонка}
          название={Т.игры.три_в_ряд.название}
          форматРекорда={(n) => `Уровень ${n}`}
          мастерство={мастерство}
          готово={готово}
          onСтарт={старт}
          onНазад={() => navigate("/games")}
          сверху={проклято ? <ПлашкаПроклятья игра="match3" /> : undefined}
        />
      )}

      {баннер && createPortal(
        <div className="pointer-events-none fixed inset-0 z-[70]">
          <LevelBanner key={баннер.id} текст={баннер.текст} />
        </div>,
        document.body,
      )}

      {/* ===== ИТОГ ИГРЫ ===== */}
      {фаза === "over" && итог && (
        <GameResult
          заголовок={итог.причина === "ходы" ? ТМ.ходыЗакончились : ТМ.играЗавершена}
          база={итог.база}
          прокачкаПроц={бонусЗарплатыПроц({ salary_level: user?.salary_level ?? 0 })}
          мастерство={мастерство} шкала={шкала}
          итог={итог.фишек}
          прогресс={{ подпись: "Уровень", значение: String(итог.пройдено) }}
          лучший={user[колонка] ?? 0}
          лучшийПодпись="Лучший уровень"
          колонка={колонка}
          форматРекорда={(n) => `Уровень ${n}`}
          проклятье={строкаПроклятья("match3", итог.очкиПроклятий, проклято)}
          основная={{ подпись: Т.общее.игратьЕщё, onClick: старт }}
          вторичная={{ подпись: Т.общее.кСпискуИгр, onClick: () => navigate("/games") }}
        />
      )}

    </div>
  );
}
