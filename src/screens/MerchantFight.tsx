// Бой с торговцем (/games/merchant): лавка проклятий (колода за очки проклятий) и пошаговый бой на картах.
// Логика — src/game/merchantFight.ts, состояние и награды — src/lib/fight.ts, числа — ПРОКЛЯТЫЕ.бой / ПРОКЛЯТЫЕ.карты,
// тексты — Т.бой, стили — «БОЙ С ТОРГОВЦЕМ» в src/index.css.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { Т } from "../texts";
import { ПРОКЛЯТЫЕ, АССЕТЫ } from "../config";
import { Картинка } from "../components/Icon";
import { хаптик, хаптикУведомление } from "../lib/haptic";
import { трясти } from "../lib/juice";
import { getSafeTop } from "../lib/telegram";
import { проклятыеОткрыты, очкиПроклятий, КАТЕГОРИИ } from "../lib/curses";
import {
  состояниеБоя, колодаИгрока, купитьКарту, вернутьКарту, боемНачат, записатьПоражение, записатьПобеду, наградаСтадии, type СостояниеБоя,
} from "../lib/fight";
import {
  карта, категорииКарты, базовые, вЛавке, ценаКарты, хватает, начатьБой, сыграть, конецХода, можноСыграть, торговецСтадии,
  уронТорговца, уронКарты, ПОРЧА, type Бой, type Намерение, type Очки,
} from "../game/merchantFight";

const ТБ = Т.бой;
const формат = (n: number) => n.toLocaleString("ru-RU");
const ВКЛАДКИ = ["rage", "shadow", "life", "mix"] as const;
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
  if (к.сжечь) р.push(э.сжечь);
  return р;
}

