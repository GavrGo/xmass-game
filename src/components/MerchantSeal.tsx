// «Месть торговца»: печать с цепями на карточке игры, окно «Залог», защита экрана игры и всплывашка «−N торговцу».
import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { useЗалог, заперта, платитьПроцент, сНаценкой, useНабег, ИВЕНТ, процентДолга, type Задание } from "../lib/merchant";
import { useИвенты } from "../lib/events";
import { ИВЕНТЫ, АССЕТЫ } from "../config";
import { Т } from "../texts";
import { Иконка, Картинка } from "./Icon";
import { трясти, хаптикСерия, меньшеДвижения } from "../lib/juice";
import { хаптик, хаптикУведомление } from "../lib/haptic";

const ТТ = Т.ивенты.торговец;

export const названиеИгры = (id: string): string => ({
  babka: Т.игры.бабка.название, drift: Т.игры.дрифтБосс.название, match3: Т.игры.три_в_ряд.название,
  ksuha: Т.игры.ksuha.название, jira: Т.игры.jira.название, puzzle: Т.игры.пятнашки.название,
} as Record<string, string>)[id] ?? id;

/** Цепи крест-накрест и сургучная печать поверх карточки. разбита — анимация снятия. */
/**
 * Сургучная печать торговца: неровная клякса с наплывами, выпуклый ободок, по кругу точки-зёрна,
 * в центре — выдавленный замок. Вся — SVG, без картинок.
 */
