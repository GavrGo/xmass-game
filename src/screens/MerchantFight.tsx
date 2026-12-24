// Бой с торговцем (/games/merchant): лавка проклятий (колода за очки проклятий) и пошаговый бой на картах.
// Логика — src/game/merchantFight.ts, состояние и награды — src/lib/fight.ts, числа — ПРОКЛЯТЫЕ.бой / ПРОКЛЯТЫЕ.карты,
// тексты — Т.бой, стили — «БОЙ С ТОРГОВЦЕМ» в src/index.css.
import { журнал as вЛенту } from "../lib/activity";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { Т } from "../texts";
import { ПРОКЛЯТЫЕ, АССЕТЫ } from "../config";
import { Картинка } from "../components/Icon";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { трясти } from "../lib/juice";
import { getSafeTop } from "../lib/telegram";
import { useNoSwipes } from "../lib/useNoSwipes";
import { проклятыеОткрыты, очкиПроклятий, КАТЕГОРИИ } from "../lib/curses";
import {
  состояниеБоя, колодаИгрока, купитьКарту, вернутьКарту, боемНачат, записатьПоражение, записатьПобеду, наградаСтадии, type СостояниеБоя,
  базовыеИгрока, максHP, текущееHP, энергияИгрока, входВБой, ЗЕЛЬЯ, ценаЗелья, хватаетНа, купитьЗелье, выпалоПредметов, изгнатьКарту,
  ценаОткупа, откупиться, type Зелье, критИгрока, начатьПутьЗаново, повторСтадии,
  ценаПрокачки, прокачатьКарту, картыДляПрокачки, уровеньКартыИгрока, путьПройден, множительЗаСтадии,
} from "../lib/fight";
import CardDust from "../components/CardDust";
import { Иконка } from "../components/Icon";
import { ИконкаБоя, type ВидИконки } from "../components/FightIcons";
import Эм from "../components/Emoji";
import {
  карта, категорииКарты, базовые, вЛавке, ценаКарты, хватает, начатьБой, сыграть, конецХода, можноСыграть, торговецСтадии,
  уронТорговца, уронКарты, ПОРЧА, шансКрита, прибавкаКрита, type Бой, type Намерение, type Очки, задатьУровниКарт, уровеньКарты, картаНаУровне,
} from "../game/merchantFight";

const ТБ = Т.бой;
const формат = (n: number) => n.toLocaleString("ru-RU");
const ВКЛАДКИ = ["rage", "shadow", "life", "mix", "upgrade", "potions"] as const;
const ИКОНКА_ВКЛАДКИ: Record<string, ВидИконки> = { rage: "rage", shadow: "shadow", life: "life", mix: "mix", upgrade: "сила", potions: "зелье" };
const ИКОНКА_ЗЕЛЬЯ: Record<Зелье, ВидИконки> = { лечение: "зелье", ярость: "сила", закалка: "броня", здоровье: "макс", глаз: "крит", ход: "энергия" };
const ЦВЕТ_КАТ: Record<string, string> = { rage: "#ff6a3d", shadow: "#6aa8ff", life: "#5fdc8a", base: "#9a8a80", mix: "#ffd34d" };
type Вкладка = (typeof ВКЛАДКИ)[number];

/** Класс цвета карты по категории. */
function цветКарты(id: string) {
  const к = категорииКарты(карта(id));
  if (id === ПОРЧА) return "fc-junk";
  return к.length > 1 ? "fc-mix" : `fc-${к[0]}`;
}
/** Строки эффектов карты (с учётом силы игрока в бою). */
function описание(id: string, б?: Бой): string[] {
  if (id === ПОРЧА) return [ТБ.эффекты.порча];
  const к = карта(id), э = ТБ.эффекты, р: string[] = [];
  if (к.урон) р.push(э.урон(б ? уронКарты(б, к.урон) : к.урон, к.ударов ?? 1));
  if (к.яд) р.push(э.яд(к.яд));
  if (к.броня) р.push(э.броня(к.броня));
  if (к.уклон) р.push(э.уклон(к.уклон));
  if (к.шипы) р.push(э.шипы(к.шипы));
  if (к.лечение) р.push(э.лечение(к.лечение));
  if (к.реген) р.push(э.реген(к.реген));
  if (к.сила) р.push(э.сила(к.сила));
  if (к.слабость) р.push(э.слабость(к.слабость));
  if (к.добор) р.push(э.добор(к.добор));
  if (к.энергия) р.push(э.энергия(к.энергия));
  if (к.крит) р.push(э.крит(прибавкаКрита(б, к.крит)));
  if (к.крит && б && шансКрита(б) >= ПРОКЛЯТЫЕ.бой.крит.максШанс) р.push(э.критМакс(ПРОКЛЯТЫЕ.бой.крит.максШанс, ПРОКЛЯТЫЕ.бой.крит.послеМаксимума));
  if (к.верныйКрит) р.push(э.верныйКрит);
  if (к.сжечь) р.push(э.сжечь);
  return р;
}

/** Эффекты карты значками с числом — коротко, для руки и лавки (полный текст — по долгому тапу). Иконки — FightIcons.tsx. */
function значки(id: string, б?: Бой): { в: ВидИконки; т: string }[] {
  if (id === ПОРЧА) return [{ в: "порча", т: "" }];
  return значкиИз(карта(id), б);
}
function значкиИз(к: ReturnType<typeof карта>, б?: Бой): { в: ВидИконки; т: string }[] {
  const р: { в: ВидИконки; т: string }[] = [];
  if (к.урон) р.push({ в: (к.ударов ?? 1) > 1 ? "серия" : "урон", т: `${б ? уронКарты(б, к.урон) : к.урон}${(к.ударов ?? 1) > 1 ? `×${к.ударов}` : ""}` });
  if (к.яд) р.push({ в: "яд", т: `${к.яд}` });
  if (к.броня) р.push({ в: "броня", т: `${к.броня}` });
  if (к.уклон) р.push({ в: "уклон", т: `${к.уклон}` });
  if (к.шипы) р.push({ в: "шипы", т: `${к.шипы}` });
  if (к.лечение) р.push({ в: "лечение", т: `+${к.лечение}` });
  if (к.реген) р.push({ в: "реген", т: `+${к.реген}` });
  if (к.сила) р.push({ в: "сила", т: `+${к.сила}` });
  if (к.слабость) р.push({ в: "слабость", т: `${к.слабость}` });
  if (к.добор) р.push({ в: "добор", т: `+${к.добор}` });
  if (к.энергия) р.push({ в: "энергия", т: `+${к.энергия}` });
  if (к.крит) р.push({ в: "крит", т: `+${прибавкаКрита(б, к.крит)}%` });
  if (к.верныйКрит) р.push({ в: "крит", т: "100%" });
  if (к.сжечь) р.push({ в: "сжечь", т: "" });
  return р;
}

// долгий тап по карте — окно с полным описанием (одно на экран)
let показатьПодробно: ((x: { id: string; б?: Бой } | null) => void) | null = null;

function Карта({ id, б, w = 108, тусклая, onClick, низ }: { id: string; б?: Бой; w?: number; тусклая?: boolean; onClick?: () => void; низ?: React.ReactNode }) {
  const к = карта(id);
  const кат = (id === ПОРЧА ? [] : категорииКарты(к).filter((c) => c !== "base")) as ("rage" | "shadow" | "life")[];
  const таймер = useRef<number | undefined>(undefined);
  const долгий = useRef(false);
  const нажал = () => {
    долгий.current = false;
    таймер.current = window.setTimeout(() => { if (тащим) return; долгий.current = true; хаптик("medium"); показатьПодробно?.({ id, б }); }, 420);
  };
  const отпустил = () => window.clearTimeout(таймер.current);
  return (
    <button type="button"
      onClick={() => { if (долгий.current) { долгий.current = false; return; } if (performance.now() - тащилиДо < 350) return; onClick?.(); }}
      onPointerDown={нажал} onPointerUp={отпустил} onPointerLeave={отпустил} onPointerCancel={отпустил}
      onContextMenu={(e) => e.preventDefault()}
      className={`fcard ${цветКарты(id)} ${тусклая ? "dim" : ""}`} style={{ ["--w" as string]: `${w}px`, width: w }}>
      <span className="fcard-en">{к.эн}</span>
      <span className="fcard-art">
        <Картинка путь={`${АССЕТЫ.папки.бой}card-${id}.webp`} fallback={<span className="fcard-art-alt">{кат.length ? кат.map((к) => <ИконкаБоя key={к} вид={к} размер="34%" />) : <ИконкаБоя вид="порча" размер="40%" />}</span>} className="h-full w-full object-cover" />
        {кат.length > 0 && <span className="fcard-cat">{кат.map((к) => <i key={к}><ИконкаБоя вид={к} размер="100%" /></i>)}</span>}
        {/* прокачка карты: зелёная стрелка вверх и уровень — под мастью (не путать с ценой хода слева) */}
        {id !== ПОРЧА && уровеньКарты(id) > 0 && (
          <span className="fcard-lvl"><svg viewBox="0 0 10 10" aria-hidden><path d="M5 1 9 5.6H6.4V9H3.6V5.6H1Z" /></svg>{уровеньКарты(id)}</span>
        )}
      </span>
      <span className="fcard-name" style={{ fontSize: Math.max(8, w * 0.105 * Math.min(1, 9.5 / Math.max(...(ТБ.карты[id] ?? id).split(" ").map((с) => с.length)))) }}>{ТБ.карты[id] ?? id}</span>
      <span className="fcard-fx">{значки(id, б).map((з, i) => <span key={i} className="fcard-chip"><i><ИконкаБоя вид={з.в} размер="100%" /></i>{з.т}</span>)}</span>
      {низ}
    </button>
  );
}

/** Окно с полным описанием карты (по долгому тапу). */
function ПодробноКарты() {
  const [x, setX] = useState<{ id: string; б?: Бой } | null>(null);
  useEffect(() => { показатьПодробно = setX; return () => { показатьПодробно = null; }; }, []);
  if (!x) return null;
  return (
    <div className="fcard-peek" onClick={() => setX(null)}>
      <Карта id={x.id} б={x.б} w={170} />
      <div className="fcard-peek-text">
        {описание(x.id, x.б).map((с) => <span key={с}>{с}</span>)}
        <small>{ТБ.закрытьПодробно}</small>
      </div>
    </div>
  );
}

function Цена({ id, очки, цена }: { id?: string; очки: Очки; цена?: Partial<Очки> }) {
  return (
    <span className="fcard-price">
      {Object.entries(цена ?? ценаКарты(id!)).map(([кт, n]) => (
        <span key={кт} className={очки[кт as keyof Очки] >= (n ?? 0) ? "" : "no"}><ИконкаБоя вид={кт as "rage"} размер={12} />{n}</span>
      ))}
    </span>
  );
}