/** Эффекты карты значками с числом — коротко, для руки и лавки (полный текст — по долгому тапу). */
function значки(id: string, б?: Бой): { з: string; т: string }[] {
  if (id === ПОРЧА) return [{ з: "🗑", т: "" }];
  const к = карта(id), р: { з: string; т: string }[] = [];
  if (к.урон) р.push({ з: "⚔️", т: `${б ? уронКарты(б, к.урон) : к.урон}${(к.ударов ?? 1) > 1 ? `×${к.ударов}` : ""}` });
  if (к.яд) р.push({ з: "☠️", т: `${к.яд}` });
  if (к.броня) р.push({ з: "🛡", т: `${к.броня}` });
  if (к.уклон) р.push({ з: "💨", т: `${к.уклон}` });
  if (к.шипы) р.push({ з: "🌵", т: `${к.шипы}` });
  if (к.лечение) р.push({ з: "💚", т: `+${к.лечение}` });
  if (к.реген) р.push({ з: "♻️", т: `+${к.реген}` });
  if (к.сила) р.push({ з: "💪", т: `+${к.сила}` });
  if (к.слабость) р.push({ з: "🔻", т: `${к.слабость}` });
  if (к.добор) р.push({ з: "🃏", т: `+${к.добор}` });
  if (к.энергия) р.push({ з: "⚡", т: `+${к.энергия}` });
  if (к.сжечь) р.push({ з: "🔥", т: "" });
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
    таймер.current = window.setTimeout(() => { долгий.current = true; хаптик("medium"); показатьПодробно?.({ id, б }); }, 420);
  };
  const отпустил = () => window.clearTimeout(таймер.current);
  return (
    <button type="button"
      onClick={() => { if (долгий.current) { долгий.current = false; return; } onClick?.(); }}
      onPointerDown={нажал} onPointerUp={отпустил} onPointerLeave={отпустил} onPointerCancel={отпустил}
      onContextMenu={(e) => e.preventDefault()}
      className={`fcard ${цветКарты(id)} ${тусклая ? "dim" : ""}`} style={{ ["--w" as string]: `${w}px`, width: w }}>
      <span className="fcard-en">{к.эн}</span>
      <span className="fcard-art">
        <Картинка путь={`${АССЕТЫ.папки.бой}card-${id}.webp`} fallback={<span className="fcard-art-alt">{кат.map((к) => Т.проклятые.категории[к].значок).join("") || "🗑"}</span>} className="h-full w-full object-cover" />
        {кат.length > 0 && <span className="fcard-cat">{кат.map((к) => <i key={к}>{Т.проклятые.категории[к].значок}</i>)}</span>}
      </span>
      <span className="fcard-name" style={{ fontSize: Math.max(8, w * 0.105 * Math.min(1, 9.5 / Math.max(...(ТБ.карты[id] ?? id).split(" ").map((с) => с.length)))) }}>{ТБ.карты[id] ?? id}</span>
      <span className="fcard-fx">{значки(id, б).map((з, i) => <span key={i} className="fcard-chip"><i>{з.з}</i>{з.т}</span>)}</span>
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

function Цена({ id, очки }: { id: string; очки: Очки }) {
  return (
    <span className="fcard-price">
      {Object.entries(ценаКарты(id)).map(([кт, n]) => (
        <span key={кт} className={очки[кт as keyof Очки] >= (n ?? 0) ? "" : "no"}>{Т.проклятые.категории[кт as "rage"].значок}{n}</span>
      ))}
    </span>
  );
}

function Полоса({ hp, max, броня, класс }: { hp: number; max: number; броня: number; класс: string }) {
  return (
    <div className={`fbar ${класс}`}>
      <div className="fbar-fill" style={{ width: `${(hp / max) * 100}%` }} />
      <span className="fbar-text">{hp} / {max}</span>
      {броня > 0 && <span className="fbar-armor">🛡 {броня}</span>}
    </div>
  );
}

function НамерениеВид({ н, б }: { н: Намерение; б: Бой }) {
  const Н = ТБ.намерения;
  let значок = "⚔️", текст = "";
  if (н.вид === "атака") { значок = н.ударов > 1 ? "🗡️" : "⚔️"; текст = Н.атака(уронТорговца(б, н.урон), н.ударов); }
  if (н.вид === "тяжёлая") { значок = "💥"; текст = String(уронТорговца(б, н.урон)); }
  if (н.вид === "атакаБроня") { значок = "⚔️🛡"; текст = `${уронТорговца(б, н.урон)} · ${н.n}`; }
  if (н.вид === "броня") { значок = "🛡"; текст = String(н.n); }
  if (н.вид === "лечение") { значок = "💚"; текст = `+${н.n}`; }
  if (н.вид === "сила") { значок = "😠"; текст = `+${н.n}`; }
  if (н.вид === "замах") { значок = "⏳"; текст = Н.замах; }
  if (н.вид === "порча") { значок = "🃏"; текст = `${Н.порча} ×${н.n}`; }
  return (
    <div className={`fintent fi-${н.вид}`}>
      <span className="fintent-ico">{значок}</span><b>{текст}</b>
      <small>{ТБ.подсказкиНамерений[н.вид]}</small>
    </div>
  );
}

type Цифра = { id: number; кто: "игрок" | "торг"; текст: string; класс: string };

export default function MerchantFight() {
  const { user, change, telegramId } = useUser();
  const navigate = useNavigate();
  const [safeTop] = useState(getSafeTop());
  const с = состояниеБоя(user);
  const очки = очкиПроклятий(user) as Очки;
  const [бой, setБой] = useState<Бой | null>(null);
  const [итог, setИтог] = useState<null | { победа: boolean; стадия: number; награда?: ReturnType<typeof наградаСтадии> }>(null);
  const [вкладка, setВкладка] = useState<Вкладка>("rage");
  const [ждём, setЖдём] = useState(false);
  const [цифры, setЦифры] = useState<Цифра[]>([]);
  const [сдаться, setСдаться] = useState(false);
  const [ушёл, setУшёл] = useState(false);
  const [занято, setЗанято] = useState(false);
  const торгRef = useRef<HTMLDivElement>(null);
  const игрокRef = useRef<HTMLDivElement>(null);
  const счёт = useRef(0);
  const записано = useRef(false);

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
    const награда = победа ? наградаСтадии(бой.стадия) : undefined;
    хаптикУведомление(победа ? "success" : "error");
    setTimeout(() => setИтог({ победа, стадия: бой.стадия, награда }), 700);
    if (победа) записатьПобеду(change, с, награда!, telegramId); else записатьПоражение(change, с);
  }, [бой?.итог]);

  if (!user) return null;
  if (!проклятыеОткрыты()) return (
    <div className="fight-root flex flex-col items-center justify-center gap-4 p-6 text-center" style={{ paddingTop: safeTop + 20 }}>
      <p className="text-white/70">{ТБ.закрыто}</p>
      <button className="btn btn-secondary" onClick={() => navigate("/games")}>{Т.общее.назад}</button>
    </div>
  );

  const показать = (б: Бой) => {
    const нов = б.журнал.map((с) => {
      const знак = с.что === "урон" || с.что === "яд" || с.что === "шипы" ? "−" : "+";
      const текст = с.что === "уклон" ? "Уклон!" : с.что === "порча" ? `🃏 +${с.n}` : с.что === "слабость" ? `Слабость ${с.n}` : с.что === "сила" ? `Сила +${с.n}` : с.n ? `${знак}${с.n}` : "";
      return { id: ++счёт.current, кто: с.кто, текст, класс: `ff-${с.что}` };
    }).filter((ц) => ц.текст);
    if (!нов.length) return;
    setЦифры((ц) => [...ц, ...нов]);
    setTimeout(() => setЦифры((ц) => ц.filter((x) => !нов.includes(x))), 1100);
    if (б.журнал.some((с) => с.кто === "торг" && (с.что === "урон" || с.что === "шипы") && с.n > 0)) трясти(торгRef.current, 6, 260);
    if (б.журнал.some((с) => с.кто === "игрок" && с.что === "урон" && с.n > 0)) { трясти(игрокRef.current, 8, 320); хаптик("heavy"); }
  };

  const играть = (i: number) => {
    if (!бой || ждём || !можноСыграть(бой, i)) { хаптик("light"); return; }
    const нов = сыграть(бой, i);
    хаптик("medium");
    setБой(нов); показать(нов);
  };
  const ход = () => {
    if (!бой || ждём || бой.итог) return;
    setЖдём(true);
    setTimeout(() => {
      setБой((б) => { if (!б) return б; const нов = конецХода(б); показать(нов); return нов; });
      setЖдём(false);
    }, 380);
  };
  const вБой = async () => {
    if (занято) return;
    setЗанято(true);
    try { await боемНачат(change, с); } finally { setЗанято(false); }
    записано.current = false; setИтог(null); setСдаться(false);
    setБой(начатьБой(с.s, колодаИгрока(с)));
    хаптик("heavy");
  };
  const купить = async (id: string) => {
    if (занято) return;
    if (с.k.length >= ПРОКЛЯТЫЕ.бой.максКупленных || !хватает(очки, id)) { хаптик("light"); return; }
    setЗанято(true); хаптик("medium");
    try { await купитьКарту(change, с, id); } finally { setЗанято(false); }
  };
  const вернуть = async (i: number) => {
    if (занято || !с.v) return;
    setЗанято(true); хаптик("light");
    try { await вернутьКарту(change, с, i); } finally { setЗанято(false); }
  };

  // ===== БОЙ =====
  if (бой) {
    const т = бой.торг, и = бой.игрок;
    return (
      <div className="fight-root">
        <ПодробноКарты />
        <div className="fight-embers" aria-hidden />
        <div className="relative z-10 flex h-full flex-col" style={{ paddingTop: safeTop + 8 }}>
          <div className="flex items-center justify-between px-4">
            <button className="fight-give" onClick={() => { if (!сдаться) { setСдаться(true); setTimeout(() => setСдаться(false), 2500); return; } записано.current = false; setБой((б) => (б ? { ...б, итог: "поражение" } : б)); }}>
              {сдаться ? "Точно? Колода сгорит" : "Сдаться"}
            </button>
            <span className="fight-stage">{ТБ.стадия(бой.стадия)}</span>
          </div>

          {/* торговец */}
          <div className="relative mt-2 flex flex-col items-center px-4">
            <НамерениеВид н={бой.намерение} б={бой} />
            <div ref={торгRef} className={`fight-merchant ${ждём ? "acting" : ""} ${т.hp <= 0 ? "dead" : ""}`}>
              <img src={`/assets/characters/${АССЕТЫ.персонажи.обмен}`} alt="" draggable={false} />
              {цифры.filter((ц) => ц.кто === "торг").map((ц, k) => <span key={ц.id} className={`ffloat ${ц.класс}`} style={{ left: `${45 + ((k * 17) % 30) - 15}%` }}>{ц.текст}</span>)}
            </div>
            <Полоса hp={т.hp} max={т.max} броня={т.броня} класс="enemy" />
            <div className="fstatus">
              {т.яд > 0 && <span className="st-yad">☠ {ТБ.статусы.яд} {т.яд}</span>}
              {т.сила > 0 && <span className="st-sila">😠 {ТБ.статусы.сила} {т.сила}</span>}
              {т.слабость > 0 && <span className="st-slab">🌀 {ТБ.статусы.слабость} {т.слабость}</span>}
            </div>
          </div>

          {/* игрок */}
          <div ref={игрокRef} className="relative mt-auto px-4">
            {цифры.filter((ц) => ц.кто === "игрок").map((ц, k) => <span key={ц.id} className={`ffloat ${ц.класс}`} style={{ left: `${40 + ((k * 23) % 30)}%`, top: -30 }}>{ц.текст}</span>)}
            <div className="flex items-center gap-2">
              <span className="text-lg">🧍</span>
              <div className="flex-1"><Полоса hp={и.hp} max={и.max} броня={и.броня} класс="me" /></div>
            </div>
            <div className="fstatus">
              {и.уклон > 0 && <span className="st-uklon">💨 {ТБ.статусы.уклон} {и.уклон}</span>}
              {и.шипы > 0 && <span className="st-ship">🌵 {ТБ.статусы.шипы} {и.шипы}</span>}
              {и.сила > 0 && <span className="st-sila">💪 {ТБ.статусы.сила} {и.сила}</span>}
              {и.реген.ходов > 0 && <span className="st-regen">💚 {ТБ.статусы.реген} {и.реген.n}×{и.реген.ходов}</span>}
            </div>
          </div>

          {/* рука */}
          <div className="fight-hand">
            {бой.рука.map((id, i) => (
              <div key={`${бой.ход}-${id}-${бой.рука.slice(0, i).filter((x) => x === id).length}`} className="fight-hand-slot" style={{ animationDelay: `${i * 50}ms` }}>
                <Карта id={id} б={бой} w={Math.min(84, (window.innerWidth - 24) / Math.max(5, бой.рука.length) - 4)} тусклая={!можноСыграть(бой, i) || ждём} onClick={() => играть(i)} />
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3 px-4 pb-5 pt-2">
            <div className="fight-energy"><b>{бой.энергия}</b><small>/{ПРОКЛЯТЫЕ.бой.энергия}</small></div>
            <div className="text-[11px] leading-tight text-white/45">{ТБ.добор(бой.добор.length)}<br />{ТБ.сброс(бой.сброс.length)}</div>
            <button className="fight-end ml-auto" disabled={ждём || !!бой.итог} onClick={ход}>{ТБ.конецХода}</button>
          </div>
        </div>

        {итог && (
          <div className="fight-over">
            <div className={`fight-over-card ${итог.победа ? "win" : "lose"}`}>
              <div className="text-2xl font-black">{итог.победа ? ТБ.победа : ТБ.поражение}</div>
              <p className="mt-1 text-sm text-white/70">{итог.победа ? ТБ.победаПодпись : ТБ.поражениеПодпись}</p>
              {итог.награда && (
                <div className="mt-3 rounded-xl bg-black/30 px-3 py-2 text-sm font-bold text-amber-200">
                  {итог.награда.бонус
                    ? ТБ.наградаПятая(формат(итог.награда.фишки), Math.round(итог.награда.бонус * 100), итог.награда.минут / 60)
                    : ТБ.награда(формат(итог.награда.фишки))}
                  {итог.награда.жетон && <div className="mt-1 text-[13px] text-red-200">{ТБ.жетон[итог.награда.жетон]}</div>}
                </div>
              )}
              <button className="fight-end mt-4 w-full" onClick={() => { setБой(null); setИтог(null); }}>{ТБ.кЛавке}</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===== ЛАВКА =====
  const т = торговецСтадии(с.s);
  const н = наградаСтадии(с.s);
  const товары = вЛавке().filter((id) => {
    const к = категорииКарты(карта(id));
    return вкладка === "mix" ? к.length > 1 : к.length === 1 && к[0] === вкладка;
  }).sort((a, b) => карта(a).цена - карта(b).цена);
  const полна = с.k.length >= ПРОКЛЯТЫЕ.бой.максКупленных;
  return (
    <div className="fight-root overflow-y-auto">
      <div className="fight-embers" aria-hidden />
      <ПодробноКарты />
      <div className="relative z-10 px-4 pb-28" style={{ paddingTop: safeTop + 8 }}>
        <div className="flex items-center justify-between">
          <button className="btn btn-secondary !px-3 !py-2 text-sm" onClick={() => navigate("/games")}>{Т.общее.назад}</button>
          <span className="fight-stage">{ТБ.стадия(с.s)}</span>
        </div>
        {ушёл && <p className="mt-3 rounded-xl bg-red-900/50 px-3 py-2 text-xs text-red-100">{ТБ.ушёл}</p>}

        <div className="fight-boss-card mt-3">
          <img src={`/assets/characters/${АССЕТЫ.персонажи.обмен}`} alt="" draggable={false} />
          <div className="relative">
            <div className="text-lg font-black">{ТБ.название}</div>
            <div className="text-sm text-white/70">❤️ {т.hp} · ⚔️ {Math.round(т.урон)}</div>
            <div className="mt-1 text-[12px] font-bold text-amber-200">
              {н.бонус ? ТБ.наградаПятая(формат(н.фишки), Math.round(н.бонус * 100), н.минут / 60) : ТБ.награда(формат(н.фишки))}
              {н.жетон && <span className="block text-red-200">{ТБ.жетон[н.жетон]}</span>}
            </div>
            <div className="mt-0.5 text-[11px] text-white/45">{ТБ.лучшая(с.best)}</div>
          </div>
        </div>

        <div className="cursed-points mt-3">
          {КАТЕГОРИИ.map((к) => <span key={к}>{Т.проклятые.категории[к].значок} <b>{формат(очки[к])}</b> <small>{Т.проклятые.категории[к].название}</small></span>)}
        </div>

        <h3 className="fight-h">{ТБ.колода(базовые().length + с.k.length)}</h3>
        <p className="text-[11px] text-white/45">{ТБ.базовые}</p>
        <div className="fight-row">
          {базовые().map((id, i) => <Карта key={"b" + i} id={id} w={86} />)}
        </div>
        <p className="mt-2 text-[11px] text-white/45">{с.k.length ? (с.v ? ТБ.вернутьПодсказка : ТБ.купленные) : ТБ.пусто}</p>
        {с.k.length > 0 && (
          <div className="fight-row">
            {с.k.map((id, i) => <Карта key={"k" + i} id={id} w={86} низ={с.v ? <span className="fcard-btn" onClick={(e) => { e.stopPropagation(); вернуть(i); }}>{ТБ.вернуть}</span> : undefined} />)}
          </div>
        )}

        <h3 className="fight-h">{ТБ.лавка}</h3>
        {полна && <p className="text-[11px] text-orange-300">{ТБ.максимум(ПРОКЛЯТЫЕ.бой.максКупленных)}</p>}
        <div className="fight-tabs">
          {ВКЛАДКИ.map((в) => <button key={в} className={вкладка === в ? "on" : ""} onClick={() => setВкладка(в)}>{ТБ.вкладки[в]}</button>)}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {товары.map((id) => {
            const можно = !полна && хватает(очки, id);
            return <Карта key={id} id={id} w={(Math.min(window.innerWidth, 480) - 32 - 16) / 3} тусклая={!можно} onClick={() => купить(id)} низ={<Цена id={id} очки={очки} />} />;
          })}
        </div>
      </div>
      <div className="fight-start">
        <button className="fight-end w-full" disabled={занято} onClick={вБой}>⚔️ {ТБ.вБой} · {ТБ.стадия(с.s)}</button>
      </div>
    </div>
  );
}

export type { СостояниеБоя };