function ВосковаяПечать() {
  // неровный край кляксы: 18 «лепестков» разной длины
  const края = Array.from({ length: 18 }, (_, i) => {
    const у = (i / 18) * Math.PI * 2;
    const r = 30 + [3, 0, 4, 1, 2, 5, 0, 3, 1, 4, 2, 0, 5, 1, 3, 0, 2, 4][i];
    return `${(32 + Math.cos(у) * r * 0.98).toFixed(1)},${(32 + Math.sin(у) * r * 0.98).toFixed(1)}`;
  });
  const точки = Array.from({ length: 16 }, (_, i) => { const у = (i / 16) * Math.PI * 2; return [32 + Math.cos(у) * 21.5, 32 + Math.sin(у) * 21.5]; });
  return (
    <svg viewBox="-4 -4 72 72" width="100%" height="100%" aria-hidden>
      <defs>
        <radialGradient id="sw-body" cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#ff7a62" /><stop offset=".42" stopColor="#c4180c" /><stop offset=".8" stopColor="#7a0804" /><stop offset="1" stopColor="#4a0301" />
        </radialGradient>
        <radialGradient id="sw-core" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#e4321f" /><stop offset=".7" stopColor="#9c0d06" /><stop offset="1" stopColor="#6a0502" />
        </radialGradient>
        <linearGradient id="sw-lock" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a0401" /><stop offset="1" stopColor="#3a0200" />
        </linearGradient>
      </defs>
      {/* клякса с наплывами */}
      <polygon points={края.join(" ")} fill="url(#sw-body)" stroke="#3a0200" strokeWidth=".6" strokeLinejoin="round" />
      <ellipse cx="52" cy="56" rx="4" ry="5.5" fill="#8a0a05" /><ellipse cx="51" cy="54.5" rx="1.6" ry="1.4" fill="#ff8a70" opacity=".45" />
      <ellipse cx="9" cy="47" rx="3.2" ry="4" fill="#8a0a05" />
      {/* выпуклый ободок и вдавленная середина */}
      <circle cx="32" cy="32" r="25" fill="none" stroke="#ff9c86" strokeOpacity=".35" strokeWidth="1.2" />
      <circle cx="32" cy="32" r="24" fill="url(#sw-core)" stroke="#5a0401" strokeWidth="1.6" />
      {точки.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1" fill="#5a0401" stroke="#ff8f78" strokeOpacity=".35" strokeWidth=".4" />)}
      <circle cx="32" cy="32" r="18.5" fill="none" stroke="#5a0401" strokeWidth=".8" />
      {/* замок: тень вдавливания снизу-справа, светлый край сверху-слева */}
      <g transform="translate(32 33)">
        <path d="M-6 -3 V-8 A6 6 0 0 1 6 -8 V-3" fill="none" stroke="#ff9c86" strokeOpacity=".45" strokeWidth="3.6" transform="translate(-.6 -.6)" />
        <path d="M-6 -3 V-8 A6 6 0 0 1 6 -8 V-3" fill="none" stroke="url(#sw-lock)" strokeWidth="3.2" />
        <rect x="-9.6" y="-3.6" width="19.2" height="14.6" rx="2.6" fill="#ff9c86" fillOpacity=".4" transform="translate(-.6 -.6)" />
        <rect x="-9.6" y="-3.6" width="19.2" height="14.6" rx="2.6" fill="url(#sw-lock)" />
        <circle cx="0" cy="2.2" r="2.3" fill="#c4180c" /><rect x="-1" y="2.6" width="2" height="5" rx="1" fill="#c4180c" />
      </g>
      {/* блик */}
      <ellipse cx="21" cy="16" rx="9" ry="4.5" fill="#fff" opacity=".22" transform="rotate(-30 21 16)" />
    </svg>
  );
}

export function Печать({ разбита = false }: { разбита?: boolean }) {
  return (
    <div className={`seal-overlay ${разбита ? "seal-broken" : ""}`}>
      <div className="seal-chain seal-chain-a" />
      <div className="seal-chain seal-chain-b" />
      <div className="seal-wax"><ВосковаяПечать /></div>
      {!разбита && <div className="seal-tag">{ТТ.вЗалоге}</div>}
      {разбита && Array.from({ length: 14 }, (_, i) => {
        const у = (i / 14) * Math.PI * 2;
        return <span key={i} className="seal-spark" style={{ ["--dx" as any]: `${Math.cos(у) * 70}px`, ["--dy" as any]: `${Math.sin(у) * 70}px` }} />;
      })}
    </div>
  );
}

function СтрокаЗадания({ з }: { з: Задание & { сделано: number } }) {
  const ч = (n: number) => n.toLocaleString("ru-RU");
  const хп = <Иконка имя="хэпэшки" размер={14} className="inline-block align-[-2px]" />;
  const текст = з.id === "wheel" ? <><span className="font-bold text-red-400">{ТТ.задания.проиграть}</span>{ТТ.задания.wheel(ч(з.цель))}</>
    : з.id === "duel" ? <>{ТТ.задания.duel(з.нужноДуэлей ?? 1, ч(з.цель))} {хп}<span className="mt-0.5 block text-[11px] text-white/50">{ТТ.задания.дуэлей(Math.min(з.дуэлей ?? 0, з.нужноДуэлей ?? 1), з.нужноДуэлей ?? 1)}</span></>
    : з.id === "dice" ? ТТ.задания.dice(з.цель, ИВЕНТЫ.торговец.задания.кости.сумма)
    : з.id === "mastery" ? ТТ.задания.mastery(з.цель, з.уровень)
    : ТТ.задания[з.id](з.цель);
  const готово = з.сделано >= з.цель;
  return (
    <div className={`seal-task rounded-xl bg-white/5 p-2.5 ${готово ? "seal-task-done" : ""}`}>
      <div className="flex items-start gap-3 text-[13px] leading-snug">
        <span className="seal-task-text min-w-0 flex-1">{готово ? "✓ " : ""}{текст}</span>
        {/* числа целиком, без переноса — текст задания уже и переносится на лишнюю строку */}
        <span className="shrink-0 whitespace-nowrap text-right font-bold tabular-nums text-white/70">{ч(з.сделано)}/{ч(з.цель)}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/50">
        <div className={`h-full rounded-full ${готово ? "bg-white/30" : "bg-gradient-to-r from-red-500 to-orange-400"}`} style={{ width: `${(з.сделано / з.цель) * 100}%`, transition: "width .6s ease" }} />
      </div>
    </div>
  );
}

/** Окно «Залог»: торговец, задания, «Платить процент» и что такое выходки торговца. */
export function ОкноЗалога({ onЗакрыть, onСнят }: { onЗакрыть: () => void; onСнят?: (как: string) => void }) {
  const { user, change } = useUser();
  const з = useЗалог(user, change);
  const [ошибка, setОшибка] = useState("");
  const [занят, setЗанят] = useState(false);
  const [точно, setТочно] = useState(false); // «Платить процент» — сначала подтверждение
  const [итог, setИтог] = useState<string | null>(null);
  const сцена = useRef<HTMLDivElement>(null);
  const реплика = useMemo(() => ТТ.реплики[Math.floor(Math.random() * ТТ.реплики.length)], []);

  useEffect(() => {
    const т = setTimeout(() => { трясти(сцена.current, 6, 360); хаптик("heavy"); }, меньшеДвижения() ? 0 : 200);
    return () => clearTimeout(т);
  }, []);
  // Залог сняли заданиями, пока окно открыто
  useEffect(() => { if (з.снят === "tasks" && !итог) { setИтог("tasks"); хаптикУведомление("success"); } }, [з.снят]);

  if (!user) return null;
  const снять = async (как: "debt") => {
    if (занят) return;
    setЗанят(true); setОшибка("");
    try {
      await платитьПроцент(change, з.игра);
      хаптикСерия(["heavy", "medium", "light"], 80);
      setИтог(как);
      onСнят?.(как);
    } catch (e: any) {
      setОшибка(ТТ.ошибка(e?.message ?? ""));
      трясти(сцена.current, 8, 300);
      хаптикУведомление("error");
    }
    setЗанят(false);
  };

  const снят = итог ?? (з.снят && з.снят !== "debt" ? з.снят : null);

  return (
    <div className="event-backdrop fixed inset-0 z-[96] flex items-end justify-center bg-black/80 sm:items-center" onClick={onЗакрыть}>
      <div ref={сцена} className="seal-modal w-full max-w-md overflow-y-auto" style={{ maxHeight: "92vh" }} onClick={(e) => e.stopPropagation()}>
        <div className="relative flex items-end gap-3 px-4 pt-4">
          <Картинка путь={АССЕТЫ.папки.персонажи + АССЕТЫ.персонажи.обмен} fallback={<span className="text-6xl">🧔</span>} className="seal-merchant h-28 w-auto shrink-0" />
          <div className="mb-3 flex-1">
            <div className="text-[11px] font-extrabold uppercase tracking-widest text-red-300/80">{ТТ.залог} · {названиеИгры(з.игра ?? "")}</div>
            <div className="seal-bubble mt-1.5">{снят ? ТТ.сняли[снят] : реплика}</div>
          </div>
        </div>

        <div className="space-y-4 p-4">
          {снят ? (
            <>
              <div className="seal-freed">
                <Печать разбита />
              </div>
              {снят === "debt" && <div className="seal-debt-note">{ТТ.расписка(процентДолга())}<div className="mt-0.5 text-[11px] font-normal text-white/55">{ТТ.распискаДо}</div></div>}
            </>
          ) : (
            <>
              <div>
                <div className="text-[15px] font-bold leading-tight">{ТТ.заданияЗаголовок}</div>
                <div className="mb-2.5 mt-1 text-[11px] leading-snug text-white/50">{ТТ.заданияПодсказка}</div>
                <div className="space-y-2">
                  {з.задания.map((x) => <СтрокаЗадания key={x.id} з={x} />)}
                  {з.задания.length === 0 && <div className="h-24 animate-pulse rounded-xl bg-white/5" />}
                </div>
              </div>

              {з.снят !== "debt" && (
                <>
                  <div className="rounded-xl bg-white/5 p-3">
                    <div className="text-[15px] font-bold leading-tight">{ТТ.процентЗаголовок}</div>
                    <div className="mt-1 text-[11px] leading-snug text-white/50">{ТТ.процентПодсказка(процентДолга())}</div>
                    {!точно ? (
                      <button disabled={занят} onClick={() => setТочно(true)} className="seal-btn seal-btn-debt mt-2 w-full">{ТТ.процент(процентДолга())}</button>
                    ) : (
                      <div className="seal-confirm mt-2 rounded-xl border border-red-500/40 bg-red-950/40 p-2.5">
                        <div className="text-[14px] font-bold text-red-300">{ТТ.процентТочно(процентДолга())}</div>
                        <div className="mt-1 text-[11px] leading-snug text-white/60">{ТТ.процентТочноТекст(процентДолга())}</div>
                        <div className="mt-2 flex gap-2">
                          <button disabled={занят} onClick={() => setТочно(false)} className="flex-1 rounded-xl bg-white/10 py-2 text-sm font-bold">{ТТ.процентНет}</button>
                          <button disabled={занят} onClick={() => снять("debt")} className="seal-btn seal-btn-debt flex-1">{ТТ.процентДа}</button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
              {з.снят === "debt" && <div className="seal-debt-note">{ТТ.расписка(процентДолга())}</div>}
            </>
          )}
          {ошибка && <p className="text-center text-sm text-red-400">{ошибка}</p>}
          <button onClick={onЗакрыть} className="w-full rounded-xl bg-white/10 py-2.5 text-sm font-bold">{ТТ.закрыть}</button>
        </div>
      </div>
    </div>
  );
}

/** Экран игры в залоге: вместо игры — окно «Залог», после закрытия — назад к списку. */
export function ЗапертаяИгра({ игра, children }: { игра: string; children: ReactNode }) {
  const { user } = useUser();
  useИвенты(5000);
  const navigate = useNavigate();
  if (!заперта(user, игра)) return <>{children}</>;
  return (
    <div className="min-h-screen bg-[#120a0a]">
      <ОкноЗалога onЗакрыть={() => navigate("/games")} />
    </div>
  );
}

/** «−N торговцу»: всплывает при каждом выигрыше, пока игрок сидит на проценте. Живёт поверх всех экранов. */
export function ДоляТорговца() {
  // «доля торговцу» (Месть торговца) и «налог в казну» (Налог на роскошь) — одной всплывашкой
  const [список, setСписок] = useState<{ id: number; ч: { chips: number; tickets: number; hearts: number }; казна?: boolean; тест?: boolean }[]>([]);
  useEffect(() => {
    let n = 0;
    const показать = (x: { ч: { chips: number; tickets: number; hearts: number }; казна?: boolean; тест?: boolean }) => {
      const id = ++n;
      setСписок((с) => [...с, { id, ...x }]);
      setTimeout(() => setСписок((с) => с.filter((y) => y.id !== id)), 2200);
    };
    const доля = (e: Event) => показать({ ч: (e as CustomEvent).detail });
    const налог = (e: Event) => {
      const д = (e as CustomEvent).detail as { налог: number; тест: boolean };
      показать({ ч: { chips: д.налог, tickets: 0, hearts: 0 }, казна: true, тест: д.тест });
    };
    window.addEventListener("merchant-cut", доля);
    window.addEventListener("treasury-tax", налог);
    return () => { window.removeEventListener("merchant-cut", доля); window.removeEventListener("treasury-tax", налог); };
  }, []);
  if (!список.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-36 z-[90] flex flex-col items-center gap-1">
      {список.map((x) => (
        <div key={x.id} className={`merchant-cut ${x.казна ? "merchant-cut-tax" : ""}`}>
          <Картинка путь={АССЕТЫ.папки.персонажи + АССЕТЫ.персонажи.обмен} fallback={<span>🧔</span>} className="h-7 w-auto" />
          {([["chips", "фишки"], ["tickets", "билеты"], ["hearts", "хэпэшки"]] as const).filter(([к]) => x.ч[к] > 0).map(([к, и]) => (
            <span key={к} className="flex items-center gap-0.5">{ТТ.доля(x.ч[к])}<Иконка имя={и} размер={16} /></span>
          ))}
          <span className="text-white/70">{x.казна ? Т.ивенты.казна.вКазну : ТТ.торговцу}</span>
          {x.тест && <span className="text-[10px] text-white/50">({Т.ивенты.казна.тестНалога})</span>}
        </div>
      ))}
    </div>
  );
}

/**
 * Цена с наценкой торговца или скидкой Ярмарки: мелко зачёркнутая старая и новая. Без событий — просто цена.
 * новая — если считается не просто от цены (особые кости: доля хэпэшек с потолком).
 */
export function ЦенаСНаценкой({ цена, новая: своя }: { цена: number; новая?: number }) {
  useНабег();
  const новая = своя ?? сНаценкой(цена);
  if (новая === цена) return <>{цена}</>;
  return (
    <span className="flex flex-col items-center leading-none">
      <span className="price-old text-[9px] font-semibold">{цена}</span>
      <span className={новая < цена ? "price-down" : "price-up"}>{новая}</span>
    </span>
  );
}

/**
 * Плашка «+20%» за рекорд. В выходку «Рекорды не платят» — сломана пополам, без блеска.
 * className — положение, отступы и шрифт (как у обычной плашки).
 */
export function ПлашкаРекорда({ className = "", style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  const набег = useНабег();
  if (набег !== "no-records") return <span className={`record-shimmer ${className}`} style={style}>{children}</span>;
  return (
    <span className={`record-broken ${className}`} style={style}>
      <span className="invisible">{children}</span>
      <span className="record-half record-half-l">{children}</span>
      <span className="record-half record-half-r" aria-hidden>{children}</span>
    </span>
  );
}

/** Цепи поверх блока (без печати) — рекорды в выходку «Рекорды не платят». */
export function Цепи() {
  return (
    <div className="record-chains pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
      <div className="seal-chain seal-chain-a" />
      <div className="seal-chain seal-chain-b" />
    </div>
  );
}

/** Класс полоски мастерства: в выходку «Мастерство втрое медленнее» — зловещая. */
export function useКлассМастерства(): string {
  return useНабег() === "mastery-nerf" ? "mastery-cursed" : "";
}

export { ИВЕНТ };