/** Карточка награды в окне победы: арт public/assets/fight/item-<арт>.webp (нет файла — крупный значок на свечении),
 *  название и число; вылетает по очереди (--i — номер), тон рамки — по виду награды. */
export type Трофей = { ключ: string; арт: string; тон: string; значок: React.ReactNode; название: string; число?: string; подпись?: string; надпись?: string };
export function Трофеи({ список }: { список: Трофей[] }) {
  return (
    <div className="ftrophies">
      {список.map((т, i) => (
        <div key={т.ключ} className={`ftrophy ft-${т.тон}`} style={{ ["--i" as string]: i }}>
          <span className="ftrophy-art">
            <Картинка путь={`${АССЕТЫ.папки.бой}item-${т.арт}.webp`} fallback={<span className="ftrophy-ico">{т.значок}</span>} />
            {т.надпись && <span className={`ftrophy-plate ${т.надпись.length > 4 ? "long" : ""}`}>{т.надпись}</span>}
            {т.число && <span className="ftrophy-num">{т.число}</span>}
          </span>
          <b className="ftrophy-name">{т.название}</b>
          {т.подпись && <small className="ftrophy-sub">{т.подпись}</small>}
        </div>
      ))}
    </div>
  );
}

function Полоса({ hp, max, броня, класс }: { hp: number; max: number; броня: number; класс: string }) {
  return (
    <div className={`fbar ${класс}`}>
      <div className="fbar-ghost" style={{ width: `${(hp / max) * 100}%` }} />
      <div className="fbar-fill" style={{ width: `${(hp / max) * 100}%` }} />
      <span className="fbar-text">{hp} / {max}</span>
      {броня > 0 && <span className="fbar-armor"><ИконкаБоя вид="броня" размер={12} /> {броня}</span>}
    </div>
  );
}

function НамерениеВид({ н, б }: { н: Намерение; б: Бой }) {
  const Н = ТБ.намерения;
  let значок: ВидИконки[] = ["урон"], текст = "";
  if (н.вид === "атака") { значок = [н.ударов > 1 ? "серия" : "урон"]; текст = Н.атака(уронТорговца(б, н.урон), н.ударов); }
  if (н.вид === "тяжёлая") { значок = ["тяжёлая"]; текст = String(уронТорговца(б, н.урон)); }
  if (н.вид === "атакаБроня") { значок = ["урон", "броня"]; текст = `${уронТорговца(б, н.урон)} · ${н.n}`; }
  if (н.вид === "броня") { значок = ["броня"]; текст = String(н.n); }
  if (н.вид === "лечение") { значок = ["лечение"]; текст = `+${н.n}`; }
  if (н.вид === "сила") { значок = ["злость"]; текст = `+${н.n}`; }
  if (н.вид === "замах") { значок = ["замах"]; текст = Н.замах; }
  if (н.вид === "порча") { значок = ["порча"]; текст = `${Н.порча} ×${н.n}`; }
  if (н.вид === "оглушён") { значок = ["оглушение"]; текст = Н.оглушён; }
  return (
    <div className={`fintent fi-${н.вид}`}>
      <span className="fintent-ico">{значок.map((в) => <ИконкаБоя key={в} вид={в} размер={22} />)}</span><b>{текст}</b>
      <small>{ТБ.подсказкиНамерений[н.вид]}</small>
    </div>
  );
}

type Цифра = { id: number; кто: "игрок" | "торг"; текст: string; класс: string };

// ===== Анимации руки (в духе Balatro / Slay the Spire) =====
// Числа анимаций — ПРОКЛЯТЫЕ.бой.анимация в config.
const А = () => ПРОКЛЯТЫЕ.бой.анимация;
let следующийКлюч = 0;
/** Ключи карт руки: те же карты сохраняют ключ (не пересдаются), новые — получают новый (прилетают из колоды). */
function ключиРуки(было: { рука: string[]; ключи: string[]; ход: number } | null, рука: string[], ход: number): string[] {
  if (!было || было.ход !== ход) return рука.map(() => `k${++следующийКлюч}`);
  const res: string[] = []; let j = 0;
  for (const id of рука) {
    let k = j;
    while (k < было.рука.length && было.рука[k] !== id) k++;
    if (k < было.рука.length) { res.push(было.ключи[k]); j = k + 1; } else res.push(`k${++следующийКлюч}`);
  }
  return res;
}
/** Карта бьёт по торговцу (летит в него) или на себя (уходит в игрока). */
const картаАтаки = (id: string) => { const к = карта(id); return !!(к.урон || к.яд || к.слабость); };
const центр = (el: Element | null) => { const r = el?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }; };

// ===== Эффекты удара (искры, кольца, надписи) — DOM-частицы в слое .fhand-stage =====
type Искры = { n: number; цвета: string[]; разлёт: number; вверх?: number; размер?: [number, number]; мс?: number };
function искры(слой: HTMLElement | null, x: number, y: number, о: Искры) {
  if (!слой) return;
  for (let k = 0; k < о.n; k++) {
    const d = document.createElement("i");
    const [a, b] = о.размер ?? [3, 7];
    const r = a + Math.random() * (b - a);
    const цвет = о.цвета[k % о.цвета.length];
    d.className = "fspark";
    d.style.cssText = `left:${x - r / 2}px;top:${y - r / 2}px;width:${r}px;height:${r}px;background:${цвет};box-shadow:0 0 ${r * 1.6}px ${цвет}`;
    слой.appendChild(d);
    const ug = Math.random() * Math.PI * 2, dist = о.разлёт * (0.35 + Math.random() * 0.65);
    const dx = Math.cos(ug) * dist, dy = Math.sin(ug) * dist - (о.вверх ?? 0) * (0.5 + Math.random());
    d.animate([{ transform: "translate(0,0) scale(1)", opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(.2)`, opacity: 0 }],
      { duration: (о.мс ?? 520) * (0.7 + Math.random() * 0.6), easing: "cubic-bezier(.15,.7,.35,1)", fill: "forwards" }).onfinish = () => d.remove();
  }
}
/** Разовый эффект-элемент (кольцо, разрез, щит, надпись): живёт, пока идёт его CSS-анимация. */
function эффект(слой: HTMLElement | null, x: number, y: number, класс: string, текст = "", мс = 700) {
  if (!слой) return;
  const d = document.createElement("i");
  d.className = класс;
  d.style.left = `${x}px`; d.style.top = `${y}px`;
  if (текст) d.textContent = текст;
  слой.appendChild(d);
  setTimeout(() => d.remove(), мс);
}
let тащим = false;   // карту тянут пальцем — долгий тап не открывает подробности
let тащилиДо = 0;    // когда отпустили (клик сразу после перетаскивания не считается)

/** Карта в веере руки: прилетает из колоды, плавно переезжает при перестройке веера; тап — сыграть, смахнуть вверх на стол — тоже. */
function КартаВРуке({ ключ, x, y, угол, задержка, колода, регистрация, можно, сыграть, тяга, children }: {
  ключ: string; x: number; y: number; угол: number; задержка: number; колода: React.RefObject<HTMLDivElement>;
  регистрация: (ключ: string, el: HTMLDivElement | null) => void; можно: boolean; сыграть: () => boolean; тяга: (с: 0 | 1 | 2) => void;
  children: React.ReactNode;
}) {
  const внутр = useRef<HTMLDivElement>(null);
  const т = useRef<{ x0: number; y0: number; drag: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = внутр.current; if (!el) return;
    const к = центр(колода.current), я = центр(el);
    el.animate([
      { transform: `translate(${к.x - я.x}px, ${к.y - я.y}px) rotate(-25deg) scale(.35)`, opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { transform: "translate(0,0) rotate(0) scale(1.08)", offset: 0.8 },
      { transform: "none", opacity: 1 },
    ], { duration: А().раздача, delay: задержка, easing: "cubic-bezier(.2,.8,.3,1)", fill: "backwards" });
  }, []);
  const сброситьТягу = (el: HTMLDivElement) => {
    const было = el.style.translate || "0px 0px";
    el.style.translate = ""; el.style.rotate = ""; el.style.scale = ""; el.style.transition = "";
    el.animate([{ translate: было }, { translate: "0px 0px" }], { duration: 240, easing: "cubic-bezier(.3,1.5,.5,1)" });
  };
  const вниз = (e: React.PointerEvent) => { т.current = { x0: e.clientX, y0: e.clientY, drag: false }; };
  const движение = (e: React.PointerEvent) => {
    const t = т.current, el = внутр.current; if (!t || !el) return;
    const dx = e.clientX - t.x0, dy = e.clientY - t.y0;
    if (!t.drag) {
      if (Math.hypot(dx, dy) < 10) return;
      if (!можно) { т.current = null; return; }
      t.drag = true; тащим = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      el.style.transition = "none";
      хаптик("light");
    }
    const над = dy < -А().свайп;
    el.style.translate = `${dx}px ${dy}px`;
    el.style.rotate = `${Math.max(-14, Math.min(14, dx * 0.1))}deg`;
    el.style.scale = над ? "1.14" : "1.05";
    тяга(над ? 2 : 1);
  };
  const отпустил = (e: React.PointerEvent, отмена = false) => {
    const t = т.current, el = внутр.current; т.current = null;
    if (!t?.drag || !el) return;
    тащим = false; тащилиДо = performance.now(); тяга(0);
    if (!отмена && e.clientY - t.y0 < -А().свайп && сыграть()) return;
    сброситьТягу(el);
  };
  return (
    <div className="fhand-pos" style={{ transform: `translate(${x}px, ${y}px) rotate(${угол}deg)` }}
      onPointerDown={вниз} onPointerMove={движение} onPointerUp={(e) => отпустил(e)} onPointerCancel={(e) => отпустил(e, true)}>
      <div ref={(el) => { (внутр as React.MutableRefObject<HTMLDivElement | null>).current = el; регистрация(ключ, el); }} className="fhand-card">{children}</div>
    </div>
  );
}

/** Горящие глаза демона: раскалённые щели, из внешних уголков рвётся красное пламя (стили .feye*).
 *  Моргают оба сразу; щурятся от ударов; закрыты (оглушён, повержен) — огня нет. Своих глаз на арте нет — закрашены. */
function ГлазаДемона({ сост }: { сост: "open" | "squint" | "closed" }) {
  const глаз = (сторона: "l" | "r", left: string, top: string) => (
    <i className={`feye feye-${сторона}`} style={{ left, top }}>
      <span className="feye-fire">{[0, 1, 2, 3, 4].map((k) => <s key={k} style={{ animationDelay: `${-k * 0.23}s` }} />)}</span>
      <b />
    </i>
  );
  return (
    <div className={`fboss-eyes ${сост}`} aria-hidden>
      {глаз("l", "47.6%", "19.2%")}
      {глаз("r", "52.8%", "19.2%")}
    </div>
  );
}

/** Карта боя для эффекта пепла (CardDust): фон цвета категории, арт, название. */
function рисоватьКартуБоя(id: string) {
  return (ctx: CanvasRenderingContext2D, w: number, h: number) => new Promise<void>((готово) => {
    const к = id === ПОРЧА ? [] : категорииКарты(карта(id)).filter((c) => c !== "base");
    const цвет = ЦВЕТ_КАТ[к.length > 1 ? "mix" : (к[0] ?? "base")];
    const r = w * 0.09;
    ctx.save();
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(0, 0, w, h, r); else ctx.rect(0, 0, w, h); ctx.clip();
    const г = ctx.createLinearGradient(0, 0, 0, h); г.addColorStop(0, цвет); г.addColorStop(1, "#1a0604");
    ctx.fillStyle = г; ctx.fillRect(0, 0, w, h);
    const дорисовать = (img?: HTMLImageElement) => {
      const п = w * 0.08, сторона = w - п * 2;
      if (img) ctx.drawImage(img, п, п * 1.6, сторона, сторона);
      ctx.fillStyle = "#fff"; ctx.font = `900 ${Math.round(w * 0.11)}px sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(ТБ.карты[id] ?? id, w / 2, h * 0.84, w * 0.9);
      ctx.restore(); готово();
    };
    const img = new Image();
    img.onload = () => дорисовать(img); img.onerror = () => дорисовать();
    img.src = `/${АССЕТЫ.папки.бой}card-${id}.webp`;
  });
}

export default function MerchantFight() {
  const { user, change, telegramId } = useUser();
  useNoSwipes();
  const navigate = useNavigate();
  const [safeTop] = useState(getSafeTop());
  const с = состояниеБоя(user);
  задатьУровниКарт(с.up); // прокачка карт: карта(id) везде (бой, рука, лавка) — с уровнем игрока
  const очки = очкиПроклятий(user) as Очки;
  const [бой, setБой] = useState<Бой | null>(null);
  const [итог, setИтог] = useState<null | {
    победа: boolean; стадия: number; награда?: ReturnType<typeof наградаСтадии>;
    hp?: number; выпало?: { свиток: number; оберег: number }; откуп?: boolean; сгорело?: string[];
  }>(null);
  const [сбежал, setСбежал] = useState(false);
  const [вкладка, setВкладка] = useState<Вкладка>("rage");
  const [ждём, setЖдём] = useState(false);
  const [цифры, setЦифры] = useState<Цифра[]>([]);
  const [сдаться, setСдаться] = useState(false);
  const [ушёл, setУшёл] = useState(false);
  const [занято, setЗанято] = useState(false);
  const торгRef = useRef<HTMLDivElement>(null);
  const торгImgRef = useRef<HTMLImageElement>(null);
  const реакцияRef = useRef<HTMLDivElement>(null);
  const аренаRef = useRef<HTMLDivElement>(null);
  const больRef = useRef<HTMLDivElement>(null);
  const [тяга, setТяга] = useState<0 | 1 | 2>(0); // 1 — карту тянут, 2 — над столом (отпустишь — сыграет)
  const игрокRef = useRef<HTMLDivElement>(null);
  const колодаRef = useRef<HTMLDivElement>(null);
  const сбросRef = useRef<HTMLDivElement>(null);
  const сценаRef = useRef<HTMLDivElement>(null);
  const картыEl = useRef(new Map<string, HTMLDivElement>());
  const рукаКлючи = useRef<{ рука: string[]; ключи: string[]; ход: number } | null>(null);
  const бойRef = useRef<Бой | null>(null);
  бойRef.current = бой;
  const занятАнимацией = useRef(false);
  const [скрыта, setСкрыта] = useState<string | null>(null); // карта, которая сейчас летит (в веере её нет)
  const [удар, setУдар] = useState(0); // вспышка торговца при попадании
  const счёт = useRef(0);
  const записано = useRef(false);
  const [жетонОшибка, setЖетонОшибка] = useState<string | null>(null);
  // глаза торговца щурятся от ударов (своих и по нему)
  const [прищур, setПрищур] = useState(false);
  const прищурТ = useRef<number | undefined>(undefined);
  const прищурить = (мс = 480) => { setПрищур(true); window.clearTimeout(прищурТ.current); прищурТ.current = window.setTimeout(() => setПрищур(false), мс); };
  // лавка: окна (что впереди, мой боец, изгнание, путь заново), свёрнутая колода, пепел изгнанной карты
  const [окно, setОкно] = useState<null | "впереди" | "я" | "изгнание" | "заново">(null);
  const [колодаОткрыта, setКолодаОткрыта] = useState(false);
  const [вИзгнание, setВИзгнание] = useState<null | { ключ: string; id: string; что: { база: string } | { купленная: number } }>(null);
  const [пепел, setПепел] = useState<null | { id: string; rect: DOMRect; ключ: string }>(null);
  const картыИзгнания = useRef(new Map<string, HTMLDivElement>());

  // ушёл посреди прошлого боя — поражение (иначе можно перезаходить, пока не повезёт)
  const проверено = useRef(false);
  useEffect(() => {
    if (!user || проверено.current) return;
    проверено.current = true;
    if (с.b) { записатьПоражение(change, с); setУшёл(true); }
  }, [user]);

  // бой закончился — записать результат один раз
  useEffect(() => {
    if (!бой?.итог || записано.current) return;
    записано.current = true;
    const победа = бой.итог === "победа";
    const награда = победа ? наградаСтадии(бой.стадия, повторСтадии(с, бой.стадия)) : undefined;
    хаптикУведомление(победа ? "success" : "error");
    if (победа) {
      // рогалик: здоровье восстанавливается наполовину от потерянного, с торговца могут выпасть предметы
      const выпало = выпалоПредметов(бой.стадия);
      const max = бой.игрок.max, было = Math.max(1, бой.игрок.hp);
      const hp = Math.min(max, было + Math.ceil((max - было) * ПРОКЛЯТЫЕ.бой.восстановление));
      setTimeout(() => setИтог({ победа, стадия: бой.стадия, награда, hp, выпало }), 700);
      записатьПобеду(change, с, награда!, telegramId, (причина) => setЖетонОшибка(причина), бой.игрок.hp, выпало);
      вЛенту({ вид: "проклятая", игра: "merchant", очки: бой.стадия, фишки: награда?.фишки ?? 0, результат: "win", текст: награда?.повтор ? "повтор" : "" });
    } else if (бой.игрок.hp <= 0) {
      вЛенту({ вид: "проклятая", игра: "merchant", очки: бой.стадия, результат: "lose" });
      // здоровье кончилось — можно откупиться (колода цела, 1 HP); пока не выбрал — ничего не пишем (ушёл — поражение, флаг b)
      setTimeout(() => setИтог({ победа, стадия: бой.стадия, откуп: true }), 700);
    } else { setИтог({ победа, стадия: бой.стадия, сгорело: [...с.k] }); записатьПоражение(change, с); вЛенту({ вид: "проклятая", игра: "merchant", очки: бой.стадия, результат: "lose", текст: "сдался" }); } // сдался
  }, [бой?.итог]);

  if (!user) return null;
  if (!проклятыеОткрыты()) return (
    <div className="fight-root flex flex-col items-center justify-center gap-4 p-6 text-center" style={{ paddingTop: safeTop + 20 }}>
      <p className="text-white/70">{ТБ.закрыто}</p>
      <button className="btn btn-secondary" onClick={() => navigate("/games")}>{Т.общее.назад}</button>
    </div>
  );

  // точки для эффектов: грудь торговца, панель игрока
  const грудь = () => {
    const r = торгImgRef.current?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height * 0.42 } : { x: innerWidth / 2, y: innerHeight * 0.3 };
  };
  const яТочка = () => центр(игрокRef.current);
  /** Торговец живой: отшатывается от удара, светится от лечения/брони/злости. */
  const реакция = (вид: "удар" | "блок" | "броня" | "лечение" | "сила" | "яд" | "слабость", сила = 1) => {
    const r = реакцияRef.current, img = торгImgRef.current;
    if (!r || !img) return;
    if (вид === "удар") {
      const k = Math.min(2, сила);
      r.animate([{ transform: "none" }, { transform: `translate(${12 * k}px,${-6 * k}px) rotate(${4 * k}deg) scale(${1 - 0.04 * k})`, offset: 0.14 },
        { transform: `translate(${-3 * k}px,2px) rotate(${-1.2 * k}deg)`, offset: 0.55 }, { transform: "none" }], { duration: 480, easing: "ease-out" });
      img.animate([{ filter: "brightness(5) saturate(0)" }, { filter: "brightness(1.5) sepia(1) saturate(4) hue-rotate(-35deg)", offset: 0.22 }, { filter: "none" }], { duration: 420 });
    }
    if (вид === "блок") {
      r.animate([{ transform: "none" }, { transform: "translate(5px,-2px) scale(.98)", offset: 0.2 }, { transform: "none" }], { duration: 300 });
      img.animate([{ filter: "brightness(2) hue-rotate(180deg) drop-shadow(0 0 20px #6a9cff)" }, { filter: "none" }], { duration: 380 });
    }
    if (вид === "броня") {
      r.animate([{ transform: "none" }, { transform: "scale(.97,1.02)", offset: 0.3 }, { transform: "none" }], { duration: 500, easing: "ease-out" });
      img.animate([{ filter: "drop-shadow(0 0 0 #6a9cff)" }, { filter: "brightness(1.3) drop-shadow(0 0 26px #6a9cff)", offset: 0.3 }, { filter: "none" }], { duration: 700 });
    }
    if (вид === "лечение") {
      r.animate([{ transform: "none" }, { transform: "translateY(-10px) scale(1.03)", offset: 0.4 }, { transform: "none" }], { duration: 760, easing: "ease-in-out" });
      img.animate([{ filter: "none" }, { filter: "brightness(1.35) drop-shadow(0 0 28px #3fdc7a)", offset: 0.4 }, { filter: "none" }], { duration: 900 });
    }
    if (вид === "сила") {
      r.animate([{ transform: "none" }, { transform: "scale(1.07) translateY(-4px)", offset: 0.25 }, { transform: "scale(1.03)", offset: 0.6 }, { transform: "none" }], { duration: 700, easing: "ease-out" });
      img.animate([{ filter: "none" }, { filter: "brightness(1.3) saturate(1.6) drop-shadow(0 0 30px #ff3a12)", offset: 0.3 }, { filter: "none" }], { duration: 900 });
    }
    if (вид === "яд") img.animate([{ filter: "none" }, { filter: "hue-rotate(80deg) brightness(1.2) drop-shadow(0 0 18px #9cff5a)", offset: 0.3 }, { filter: "none" }], { duration: 700 });
    if (вид === "слабость") {
      r.animate([{ transform: "none" }, { transform: "scale(1.02,.95) translateY(6px)", offset: 0.35 }, { transform: "none" }], { duration: 640, easing: "ease-in-out" });
      img.animate([{ filter: "none" }, { filter: "saturate(.3) brightness(.8) drop-shadow(0 0 16px #5f8cff)", offset: 0.35 }, { filter: "none" }], { duration: 760 });
    }
  };

  /** Числа над бойцами и эффекты всего, что случилось за действие (журнал боя). было — состояние до действия. */
  const показать = (б: Бой, было?: Бой) => {
    // сколько урона прошло сквозь броню (в журнале — урон до брони)
    const броня = { торг: было?.торг.броня ?? 0, игрок: было?.игрок.броня ?? 0 };
    const сквозь = б.журнал.map((с) => {
      if (с.что !== "урон" && с.что !== "шипы") return с.n;
      const вБроню = Math.min(броня[с.кто], с.n); броня[с.кто] -= вБроню;
      return с.n - вБроню;
    });
    const нов = б.журнал.map((с0, k) => {
      const с = { ...с0, n: с0.что === "урон" || с0.что === "шипы" ? сквозь[k] : с0.n };
      const знак = с.что === "урон" || с.что === "яд" || с.что === "шипы" ? "−" : "+";
      const текст = с.что === "оглушение" ? "" : с.что === "крит" ? ТБ.крит(шансКрита(б)) : с.что === "уклон" ? (с.n ? `+${с.n}` : "") : с.что === "порча" ? `🃏 +${с.n}` : с.что === "слабость" ? `Слабость ${с.n}` : с.что === "сила" ? `Сила +${с.n}` : с.n ? `${знак}${с.n}` : "";
      return { id: ++счёт.current, кто: с.кто, текст, класс: `ff-${с.что}${с.что === "урон" && с.n >= 12 ? " ff-big" : ""}${с.крит ? " ff-crit" : ""}` };
    }).filter((ц) => ц.текст);
    if (нов.length) {
      setЦифры((ц) => [...ц, ...нов]);
      setTimeout(() => setЦифры((ц) => ц.filter((x) => !нов.includes(x))), 1200);
    }
    const слой = сценаRef.current;
    const г = грудь(), я = яТочка();
    for (let k = 0; k < б.журнал.length; k++) {
      const с = б.журнал[k];
      if (с.кто === "торг") {
        if ((с.что === "урон" || с.что === "шипы") && с.n > 0) {
          if (сквозь[k] <= 0) {
            // всё ушло в броню торговца
            реакция("блок");
            искры(слой, г.x, г.y, { n: 12, цвета: ["#bcd2ff", "#6a9cff", "#fff"], разлёт: 70 });
            эффект(слой, г.x, г.y, "fx-shield");
            хаптик("medium");
            continue;
          }
          const сила = Math.min(2, 0.6 + сквозь[k] / 12) * (с.крит ? 1.4 : 1);
          реакция("удар", сила);
          прищурить();
          if (с.крит) {
            эффект(слой, г.x, г.y - 50, "fx-label fx-label-crit", ТБ.критНадпись, 900);
            искры(слой, г.x, г.y, { n: 26, цвета: ["#fff6c8", "#ffd23a", "#fff"], разлёт: 150, размер: [3, 9] });
            хаптикУведомление("warning");
          }
          искры(слой, г.x, г.y, { n: Math.round(12 + 8 * сила), цвета: ["#fff6c8", "#ffb03a", "#ff5a1a", "#fff"], разлёт: 70 + 40 * сила, размер: [3, 8] });
          эффект(слой, г.x, г.y, "fx-slash");
          эффект(слой, г.x, г.y, "fx-ring");
          трясти(аренаRef.current, 4 + 4 * сила, 300);
          хаптик("heavy");
        }
        if (с.что === "оглушение") {
          // после надписи «КРИТ!» — выше и чуть позже, чтобы не налезали
          setTimeout(() => {
            эффект(слой, г.x, г.y - 120, "fx-label fx-label-stun", ТБ.оглушёнНадпись, 1300);
            эффект(слой, г.x, г.y - 95, "fx-stun", "", 1300);
          }, 280);
          трясти(аренаRef.current, 12, 420);
        }
        if (с.что === "яд" && с.n > 0) { реакция("яд"); искры(слой, г.x, г.y, { n: 12, цвета: ["#b6ff7a", "#5adf3a"], разлёт: 50, вверх: 50, мс: 800 }); }
        if (с.что === "слабость") { реакция("слабость"); искры(слой, г.x, г.y, { n: 12, цвета: ["#9ad0ff", "#5f8cff"], разлёт: 60, мс: 700 }); }
        if (с.что === "броня") { реакция("броня"); эффект(слой, г.x, г.y, "fx-shield"); }
        if (с.что === "лечение") { реакция("лечение"); искры(слой, г.x, г.y + 40, { n: 16, цвета: ["#6aff9a", "#c8ffd8"], разлёт: 60, вверх: 90, мс: 900 }); }
        if (с.что === "сила") { реакция("сила"); эффект(слой, г.x, г.y, "fx-ring fx-ring-red"); искры(слой, г.x, г.y + 30, { n: 18, цвета: ["#ff3a12", "#ffb03a"], разлёт: 70, вверх: 80, мс: 800 }); }
      } else {
        if (с.что === "урон" && сквозь[k] > 0) {
          трясти(аренаRef.current, 10, 380); трясти(игрокRef.current, 8, 320); хаптик("heavy");
          больRef.current?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 0 }], { duration: 520 });
          искры(слой, я.x, я.y - 10, { n: 16, цвета: ["#ff5a3a", "#ffb03a", "#fff"], разлёт: 90 });
        }
        if (с.что === "уклон" && с.n === 0) { эффект(слой, я.x, я.y - 30, "fx-label fx-label-dodge", ТБ.уклон, 900); хаптик("light"); }
        if (с.что === "уклон" && с.n > 0) искры(слой, я.x, я.y, { n: 10, цвета: ["#e0f0ff", "#9ad0ff"], разлёт: 70, мс: 500 });
        if (с.что === "броня" && с.n > 0) { эффект(слой, я.x, я.y - 6, "fx-shield"); искры(слой, я.x, я.y, { n: 12, цвета: ["#bcd2ff", "#6a9cff"], разлёт: 70 }); }
        if (с.что === "лечение") искры(слой, я.x, я.y, { n: 16, цвета: ["#6aff9a", "#c8ffd8"], разлёт: 70, вверх: 70, мс: 900 });
        if (с.что === "сила") искры(слой, я.x, я.y, { n: 14, цвета: ["#ffb37a", "#ff5a1a"], разлёт: 70, вверх: 50 });
        if (с.что === "крит") искры(слой, я.x, я.y, { n: 14, цвета: ["#ffd23a", "#fff6c8"], разлёт: 70, вверх: 50 });
        if (с.что === "шипы") искры(слой, я.x, я.y, { n: 12, цвета: ["#9cff5a", "#3fdc7a"], разлёт: 60 });
        if (с.что === "порча") { const с2 = центр(сбросRef.current); искры(слой, с2.x, с2.y, { n: 14, цвета: ["#e090ff", "#b45ad8"], разлёт: 50, вверх: 40 }); }
      }
    }
  };

  /** Разыграть карту: выхватывается из веера (или с того места, куда её дотянули), взлетает к центру, бьёт торговца (или уходит в игрока), улетает в сброс. */
  const играть = (i: number, ключ: string): boolean => {
    const б = бойRef.current;
    if (!б || ждём || занятАнимацией.current || б.итог || !можноСыграть(б, i)) { хаптик("light"); return false; }
    const el = картыEl.current.get(ключ);
    const сцена = сценаRef.current;
    const id = б.рука[i];
    const нов = сыграть(б, i);
    const атака = картаАтаки(id);
    хаптик("medium");
    занятАнимацией.current = true;
    const применить = () => {
      setБой(нов); показать(нов, б); setСкрыта(null);
      if (атака) setУдар((x) => x + 1);
      занятАнимацией.current = false;
      // ходить больше нечем — ход заканчивается сам
      if (!нов.итог && нов.рука.every((_, k) => !можноСыграть(нов, k))) setTimeout(() => ход(), А().паузаПередКонцом);
    };
    if (!el || !сцена) { применить(); return true; }
    const r = el.getBoundingClientRect();
    const w0 = el.offsetWidth || r.width, h0 = el.offsetHeight || r.height;
    const s0 = r.width / w0;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const копия = el.cloneNode(true) as HTMLDivElement;
    копия.className = "fhand-fly";
    копия.style.translate = ""; копия.style.rotate = ""; копия.style.scale = ""; копия.style.transition = "";
    Object.assign(копия.style, { left: `${cx - w0 / 2}px`, top: `${cy - h0 / 2}px`, width: `${w0}px`, height: `${h0}px` });
    сцена.appendChild(копия);
    setСкрыта(ключ);
    const сер = { x: innerWidth / 2 - cx, y: innerHeight * 0.46 - cy };
    const цель = атака ? грудь() : яТочка();
    const ц = { x: цель.x - cx, y: цель.y - cy };
    const сб = центр(сбросRef.current);
    const с2 = { x: сб.x - cx, y: сб.y - cy };
    const t = А().розыгрыш;
    const ан = копия.animate([
      { transform: `translate(0,0) scale(${s0})`, offset: 0 },
      { transform: `translate(${сер.x * 0.3}px, ${Math.min(-40, сер.y * 0.3)}px) scale(1.25) rotate(-4deg)`, offset: 0.16 },
      { transform: `translate(${сер.x}px, ${сер.y}px) scale(1.45) rotate(0)`, offset: 0.4 },
      { transform: `translate(${сер.x}px, ${сер.y + (атака ? 18 : -6)}px) scale(${атака ? 1.52 : 1.5}) rotate(${атака ? -6 : 0}deg)`, offset: 0.52 },
      атака
        ? { transform: `translate(${ц.x}px, ${ц.y}px) scale(.85) rotate(10deg)`, offset: 0.64, opacity: 1 }
        : { transform: `translate(${ц.x}px, ${ц.y}px) scale(.6) rotate(0)`, offset: 0.64, opacity: 0.85 },
      { transform: `translate(${(ц.x + с2.x) / 2}px, ${Math.min(ц.y, с2.y) - 40}px) scale(.45) rotate(90deg)`, offset: 0.84, opacity: 0.8 },
      { transform: `translate(${с2.x}px, ${с2.y}px) scale(.2) rotate(180deg)`, offset: 1, opacity: 0 },
    ], { duration: t, easing: "cubic-bezier(.45,.05,.4,1)", fill: "forwards" });
    // импакт: в момент удара карта на миг замирает (стоп-кадр)
    setTimeout(() => { применить(); if (атака) { ан.pause(); setTimeout(() => ан.play(), А().стопКадр); } }, t * 0.64);
    ан.onfinish = () => копия.remove();
    return true;
  };
  /** Конец хода: оставшиеся карты веером улетают в сброс, торговец делает свой ход, потом сдаётся новая рука. */
  const ход = () => {
    const б = бойRef.current;
    if (!б || б.итог || занятАнимацией.current) return;
    занятАнимацией.current = true;
    setЖдём(true);
    const сб = центр(сбросRef.current);
    const карты = [...картыEl.current.values()];
    карты.forEach((el, k) => {
      const я = центр(el);
      el.animate([
        { transform: "none", opacity: 1 },
        { transform: `translate(${(сб.x - я.x) * 0.4}px, -30px) rotate(${10 + k * 6}deg) scale(.9)`, offset: 0.35 },
        { transform: `translate(${сб.x - я.x}px, ${сб.y - я.y}px) rotate(${120 + k * 20}deg) scale(.2)`, opacity: 0 },
      ], { duration: А().сброс, delay: k * А().шагСброса, easing: "cubic-bezier(.5,0,.6,1)", fill: "forwards" });
    });
    const послеСброса = А().сброс + карты.length * А().шагСброса;
    setTimeout(() => {
      const т = торгRef.current;
      const атака = б.намерение.вид === "атака" || б.намерение.вид === "атакаБроня" || б.намерение.вид === "тяжёлая";
      const тяжело = б.намерение.вид === "тяжёлая";
      const мс = А().торговец * (тяжело ? 1.4 : 1);
      if (атака) прищурить(мс * 1.5);
      if (т && атака) т.animate([
        { transform: "none" },
        { transform: `translateY(-${тяжело ? 22 : 12}px) scale(${тяжело ? 0.93 : 0.96}) rotate(-2deg)`, offset: 0.4 },
        { transform: `translateY(${тяжело ? 90 : 60}px) scale(${тяжело ? 1.32 : 1.2})`, offset: 0.62 },
        { transform: `translateY(${тяжело ? 80 : 54}px) scale(${тяжело ? 1.3 : 1.18})`, offset: 0.72 },
        { transform: "none" },
      ], { duration: мс * 1.5, easing: "cubic-bezier(.5,0,.3,1)" });
      setTimeout(() => {
        const до = бойRef.current!;
        const нов = конецХода(до);
        setБой(нов); показать(нов, до);
        // парирование: броня приняла удар
        if (атака) {
          const удары = нов.журнал.filter((с) => с.кто === "игрок" && с.что === "урон").reduce((a, с) => a + с.n, 0);
          const лечение = нов.журнал.filter((с) => с.кто === "игрок" && с.что === "лечение").reduce((a, с) => a + с.n, 0);
          const потерял = Math.max(0, до.игрок.hp - (нов.игрок.hp - лечение));
          const блок = Math.min(до.игрок.броня, удары - потерял);
          if (блок > 0) {
            const я = яТочка();
            эффект(сценаRef.current, я.x, я.y - 6, "fx-shield fx-shield-big");
            эффект(сценаRef.current, я.x, я.y - 40, `fx-label ${потерял ? "" : "fx-label-parry"}`, потерял ? ТБ.блок(блок) : ТБ.парировал, 1000);
            искры(сценаRef.current, я.x, я.y - 10, { n: 22, цвета: ["#e8f0ff", "#6a9cff", "#fff"], разлёт: 110, размер: [2, 6] });
            if (!потерял) { трясти(аренаRef.current, 5, 220); хаптик("heavy"); }
          }
        }
        setTimeout(() => { setЖдём(false); занятАнимацией.current = false; }, А().раздача * 0.6 + нов.рука.length * А().шагРаздачи);
      }, атака ? мс * 1.5 * 0.62 : 200);
    }, послеСброса);
  };
  const вБой = async () => {
    if (занято || путьПройден(с)) return;
    setЗанято(true);
    try { await боемНачат(change, с); } finally { setЗанято(false); }
    записано.current = false; setИтог(null); setСдаться(false); setЖетонОшибка(null);
    setБой(начатьБой(с.s, колодаИгрока(с), входВБой(с))); // рогалик: здоровье, энергия и бусты из лавки
    setСбежал(false);
    хаптик("heavy");
  };
  const купить = async (id: string) => {
    if (занято) return;
    if (с.k.length >= ПРОКЛЯТЫЕ.бой.максКупленных || !хватает(очки, id)) { хаптик("light"); return; }
    setЗанято(true); хаптик("medium");
    try { await купитьКарту(change, с, id); вЛенту({ вид: "прочее", игра: "merchant-shop", текст: `card:${id}`, очки: с.s }); } finally { setЗанято(false); }
  };
  const зелье = async (з: Зелье) => {
    if (занято) return;
    if (!хватаетНа(очки, ценаЗелья(с, з))) { хаптик("light"); return; }
    setЗанято(true); хаптик("medium");
    try { await купитьЗелье(change, с, з); вЛенту({ вид: "прочее", игра: "merchant-shop", текст: `potion:${з}`, очки: с.s }); } finally { setЗанято(false); }
  };
  const прокачать = async (id: string) => {
    if (занято) return;
    if (!хватаетНа(очки, ценаПрокачки(с, id))) { хаптик("light"); return; }
    setЗанято(true); хаптик("medium");
    try { await прокачатьКарту(change, с, id); вЛенту({ вид: "прочее", игра: "merchant-shop", текст: `up:${id}:${уровеньКартыИгрока(с, id) + 1}`, очки: с.s }); } finally { setЗанято(false); }
  };
  const изгнать = async (что: { база: string } | { купленная: number }) => {
    if (занято) return;
    setЗанято(true); хаптик("heavy");
    try { await изгнатьКарту(change, с, что); } finally { setЗанято(false); }
  };
  const откуп = async (чем: "хэпэшки" | "оберег" | "нет") => {
    if (занято) return;
    setЗанято(true);
    try {
      if (чем === "нет") {
        const сгорело = [...с.k];
        await записатьПоражение(change, с);
        setИтог((и) => (и ? { ...и, откуп: false, сгорело } : и));
        return;
      }
      await откупиться(change, с, чем); setСбежал(true); хаптикУведомление("success");
      // статистика рогалика в админке: откуп (чем) на этой стадии
      вЛенту({ вид: "прочее", игра: "merchant-buyout", текст: чем === "оберег" ? "amulet" : "hearts", очки: с.s, хэпэшки: чем === "оберег" ? 0 : -ценаОткупа(с.s) });
    } finally { setЗанято(false); }
    setБой(null); setИтог(null);
  };
  const вернуть = async (i: number) => {
    if (занято || !с.v) return;
    setЗанято(true); хаптик("light");
    try { await вернутьКарту(change, с, i); } finally { setЗанято(false); }
  };

  // ===== БОЙ =====
  if (бой) {
    const т = бой.торг, и = бой.игрок;
    const вид = бой.намерение.вид;
    const заряд = вид === "замах" || вид === "тяжёлая";
    return (
      <div className={`fight-root farena ${и.hp > 0 && и.hp <= и.max * ПРОКЛЯТЫЕ.бой.малоHP ? "low-hp" : ""}`}>
        {/* мало здоровья — красная пульсирующая виньетка (стили .flow-vignette) */}
        <div className="flow-vignette" aria-hidden />
        <ПодробноКарты />
        {/* фон: бесконечная пустота — пол уходит в темноту, кольца-порталы, туман, угли */}
        <div className="fvoid" aria-hidden>
          <div className="fvoid-rings">{[0, 1, 2, 3, 4, 5].map((k) => <i key={k} style={{ animationDelay: `${-k * 1.5}s` }} />)}</div>
          <div className="fvoid-floor" />
          <div className="fvoid-fog" />
          <div className="fvoid-embers" />
        </div>
        <div ref={больRef} className="fhurt" aria-hidden />
        <div ref={аренаRef} className="relative z-10 flex h-full flex-col" style={{ paddingTop: safeTop + 6 }}>
          {/* над торговцем: его арт заходит под кнопку и перехватывал нажатия */}
          <div className="relative z-20 flex items-center justify-between px-3">
            <button className="fight-give" onClick={() => { if (!сдаться) { setСдаться(true); setTimeout(() => setСдаться(false), 2500); return; } записано.current = false; setБой((б) => (б ? { ...б, итог: "поражение" } : б)); }}>
              {сдаться ? "Точно? Колода сгорит" : "Сдаться"}
            </button>
          </div>

          {/* торговец — живой */}
          <div className="fboss-zone">
            <НамерениеВид н={бой.намерение} б={бой} />
            <div ref={торгRef} className={`fboss ${т.hp <= 0 ? "dead" : ""} ${заряд ? "charge" : ""} ${т.броня > 0 ? "armored" : ""} ${т.яд > 0 ? "poisoned" : ""} ${т.сила > 0 ? "angry" : ""}`}>
              <div className="fboss-aura" />
              <div ref={реакцияRef} className="fboss-react">
                <div className="fboss-idle">
                  <div className="fboss-body">
                    <img ref={торгImgRef} src={ПРОКЛЯТЫЕ.бой.артТорговца} alt="" draggable={false} className="fboss-img"
                      onError={(e) => { (e.currentTarget as HTMLImageElement).src = `/assets/characters/${АССЕТЫ.персонажи.обмен}`; }} />
                    {/* горящие глаза демона — по месту глаз на арте (свои глаза на арте закрашены) */}
                    <ГлазаДемона сост={т.hp <= 0 || вид === "оглушён" ? "closed" : прищур ? "squint" : "open"} />
                  </div>
                </div>
              </div>
              <div className="fboss-shield" />
              {удар > 0 && <span key={удар} className="fhit-flash" aria-hidden />}
              {цифры.filter((ц) => ц.кто === "торг").map((ц, k) => <span key={ц.id} className={`ffloat ${ц.класс}`} style={{ left: `${50 + ((k * 17) % 30) - 15}%` }}>{ц.текст}</span>)}
            </div>
          </div>

          {/* табличка торговца */}
          <div className="fplate">
            <div className="fplate-top"><b>{ТБ.имяТорговца}</b><span>{ТБ.стадия(бой.стадия)}</span></div>
            <Полоса hp={т.hp} max={т.max} броня={т.броня} класс="enemy" />
            <div className="fstatus">
              {т.яд > 0 && <span className="st-yad"><ИконкаБоя вид="яд" размер={13} /> {ТБ.статусы.яд} {т.яд}</span>}
              {т.сила > 0 && <span className="st-sila"><ИконкаБоя вид="злость" размер={13} /> {ТБ.статусы.сила} {т.сила}</span>}
              {т.слабость > 0 && <span className="st-slab"><ИконкаБоя вид="слабость" размер={13} /> {ТБ.статусы.слабость} {т.слабость}</span>}
            </div>
          </div>

          {/* рука — веером; над ней «стол», куда смахивают карту */}
          {(() => {
            const ключи = ключиРуки(рукаКлючи.current, бой.рука, бой.ход);
            рукаКлючи.current = { рука: бой.рука, ключи, ход: бой.ход };
            const живые = new Set(ключи);
            for (const к of [...картыEl.current.keys()]) if (!живые.has(к)) картыEl.current.delete(к);
            const видимые = ключи.map((к, i) => ({ к, i })).filter((x) => x.к !== скрыта);
            const n = видимые.length;
            const w = Math.min(92, innerWidth * 0.23);
            const шаг = n > 1 ? Math.min(w * 0.9, (Math.min(innerWidth, 480) - 30 - w) / (n - 1)) : 0;
            return (
              <div className="fight-hand">
                <div className={`ftable ${тяга ? "drag" : ""} ${тяга === 2 ? "on" : ""}`} aria-hidden>
                  <span>{тяга === 2 ? ТБ.наСтол : бой.ход === 1 && !тяга ? ТБ.подсказкаСвайп : ""}</span>
                </div>
                {видимые.map(({ к, i }, j) => {
                  const о = j - (n - 1) / 2;
                  const можно = !ждём && можноСыграть(бой, i);
                  return (
                    <КартаВРуке key={к} ключ={к} колода={колодаRef} задержка={j * А().шагРаздачи}
                      x={о * шаг} y={о * о * 3} угол={о * 3} можно={можно}
                      сыграть={() => играть(i, к)} тяга={setТяга}
                      регистрация={(ключ, el) => { if (el) картыEl.current.set(ключ, el); else картыEl.current.delete(ключ); }}>
                      <Карта id={бой.рука[i]} б={бой} w={w} тусклая={!можно} onClick={() => играть(i, к)} />
                    </КартаВРуке>
                  );
                })}
              </div>
            );
          })()}

          {/* панель игрока */}
          {/* панель игрока: энергия и статусы сверху, здоровье во всю ширину, внизу — добор · конец хода · сброс */}
          <div ref={игрокRef} className="fhud">
            {цифры.filter((ц) => ц.кто === "игрок").map((ц, k) => <span key={ц.id} className={`ffloat ${ц.класс}`} style={{ left: `${40 + ((k * 23) % 30)}%`, top: -24 }}>{ц.текст}</span>)}
            <div className="fhud-top">
              <div className={`forb ${бой.энергия ? "" : "empty"}`} title={ТБ.энергия}>
                <b>{бой.энергия}</b><small>/{бой.энергияХода}</small>
              </div>
              <div className="min-w-0 flex-1">
                <div className="fhud-name">{ТБ.ты}</div>
                <div className="fstatus fstatus-left">
                  {и.уклон > 0 && <span className="st-uklon"><ИконкаБоя вид="уклон" размер={13} /> {и.уклон}</span>}
                  {и.шипы > 0 && <span className="st-ship"><ИконкаБоя вид="шипы" размер={13} /> {и.шипы}</span>}
                  {и.сила > 0 && <span className="st-sila"><ИконкаБоя вид="сила" размер={13} /> {и.сила}</span>}
                  {бой.броняХода > 0 && <span className="st-ship"><ИконкаБоя вид="броня" размер={13} /> +{бой.броняХода}/ход</span>}
                  {и.реген.ходов > 0 && <span className="st-regen"><ИконкаБоя вид="реген" размер={13} /> {и.реген.n}×{и.реген.ходов}</span>}
                  <span className="st-crit"><ИконкаБоя вид="крит" размер={13} /> {шансКрита(бой)}%</span>
                </div>
              </div>
            </div>
            <Полоса hp={и.hp} max={и.max} броня={и.броня} класс="me" />
            <div className="fhud-bottom">
              <div ref={колодаRef} className="fpile" title={ТБ.добор(бой.добор.length)}><span /><b>{бой.добор.length}</b></div>
              <button className="fight-end fhud-end" disabled={ждём || !!бой.итог} onClick={ход}>{ТБ.конецХода}</button>
              <div ref={сбросRef} className="fpile fpile-discard" title={ТБ.сброс(бой.сброс.length)}><span /><b>{бой.сброс.length}</b></div>
            </div>
          </div>
        </div>
        <div ref={сценаRef} className="fhand-stage" aria-hidden />

        {итог?.откуп && (() => {
          // откуп: две карточки — хэпэшками (цена по силе игрока) и оберегом; ниже — принять поражение
          const цена = ценаОткупа(итог.стадия), хватит = (user.hearts ?? 0) >= цена, ТО = ТБ.откуп, оберегов = с.ob ?? 0;
          return (
            <div className="fend lose">
              <h2 className="fend-title" data-t={ТО.заголовок}><span>{ТО.заголовок}</span></h2>
              <p className="fend-sub">{ТО.текст}</p>
              <div className="ftrophies fransom">
                <button className="ftrophy ft-red" style={{ ["--i" as string]: 0 }} disabled={занято || !хватит} onClick={() => откуп("хэпэшки")}>
                  <span className="ftrophy-art"><Картинка путь={`${АССЕТЫ.папки.бой}item-ransom.webp`} fallback={<span className="ftrophy-ico"><ИконкаБоя вид="hp" размер="100%" /></span>} /></span>
                  <b className="ftrophy-name">{ТО.откупитьсяНазв}</b>
                  <span className="ftrophy-price"><Эм размер={13}>{хватит ? ТО.цена(цена) : ТО.мало(цена)}</Эм></span>
                </button>
                {оберегов > 0 && (
                  <button className="ftrophy ft-teal" style={{ ["--i" as string]: 1 }} disabled={занято} onClick={() => откуп("оберег")}>
                    <span className="ftrophy-art"><Картинка путь={`${АССЕТЫ.папки.бой}item-amulet.webp`} fallback={<span className="ftrophy-ico"><ИконкаБоя вид="оберег" размер="100%" /></span>} /></span>
                    <b className="ftrophy-name">{ТБ.предметы.оберег}</b>
                    <span className="ftrophy-price">{ТО.оберегЕсть(оберегов)}</span>
                  </button>
                )}
              </div>
              <button className="fend-skip" disabled={занято} onClick={() => откуп("нет")}>{ТО.нет}</button>
            </div>
          );
        })()}
        {итог && !итог.откуп && итог.победа && (() => {
          // победа: крупный заголовок и карточки наград с артом (Трофеи)
          const н = итог.награда, ТР = ТБ.трофеи, список: Трофей[] = [];
          if (н?.повтор) список.push({ ключ: "повтор", арт: "repeat", тон: "grey", значок: <ИконкаБоя вид="путь" размер="100%" />, название: ТР.повтор, подпись: ТР.повторПодпись });
          else if (н) {
            список.push({ ключ: "фишки", арт: "chips", тон: "gold", значок: <Иконка имя="фишки" размер={48} />, название: ТР.фишки, число: `+${формат(н.фишки)}` });
            // табличка без числа (item-bonus-blank.webp), процент пишет игра — он растёт со стадией
            const табличка = (ключ: string, доля: number, название: string, подпись: string, тон = "amber") =>
              список.push({ ключ, арт: "bonus-blank", тон, значок: <ИконкаБоя вид="mix" размер="100%" />, название, подпись, надпись: `+${Math.round(доля * 100)}%` });
            if (н.навсегда) табличка("навсегда", н.навсегда, ТР.навсегда, ТР.навсегдаПодпись, "gold");
            if (н.бонус) табличка("бонус", н.бонус, ТР.бонус, ТР.бонусПодпись(Math.round(н.бонус * 100), н.минут / 60));
          }
          if (н?.очки) список.push({ ключ: "очки", арт: "curse-points", тон: "red", название: ТР.очки, число: `+${н.очки}`, подпись: ТР.очкиПодпись,
            значок: <span className="ftrophy-cats">{КАТЕГОРИИ.map((к) => <i key={к} className={`fc-${к}`}><ИконкаБоя вид={к} размер="100%" /></i>)}</span> });
          if (н?.жетон) список.push({ ключ: "жетон", арт: `token-${н.жетон}`, тон: жетонОшибка ? "grey" : "red", значок: <ИконкаБоя вид={н.жетон === "safe" ? "shadow" : "цепь"} размер="100%" />, название: ТР.жетон[н.жетон], подпись: жетонОшибка ? ТР.жетонНет : ТР.жетонПодпись });
          for (const п of ["свиток", "оберег"] as const) if (итог.выпало?.[п])
            список.push({ ключ: п, арт: п === "свиток" ? "scroll" : "amulet", тон: п === "свиток" ? "violet" : "teal", значок: <ИконкаБоя вид={п} размер="100%" />, название: ТБ.предметы[п], подпись: ТР.предметПодпись[п] });
          if (итог.hp !== undefined) список.push({ ключ: "hp", арт: "heal", тон: "rose", значок: <ИконкаБоя вид="hp" размер="100%" />, название: ТР.здоровье, число: `${итог.hp}/${бой.игрок.max}`, подпись: ТР.здоровьеПодпись });
          return (
            <div className="fend win">
              <h2 className="fend-title" data-t={ТБ.победаКрупно}><span>{ТБ.победаКрупно}</span></h2>
              <p className="fend-sub">{ТБ.стадияПройдена(итог.стадия)}</p>
              {!н?.повтор && <p className="fend-note">{ТБ.доходОчков(множительЗаСтадии(итог.стадия))}</p>}
              <Трофеи список={список} />
              {жетонОшибка && <p className="mt-2 text-center text-[11px] text-orange-300">{ТБ.жетонНеВыдан(жетонОшибка)}</p>}
              <button className="fight-end fend-btn" onClick={() => { setБой(null); setИтог(null); }}>{ТБ.кЛавке}</button>
            </div>
          );
        })()}
        {итог && !итог.откуп && !итог.победа && (
          // поражение: купленные карты сгорают у игрока на глазах (снизу вверх, с огнём по кромке)
          <div className="fend lose">
            <h2 className="fend-title" data-t={ТБ.поражениеКрупно}><span>{ТБ.поражениеКрупно}</span></h2>
            <p className="fend-sub">{итог.сгорело?.length ? ТБ.сгорелоКарт(итог.сгорело.length) : ТБ.сгорелоНет}</p>
            {!!итог.сгорело?.length && (
              <div className="fburn-row">
                {итог.сгорело.slice(0, 8).map((id, i) => (
                  <div key={i} className="fburn" style={{ ["--i" as string]: i, ["--n" as string]: Math.min(8, итог.сгорело!.length) }}>
                    <Карта id={id} w={64} />
                  </div>
                ))}
              </div>
            )}
            <p className="fend-note">{ТБ.поражениеОсталось}</p>
            <button className="fight-end fend-btn" onClick={() => { setБой(null); setИтог(null); }}>{ТБ.кЛавке}</button>
          </div>
        )}
      </div>
    );
  }

  // ===== ЛАВКА =====
  const т = торговецСтадии(с.s);
  const повтор = повторСтадии(с);
  const н = наградаСтадии(с.s, повтор);
  const товары = вкладка === "potions" || вкладка === "upgrade" ? [] : вЛавке().filter((id) => {
    const к = категорииКарты(карта(id));
    return вкладка === "mix" ? к.length > 1 : к.length === 1 && к[0] === вкладка;
  }).sort((a, b) => карта(a).цена - карта(b).цена);
  const полна = с.k.length >= ПРОКЛЯТЫЕ.бой.максКупленных;
  const колода = колодаИгрока(с);
  const можноИзгнать = (с.sv ?? 0) > 0 && колода.length > ПРОКЛЯТЫЕ.бой.минКолода;
  const крит = ПРОКЛЯТЫЕ.бой.крит.шанс + критИгрока(с);
  // изгнание: свиток сжигает выбранную карту — она рассыпается пеплом, как карта-усилитель в слоте
  const сжечь = async () => {
    if (!вИзгнание || занято) return;
    const el = картыИзгнания.current.get(вИзгнание.ключ);
    if (el) setПепел({ id: вИзгнание.id, rect: el.getBoundingClientRect(), ключ: вИзгнание.ключ });
    const что = вИзгнание.что, последний = (с.sv ?? 0) <= 1;
    setВИзгнание(null);
    хаптик("heavy");
    // карта гаснет на месте и рассыпается; колода перестраивается, когда пепел почти разлетелся
    await new Promise((r) => setTimeout(r, 750));
    if (последний) setОкно(null);
    await изгнать(что);
    setПепел((п) => (п ? { ...п, ключ: "" } : п)); // ключи карт сдвинулись — больше ничего не прятать
  };
  const заново = async () => {
    if (занято) return;
    setЗанято(true); хаптик("heavy");
    try { await начатьПутьЗаново(change, с); } finally { setЗанято(false); }
    setОкно(null);
  };
  const Н2 = ТБ.впереди;
  return (
    <div className="fight-root overflow-y-auto">
      <div className="fight-embers" aria-hidden />
      <ПодробноКарты />
      {пепел && <CardDust id={пепел.id} rect={пепел.rect} нарисовать={рисоватьКартуБоя(пепел.id)} onDone={() => setПепел(null)} />}
      <div className="relative z-10 px-4 pb-28" style={{ paddingTop: safeTop + 8 }}>
        <div className="flex items-center justify-between">
          <button className="btn btn-secondary !px-3 !py-2 text-sm" onClick={() => navigate("/games")}>{Т.общее.назад}</button>
          <button className="fight-stage" onClick={() => setОкно("впереди")}>{путьПройден(с) ? ТБ.путьПройден : ТБ.стадия(с.s)} ›</button>
        </div>
        {ушёл && <p className="mt-3 rounded-xl bg-red-900/50 px-3 py-2 text-xs text-red-100">{ТБ.ушёл}</p>}
        {сбежал && <p className="mt-3 rounded-xl bg-amber-900/50 px-3 py-2 text-xs text-amber-100">{ТБ.откуп.сбежал}</p>}

        <button className="fight-boss-card mt-3 w-full text-left" onClick={() => setОкно("впереди")}>
          <img src={ПРОКЛЯТЫЕ.бой.артТорговца} alt="" draggable={false} className="boss-bust" />
          <div className="relative">
            <div className="text-lg font-black">{ТБ.название}</div>
            <div className="flex items-center gap-1 text-sm text-white/70"><ИконкаБоя вид="hp" размер={14} /> {т.hp} · <ИконкаБоя вид="урон" размер={14} /> {Math.round(т.урон)}</div>
            <div className="mt-1 text-[12px] font-bold text-amber-200">
              {путьПройден(с) ? <span className="text-emerald-300">{ТБ.путьПройденТекст(ПРОКЛЯТЫЕ.бой.максСтадия, Math.round(ПРОКЛЯТЫЕ.бой.награда.бонусНавсегда * 100))}</span>
                : н.повтор ? <span className="text-white/55">{Н2.пройдена}</span>
                : н.бонус ? ТБ.наградаПятая(формат(н.фишки), Math.round(н.бонус * 100), н.минут / 60) : ТБ.награда(формат(н.фишки))}
              {!путьПройден(с) && <span className="block text-[11px] text-white/75"><Эм размер={12}>{ТБ.наградаОчки(н.очки)}</Эм></span>}
              {н.навсегда > 0 && !путьПройден(с) && <span className="block">{ТБ.наградаНавсегда(Math.round(н.навсегда * 100))}</span>}
              {н.жетон && !путьПройден(с) && <span className="block text-red-200"><Эм размер={13}>{ТБ.жетон[н.жетон]}</Эм></span>}
            </div>
            <div className="mt-0.5 text-[11px] text-white/45">{ТБ.лучшая(с.best)}</div>
            {с.best > 0 && <div className="text-[11px] font-bold text-orange-200">{ТБ.доходОчков(множительЗаСтадии(с.best))}</div>}
          </div>
        </button>

        {/* рогалик: здоровье игрока между боями, энергия, крит, бусты, предметы; тап — что это всё значит */}
        <button className="fshop-me mt-3 w-full text-left" onClick={() => setОкно("я")}>
          <div className="flex items-center justify-between gap-2 text-[12px] font-bold text-white/70">
            <span>{ТБ.ты} · {ТБ.здоровье} <span className="fshop-q">?</span></span>
            <span className="flex items-center gap-2">
              <span className="flex items-center gap-1"><ИконкаБоя вид="энергия" размер={13} />{энергияИгрока(с)}</span>
              <span className="flex items-center gap-1"><ИконкаБоя вид="крит" размер={13} />{крит}%</span>
            </span>
          </div>
          <Полоса hp={текущееHP(с)} max={максHP(с)} броня={0} класс="me" />
          <div className="fstatus fstatus-left mt-1.5">
            {с.ba && <span className="st-sila"><ИконкаБоя вид="сила" размер={13} /> {ТБ.бустВключён.ярость}</span>}
            {с.bd && <span className="st-ship"><ИконкаБоя вид="броня" размер={13} /> {ТБ.бустВключён.закалка}</span>}
            {(с.sv ?? 0) > 0 && <span className="st-item"><ИконкаБоя вид="свиток" размер={13} /> {ТБ.предметы.свиток} ×{с.sv}</span>}
            {(с.ob ?? 0) > 0 && <span className="st-item"><ИконкаБоя вид="оберег" размер={13} /> {ТБ.предметы.оберег} ×{с.ob}</span>}
          </div>
        </button>

        {/* очки проклятий — три отдельные плашки, как в шапке списка игр */}
        <div className="mt-3 flex gap-2">
          {КАТЕГОРИИ.map((к) => (
            <div key={к} className={`pill pill-curse pill-curse-${к} fpoints flex flex-1 flex-col items-center py-1.5`}>
              <span className="flex items-center gap-1 text-sm font-black"><ИконкаБоя вид={к} размер={15} />{формат(очки[к])}</span>
              <small>{ТБ.вкладки[к]}</small>
            </div>
          ))}
        </div>

        <h3 className="fight-h">{ТБ.лавка}</h3>
        <p className="text-[11px] text-white/50">{ТБ.лавкаПодсказка}</p>
        {полна && <p className="text-[11px] text-orange-300">{ТБ.максимум(ПРОКЛЯТЫЕ.бой.максКупленных)}</p>}
        <div className="fight-tabs">
          {ВКЛАДКИ.map((в) => <button key={в} className={вкладка === в ? "on" : ""} onClick={() => setВкладка(в)}><ИконкаБоя вид={ИКОНКА_ВКЛАДКИ[в]} размер={15} /><span>{ТБ.вкладки[в]}</span></button>)}
        </div>
        {вкладка === "upgrade" && (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] text-white/45">{ТБ.прокачка.подсказка}</p>
            {картыДляПрокачки(с).map((id) => {
              const L = уровеньКартыИгрока(с, id), ц = ценаПрокачки(с, id), можно = хватаетНа(очки, ц), макс = ПРОКЛЯТЫЕ.бой.улучшение.макс;
              const было = значкиИз(картаНаУровне(id, L)), станет = ц ? значкиИз(картаНаУровне(id, L + 1)) : [];
              const разница = станет.map((з, i) => ({ в: з.в, было: было[i]?.т, т: з.т })).filter((x) => x.было !== x.т);
              return (
                <div key={id} role="button" className={`fpotion fupgrade ${можно ? "" : "dim"}`} onClick={() => { if (ц && !занято) прокачать(id); }}>
                  <Карта id={id} w={64} />
                  <span className="min-w-0 flex-1 text-left">
                    <b>{ТБ.карты[id] ?? id}</b>
                    <small className="fupgrade-lvl">{ТБ.прокачка.уровень(L, макс)}<i style={{ width: `${(L / макс) * 100}%` }} /></small>
                    {ц && (
                      <small className="fupgrade-diff">
                        {разница.length ? разница.map((x, i) => <span key={i}><ИконкаБоя вид={x.в} размер={12} />{x.было}→<b>{x.т}</b></span>) : ТБ.прокачка.ничего}
                      </small>
                    )}
                  </span>
                  {ц ? <Цена очки={очки} цена={ц} /> : <span className="fpotion-done">{ТБ.прокачка.максимум}</span>}
                </div>
              );
            })}
          </div>
        )}
        {вкладка === "potions" && (
          <div className="flex flex-col gap-2">
            <p className="text-[11px] text-white/45">{ТБ.зельяПодсказка}</p>
            {ЗЕЛЬЯ.map((з) => {
              const ц = ценаЗелья(с, з), можно = хватаетНа(очки, ц);
              const З = ПРОКЛЯТЫЕ.бой.зелья, тз = ТБ.зелья[з];
              const n = з === "лечение" ? максHP(с) - текущееHP(с) : з === "ярость" ? З.ярость.сила : з === "закалка" ? З.закалка.броня : з === "здоровье" ? З.здоровье.hp : з === "глаз" ? З.глаз.шанс : 1;
              const куплено = (з === "ярость" && с.ba) || (з === "закалка" && с.bd);
              return (
                <button key={з} className={`fpotion ${з === "ход" ? "rare" : ""} ${можно ? "" : "dim"}`} disabled={!ц || занято} onClick={() => зелье(з)}>
                  <span className="fpotion-ico"><ИконкаБоя вид={ИКОНКА_ЗЕЛЬЯ[з]} размер={30} /></span>
                  <span className="min-w-0 flex-1 text-left">
                    <b>{тз.название}</b>
                    <small>{тз.описание(n)}</small>
                  </span>
                  {ц ? <Цена очки={очки} цена={ц} /> : <span className="fpotion-done">{куплено ? ТБ.зельеКуплено : з === "лечение" ? "✓" : ТБ.зельеПредел}</span>}
                </button>
              );
            })}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2">
          {товары.map((id) => {
            const можно = !полна && хватает(очки, id);
            return <Карта key={id} id={id} w={(Math.min(window.innerWidth, 480) - 32 - 16) / 3} тусклая={!можно} onClick={() => купить(id)} низ={<Цена id={id} очки={очки} />} />;
          })}
        </div>

        {/* своя колода — ниже лавки, свёрнута */}
        <div className="fdeck mt-5">
          <button className="fdeck-head" onClick={() => setКолодаОткрыта((x) => !x)}>
            <ИконкаБоя вид="колода" размер={18} />
            <b>{ТБ.колода(колода.length)}</b>
            <span>{колодаОткрыта ? ТБ.колодаСкрыть : ТБ.колодаПоказать} {колодаОткрыта ? "▴" : "▾"}</span>
          </button>
          {(с.sv ?? 0) > 0 && (
            <button className="fexile-btn" disabled={!можноИзгнать} onClick={() => setОкно("изгнание")}>
              <ИконкаБоя вид="изгнание" размер={20} /> {ТБ.изгнание(с.sv ?? 0)}
            </button>
          )}
          {колодаОткрыта && (
            <>
              <p className="mt-2 text-[11px] text-white/45">{ТБ.базовые}</p>
              <div className="fight-row">
                {базовыеИгрока(с).map((id, i) => <Карта key={"b" + i} id={id} w={86} />)}
              </div>
              <p className="mt-2 text-[11px] text-white/45">{с.k.length ? (с.v ? ТБ.вернутьПодсказка : ТБ.купленные) : ТБ.пусто}</p>
              {с.k.length > 0 && (
                <div className="fight-row">
                  {с.k.map((id, i) => <Карта key={"k" + i} id={id} w={86} низ={с.v
                    ? <span className="fcard-btn" onClick={(e) => { e.stopPropagation(); вернуть(i); }}>{ТБ.вернуть}</span> : undefined} />)}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <div className="fight-start">
        {путьПройден(с)
          ? <button className="fight-end w-full" onClick={() => setОкно("заново")}><Эм>{`🏆 ${ТБ.путьПройден}`}</Эм></button>
          : <button className="fight-end w-full" disabled={занято} onClick={вБой}><Эм>{`⚔️ ${ТБ.вБой} · ${ТБ.стадия(с.s)}`}</Эм></button>}
      </div>

      {/* окно «Путь к торговцу»: что ждёт на следующих стадиях; путь заново */}
      {окно === "впереди" && (
        <div className="fight-over fover-fixed" onClick={() => setОкно(null)}>
          <div className="fight-over-card fpopup" onClick={(e) => e.stopPropagation()}>
            <button className="fpopup-x" onClick={() => setОкно(null)} aria-label={Т.общее.закрыть}>✕</button>
            <div className="text-xl font-black">{Н2.заголовок}</div>
            <p className="mt-1 text-[12px] text-white/60">{Н2.текст}</p>
            <p className="mt-1 text-[12px] font-bold text-orange-200">{Н2.доход(Math.round(ПРОКЛЯТЫЕ.ростОчковЗаСтадию * 100))}</p>
            {(с.s > 1 || с.k.length > 0) && (
              <button className="fpopup-reset fpopup-reset-top" onClick={() => setОкно("заново")}><ИконкаБоя вид="путь" размер={16} /> {Н2.заново}</button>
            )}
            <ul className="fahead">
              {Array.from({ length: 10 }, (_, k) => с.s + k).filter((s) => s <= ПРОКЛЯТЫЕ.бой.максСтадия).map((s) => {
                const нс = наградаСтадии(s, повторСтадии(с, s));
                const приёмы = Object.entries(ПРОКЛЯТЫЕ.бой.приёмы).filter(([, ст]) => ст === s).map(([п]) => Н2.приёмы[п] ?? п);
                const оба = s % ПРОКЛЯТЫЕ.бой.предметы.обаКаждая === 0;
                return (
                  <li key={s} className={s === с.s ? "now" : ""}>
                    <div className="fahead-top"><b>{ТБ.стадия(s)}</b>{s === с.s && <span>{Н2.сейчас}</span>}<em><ИконкаБоя вид="hp" размер={12} /> {торговецСтадии(s).hp}</em></div>
                    {нс.повтор ? <div className="text-white/45">{Н2.пройдена}</div> : (
                      <>
                        <div className="text-amber-200"><Иконка имя="фишки" размер={13} className="align-[-2px]" /> {Н2.фишки(формат(нс.фишки))}</div>
                        {нс.бонус > 0 && <div className="text-amber-200"><ИконкаБоя вид="mix" размер={13} /> {Н2.бонус(Math.round(нс.бонус * 100), нс.минут / 60)}</div>}
                        {нс.навсегда > 0 && <div className="text-emerald-300"><ИконкаБоя вид="mix" размер={13} /> {Н2.навсегда(Math.round(нс.навсегда * 100))}</div>}
                        {нс.жетон && <div className="text-red-200"><Эм размер={13}>{ТБ.жетон[нс.жетон]}</Эм></div>}
                      </>
                    )}
                    <div className="text-white/70"><Эм размер={13}>{Н2.очки(нс.очки)}</Эм></div>
                    {оба && <div className="text-violet-200"><ИконкаБоя вид="свиток" размер={13} /> {Н2.предметы}</div>}
                    {приёмы.map((п) => <div key={п} className="text-orange-300"><ИконкаБоя вид="злость" размер={13} /> {Н2.приём(п)}</div>)}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
      {окно === "заново" && (
        <div className="fight-over fover-fixed" onClick={() => setОкно(null)}>
          <div className="fight-over-card lose" onClick={(e) => e.stopPropagation()}>
            <ИконкаБоя вид="путь" размер={40} />
            <div className="mt-2 text-xl font-black">{Н2.заново}</div>
            <p className="mt-2 text-[13px] text-white/75">{Н2.зановоТекст}</p>
            <button className="fight-end mt-4 w-full" disabled={занято} onClick={заново}>{Н2.зановоДа}</button>
            <button className="mt-3 w-full text-[13px] font-bold text-white/55" onClick={() => setОкно(null)}>{Н2.зановоНет}</button>
          </div>
        </div>
      )}
      {/* окно «Твой боец»: что значат здоровье, энергия, крит, бусты и предметы */}
      {окно === "я" && (() => {
        const Я = ТБ.я;
        const строки: { в: ВидИконки; т: string }[] = [
          { в: "hp", т: Я.здоровье },
          { в: "энергия", т: Я.энергия },
          { в: "крит", т: Я.крит(крит) },
          ...(с.ba || с.bd ? [{ в: "сила" as ВидИконки, т: Я.бусты }] : []),
          ...((с.sv ?? 0) > 0 ? [{ в: "свиток" as ВидИконки, т: Я.свиток }] : []),
          ...((с.ob ?? 0) > 0 ? [{ в: "оберег" as ВидИконки, т: Я.оберег }] : []),
          ...(!(с.sv ?? 0) && !(с.ob ?? 0) ? [{ в: "оберег" as ВидИконки, т: Я.нетПредметов }] : []),
        ];
        return (
          <div className="fight-over fover-fixed" onClick={() => setОкно(null)}>
            <div className="fight-over-card fpopup" onClick={(e) => e.stopPropagation()}>
              <button className="fpopup-x" onClick={() => setОкно(null)} aria-label={Т.общее.закрыть}>✕</button>
              <div className="text-xl font-black">{Я.заголовок}</div>
              <ul className="fwin-list fme-list">
                {строки.map((x) => <li key={x.т}><i><ИконкаБоя вид={x.в} размер={20} /></i><span>{x.т}</span></li>)}
              </ul>
            </div>
          </div>
        );
      })()}
      {/* окно изгнания: вся колода, тап — выбрать, кнопка — сжечь свитком */}
      {окно === "изгнание" && (
        <div className="fight-over fover-fixed" onClick={() => { setОкно(null); setВИзгнание(null); }}>
          <div className="fight-over-card fpopup fexile" onClick={(e) => e.stopPropagation()}>
            <button className="fpopup-x" onClick={() => { setОкно(null); setВИзгнание(null); }} aria-label={Т.общее.закрыть}>✕</button>
            <div className="flex items-center justify-center gap-2 text-xl font-black"><ИконкаБоя вид="свиток" размер={24} /> {ТБ.изгнаниеЗаголовок}</div>
            <p className="mt-1 text-[12px] text-white/60">{ТБ.изгнаниеТекст}</p>
            <div className="fexile-grid">
              {[...базовыеИгрока(с).map((id) => ({ id, что: { база: id } as const })), ...с.k.map((id, i) => ({ id, что: { купленная: i } as const }))].map((x, j) => {
                const ключ = "e" + j;
                return (
                  <div key={ключ} ref={(el) => { if (el) картыИзгнания.current.set(ключ, el); else картыИзгнания.current.delete(ключ); }}
                    className={`fexile-card ${вИзгнание?.ключ === ключ ? "on" : ""}`} style={пепел?.ключ === ключ ? { visibility: "hidden" } : undefined}>
                    <Карта id={x.id} w={(Math.min(window.innerWidth, 400) - 112) / 3} onClick={() => { хаптик("light"); setВИзгнание({ ключ, id: x.id, что: x.что }); }} />
                  </div>
                );
              })}
            </div>
            <p className="mt-1 text-[11px] text-white/45">{ТБ.изгнатьМинимум(ПРОКЛЯТЫЕ.бой.минКолода)}</p>
            <button className="fight-end mt-3 w-full" disabled={!вИзгнание || !можноИзгнать || занято} onClick={сжечь}>
              {вИзгнание ? ТБ.изгнаниеКнопка(ТБ.карты[вИзгнание.id] ?? вИзгнание.id) : ТБ.изгнаниеВыбери}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export type { СостояниеБоя };
