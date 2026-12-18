import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { listUsers, updateUser, deleteUser } from "../api/users";
import { supabase } from "../lib/supabase";
import { КЛЮЧ_ТЕСТЕРА, КАТЕГОРИИ, ключОчков } from "../lib/curses";
import { ПРЕФ_БОЯ } from "../lib/fight";
import type { ПравкаРогалика } from "./AdminRogue";
import type { User } from "../types";
import { Т } from "../texts";
import { загрузитьСтатистику, загрузитьВсеДуэли, загрузитьВсеРекорды } from "../lib/stats";
import type { СтрокаСтатистики, СтрокаДуэли, СтрокаРекорда } from "../lib/stats";
import { загрузитьЛенту, слушатьЛенту, сТекущимиИменами } from "../lib/activity";
import type { ЗаписьЛенты } from "../lib/activity";
import { ОПЫТ_СЛОТА, МАСТЕРСТВО, РЕЙТИНГИ_АДМИНКИ, ПРЕСТИЖ, ПРЕСТИЖ_СЛОТА } from "../config";
import { ценаПрестижа, ключПрестижа } from "../game/mastery";
import { ценаПрестижаСлота, КЛЮЧ_ПРЕСТИЖА_СЛОТА } from "../game/slotXp";
import СтатистикаАдмина from "./AdminStats";
import РассылкаАдмина from "./AdminBroadcast";
import ЛентаАдмина from "./AdminFeed";
import ЗащитаАдмина from "./AdminSecurity";
import ТестИвентов from "./AdminEventTest";
import СилаИгроков from "./AdminStrength";
import КарточкаИгрока, { РАЗДЕЛЫ } from "./AdminPlayerCard";

// Поля, которые админ может править (названия подписей — в src/texts.ts, раздел админка.поля)
const ПОЛЯ: (keyof User)[] = РАЗДЕЛЫ.flatMap((р) => р.поля);

// Раздел «Статистика игроков» перенесён на вкладку «Статистика» (src/admin/AdminStats.tsx).
function спиновНаУровень(лвл: number): number {
  const пороги = ОПЫТ_СЛОТА.спинов;
  return пороги[Math.min(пороги.length, Math.max(1, лвл)) - 1];
}

export default function AdminPage() {
  const { isAdmin } = useUser();
  const [игроки, setИгроки] = useState<User[]>([]);
  const [поиск, setПоиск] = useState("");
  const [загрузка, setЗагрузка] = useState(false);
  const [ошибка, setОшибка] = useState("");
  const [сообщение, setСообщение] = useState("");
  const [сохраняется, setСохраняется] = useState<number | null>(null);
  const [статистика, setСтатистика] = useState<СтрокаСтатистики[]>([]);
  const [дуэли, setДуэли] = useState<СтрокаДуэли[]>([]);
  const [рекорды, setРекорды] = useState<СтрокаРекорда[]>([]);
  const [лента, setЛента] = useState<ЗаписьЛенты[]>([]);
  const [вкладка, setВкладка] = useState<"игроки" | "статистика" | "лента" | "рассылка" | "события" | "защита">("игроки");
  const [банId, setБанId] = useState("");
  const [инструменты, setИнструменты] = useState(false);

  const [метка, setМетка] = useState(0); // растёт при каждом обновлении — статистика перезагружает то, что берёт из ленты
  const загрузить = async (тихо = false) => {
    if (!тихо) setЗагрузка(true);
    setОшибка("");
    try {
      // Всё, что нужно вкладкам «Статистика» и «Лента», тянем одним заходом
      const [список, стат, д, р, л] = await Promise.all([
        listUsers(),
        загрузитьСтатистику().catch(() => [] as СтрокаСтатистики[]),
        загрузитьВсеДуэли().catch(() => [] as СтрокаДуэли[]),
        загрузитьВсеРекорды().catch(() => [] as СтрокаРекорда[]),
        загрузитьЛенту().catch(() => [] as ЗаписьЛенты[]),
      ]);
      setИгроки(список);
      setСтатистика(стат);
      setДуэли(д);
      setРекорды(р);
      setЛента((было) => (тихо ? [...л, ...было.filter((x) => !л.some((y) => y.id === x.id))].sort((а, б) => б.id - а.id).slice(0, 300) : л));
      setМетка((м) => м + 1);
    } catch (e: any) {
      setОшибка(Т.админка.ошибкиЗагрузки(e.message ?? ""));
    }
    setЗагрузка(false);
  };

  // Игроков грузим только когда точно известно, что пользователь — админ
  useEffect(() => {
    if (isAdmin) загрузить();
  }, [isAdmin]);
  // Статистика живая: раз в СТАТИСТИКА_АДМИНКИ минут всё перечитывается тихо (без «Загрузка…»), пока вкладка открыта
  useEffect(() => {
    if (!isAdmin) return;
    const т = setInterval(() => { if (document.visibilityState === "visible") загрузить(true); }, РЕЙТИНГИ_АДМИНКИ.обновлятьМинут * 60_000);
    return () => clearInterval(т);
  }, [isAdmin]);

  // Живая лента. Подписка одна на всю админку и только у админа — на игру это не влияет.
  useEffect(() => {
    if (!isAdmin) return;
    return слушатьЛенту((з) =>
      setЛента((л) => [з, ...л.filter((x) => x.id !== з.id)].slice(0, 300)),
    );
  }, [isAdmin]);

  // Поиск по нику (и по telegram_id)
  const найденные = useMemo(() => {
    const q = поиск.trim().toLowerCase();
    if (!q) return игроки;
    return игроки.filter(
      (u) => u.nickname.toLowerCase().includes(q) || String(u.telegram_id).includes(q)
    );
  }, [игроки, поиск]);

  // --- Защита доступа ---
  if (isAdmin === null) return <div className="p-6 text-center">{Т.админка.проверкаДоступа}</div>;
  if (!isAdmin) return <Navigate to="/" replace />; // не админ — на главную

  // Какие игроки правлены, но не сохранены (и у кого правили мастерство — его пишем только тогда)
  const [изменённые, setИзменённые] = useState<Set<number>>(new Set());
  const [мастерствоПравили, setМастерствоПравили] = useState<Set<number>>(new Set());
  const отметить = (set: (f: (s: Set<number>) => Set<number>) => void, id: number, да = true) =>
    set((s) => { const н = new Set(s); if (да) н.add(id); else н.delete(id); return н; });

  const изменитьЛокально = (id: number, ключ: keyof User, значение: number) => {
    setИгроки((л) => л.map((u) => (u.telegram_id === id ? { ...u, [ключ]: значение } : u)));
    отметить(setИзменённые, id);
  };
  // Уровень мастерства → опыт: начало уровня (уровень × очков на уровень)
  const изменитьМастерство = (id: number, игра: string, уровень: number) => {
    setИгроки((л) => л.map((u) => {
      if (u.telegram_id !== id) return u;
      const было = u.mastery ?? {};
      return { ...u, mastery: { ...было, [игра]: { ...(было[игра] ?? {}), xp: Math.max(0, уровень) * МАСТЕРСТВО.очковНаУровень } } };
    }));
    отметить(setИзменённые, id);
    отметить(setМастерствоПравили, id);
  };

  // Уровень престижа → опыт престижа: начало уровня (сумма цен уровней 1…L); игра "slot" — престиж слота
  const изменитьПрестиж = (id: number, игра: string, уровень: number) => {
    const слот = игра === "slot";
    const L = Math.max(0, Math.min(слот ? ПРЕСТИЖ_СЛОТА.максУровень : ПРЕСТИЖ.максУровень, Math.floor(уровень || 0)));
    let xp = 0;
    for (let i = 1; i <= L; i++) xp += слот ? ценаПрестижаСлота(i) : ценаПрестижа(игра, i);
    const ключ = слот ? КЛЮЧ_ПРЕСТИЖА_СЛОТА : ключПрестижа(игра);
    setИгроки((л) => л.map((u) => (u.telegram_id !== id ? u : { ...u, mastery: { ...(u.mastery ?? {}), [ключ]: { xp } } })));
    отметить(setИзменённые, id);
    отметить(setМастерствоПравили, id);
  };

  const сохранить = async (u: User) => {
    setСохраняется(u.telegram_id);
    setОшибка("");
    try {
      // Только целые числа, не меньше нуля
      const patch: Partial<User> = {};
      // Пропускаем поля, которых нет у игрока (например, если колонка ещё не создана в базе)
      ПОЛЯ.forEach((п) => {
        if (u[п] === undefined) return;
        (patch as any)[п] = Math.max(0, Math.floor(Number(u[п]) || 0));
      });
      if (мастерствоПравили.has(u.telegram_id) && u.mastery) patch.mastery = u.mastery;
      const сохранён = await updateUser(u.telegram_id, patch);
      setИгроки((л) => л.map((x) => (x.telegram_id === u.telegram_id ? сохранён : x)));
      отметить(setИзменённые, u.telegram_id, false);
      отметить(setМастерствоПравили, u.telegram_id, false);
      setСообщение(Т.админка.сохранён(u.nickname));
    } catch (e: any) {
      setОшибка(Т.админка.ошибкаСохранения(e.message ?? ""));
    }
    setСохраняется(null);
  };

  // Рогалик (бой с торговцем): очки проклятий в mastery и состояние mfight: в artifacts — пишутся поверх свежих из базы,
  // остальное в mastery/artifacts не трогаем
  const сохранитьРогалик = async (u: User, п: ПравкаРогалика) => {
    setСохраняется(u.telegram_id);
    setОшибка("");
    try {
      const { data, error } = await supabase.from("users").select("mastery, artifacts").eq("telegram_id", u.telegram_id).single();
      if (error) throw error;
      const м = { ...((data?.mastery ?? {}) as Record<string, { xp: number }>) };
      for (const к of КАТЕГОРИИ) м[ключОчков(к)] = { xp: Math.max(0, Math.floor(п.очки[к] || 0)) };
      const а = ((data?.artifacts ?? []) as string[]).filter((x) => !x.startsWith(ПРЕФ_БОЯ));
      if (п.бой) а.push(ПРЕФ_БОЯ + JSON.stringify(п.бой));
      const сохранён = await updateUser(u.telegram_id, { mastery: м, artifacts: а });
      // в карточке остаются несохранённые правки других полей
      setИгроки((л) => л.map((x) => (x.telegram_id === u.telegram_id ? { ...x, mastery: сохранён.mastery, artifacts: сохранён.artifacts } : x)));
      setСообщение(Т.админка.рогалик.сохранён(u.nickname));
    } catch (e: any) {
      setОшибка(Т.админка.ошибкаСохранения(e.message ?? ""));
    }
    setСохраняется(null);
  };

  const удалить = async (u: User) => {
    if (!confirm(Т.админка.подтверждениеУдаления(u.nickname))) return;
    try {
      await deleteUser(u.telegram_id);
      setИгроки((л) => л.filter((x) => x.telegram_id !== u.telegram_id));
      setСообщение(Т.админка.удалён(u.nickname));
    } catch (e: any) {
      setОшибка(Т.админка.ошибкаУдаления(e.message ?? ""));
    }
  };

  const переключитьБан = async (u: User, забанить: boolean) => {
    if (забанить && !confirm(`Забанить ${u.nickname}?`)) return;
    try {
      const сохранён = await updateUser(u.telegram_id, { banned: забанить });
      setИгроки((л) => л.map((x) => (x.telegram_id === u.telegram_id ? сохранён : x)));
      setСообщение(`${u.nickname}: ${забанить ? "забанен" : "разбанен"}`);
    } catch (e: any) {
      setОшибка(e.message ?? "Ошибка");
    }
  };

  const баньПоId = async (забанить: boolean) => {
    const id = Number(банId);
    if (!id) return;
    try {
      const сохранён = await updateUser(id, { banned: забанить });
      setИгроки((л) => л.map((x) => (x.telegram_id === id ? сохранён : x)));
      setСообщение(`id ${id}: ${забанить ? "забанен" : "разбанен"}`);
    } catch (e: any) {
      setОшибка(e.message ?? "Ошибка");
    }
  };

  // Галочка «Участник»: даёт значок рядом с эмодзи и право на 1–3 места в лидерборде
  const pereklyuchitUchastnika = async (u: User, uchastnik: boolean) => {
    try {
      const sohranen = await updateUser(u.telegram_id, { verified: uchastnik });
      setИгроки((l) => l.map((x) => (x.telegram_id === u.telegram_id ? sohranen : x)));
      setСообщение(uchastnik ? Т.админка.участникСтал(u.nickname) : Т.админка.участникСнят(u.nickname));
    } catch (e: any) {
      setОшибка(e.message ?? Т.админка.ошибкаСохранения(""));
    }
  };

  // Галочка «Бот» (миграция 029): игрок не попадает в рекорды мини-игр, лидерборд и статистику
  const переключитьБота = async (u: User, бот: boolean) => {
    try {
      const сохранён = await updateUser(u.telegram_id, { is_bot: бот });
      setИгроки((л) => л.map((x) => (x.telegram_id === u.telegram_id ? сохранён : x)));
      setСообщение(бот ? Т.админка.ботСтал(u.nickname) : Т.админка.ботСнят(u.nickname));
    } catch (e: any) {
      setОшибка(e.message ?? Т.админка.ошибкаСохранения(""));
    }
  };

  // Галочка «Тестер проклятых игр»: открывает игроку проклятые игры и бой с торговцем до релиза.
  // Флаг — в users.mastery; mastery читаем свежий из базы прямо перед записью, чтобы не затереть опыт, набранный с момента загрузки списка.
  const переключитьТестера = async (u: User, да: boolean) => {
    try {
      const { data, error } = await supabase.from("users").select("mastery").eq("telegram_id", u.telegram_id).single();
      if (error) throw error;
      const м = { ...((data?.mastery ?? {}) as Record<string, { xp: number }>) };
      if (да) м[КЛЮЧ_ТЕСТЕРА] = { xp: 1 }; else delete м[КЛЮЧ_ТЕСТЕРА];
      const сохранён = await updateUser(u.telegram_id, { mastery: м });
      setИгроки((л) => л.map((x) => (x.telegram_id === u.telegram_id ? сохранён : x)));
      setСообщение(да ? Т.админка.тестерСтал(u.nickname) : Т.админка.тестерСнят(u.nickname));
    } catch (e: any) {
      setОшибка(e.message ?? Т.админка.ошибкаСохранения(""));
    }
  };

  return (
    <div className="p-4 pb-16">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-2xl font-bold">{Т.админка.заголовок}</h1>
        <Link to="/" className="btn btn-secondary !px-3 !py-2 text-sm">{Т.админка.вИгру}</Link>
      </div>

      <div className="mb-3 flex items-center gap-2">
        {/* вкладки листаются по горизонтали, если не помещаются */}
        <div className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-2xl bg-surface p-1 ring-1 ring-white/10" style={{ touchAction: "pan-x" }}>
          {(["игроки", "статистика", "лента", "рассылка", "события", "защита"] as const).map((в) => (
            <button key={в} onClick={(e) => { setВкладка(в); e.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" }); }}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-[13px] font-bold transition-colors ${вкладка === в ? "bg-brand-blue text-white shadow" : "text-white/55 active:bg-white/5"}`}>
              {Т.админка.вкладки[в]}
            </button>
          ))}
        </div>
        <button onClick={() => загрузить()} title="Обновить цифры" className={`h-10 w-10 shrink-0 rounded-2xl bg-surface text-lg ring-1 ring-white/10 ${загрузка ? "animate-spin" : ""}`}>↻</button>
      </div>

      {вкладка === "игроки" && (
      <>
      <div className="mb-2 flex gap-2">
        <input
          value={поиск}
          onChange={(e) => setПоиск(e.target.value)}
          placeholder={Т.админка.поиск}
          className="h-11 w-full rounded-2xl bg-surface px-4 text-base outline-none ring-1 ring-white/10 focus:ring-2 focus:ring-brand-blue"
        />
        <button onClick={() => setИнструменты(!инструменты)} className={`h-11 shrink-0 rounded-2xl px-3 text-sm font-bold ring-1 ring-white/10 ${инструменты ? "bg-brand-blue text-white" : "bg-surface text-white/70"}`}>
          {Т.админка.банПоId}
        </button>
      </div>

      {инструменты && (
        <div className="card mb-2 flex items-center gap-2 p-2.5">
          <input value={банId} onChange={(e) => setБанId(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="telegram_id"
            className="h-10 min-w-0 flex-1 rounded-xl bg-black/30 px-3 text-base text-white outline-none ring-1 ring-white/10" />
          <button onClick={() => баньПоId(true)} className="h-10 rounded-xl bg-amber-500/15 px-3 text-sm font-bold text-amber-300">{Т.админка.забанить}</button>
          <button onClick={() => баньПоId(false)} className="h-10 rounded-xl bg-emerald-500/15 px-3 text-sm font-bold text-emerald-300">{Т.админка.разбанить}</button>
        </div>
      )}
      <p className="mb-3 text-sm text-white/60">
        {Т.админка.показано(найденные.length, игроки.length)}
        {загрузка && Т.админка.загрузка}
      </p>
      {сообщение && <p className="mb-2 text-sm text-brand-yellow">{сообщение}</p>}
      {ошибка && <p className="mb-2 text-sm text-red-400">{ошибка}</p>}

      <div className="flex flex-col gap-2">
        {найденные.map((u) => (
          <КарточкаИгрока
            key={u.telegram_id}
            u={u}
            изменён={изменённые.has(u.telegram_id)}
            сохраняется={сохраняется === u.telegram_id}
            onПоле={(ключ, n) => изменитьЛокально(u.telegram_id, ключ, ключ === "slot_spins" ? спиновНаУровень(n) : n)}
            onМастерство={(игра, уровень) => изменитьМастерство(u.telegram_id, игра, уровень)}
            onПрестиж={(игра, уровень) => изменитьПрестиж(u.telegram_id, игра, уровень)}
            onСохранить={() => сохранить(u)}
            onУчастник={(да) => pereklyuchitUchastnika(u, да)}
            onБот={(да) => переключитьБота(u, да)}
            onТестер={(да) => переключитьТестера(u, да)}
            onРогалик={(п) => сохранитьРогалик(u, п)}
            onБан={(да) => переключитьБан(u, да)}
            onУдалить={() => удалить(u)}
          />
        ))}
        {!загрузка && найденные.length === 0 && <p className="text-center text-white/50">{Т.админка.никогоНеНашли}</p>}
      </div>
      </>
      )}
      {вкладка === "статистика" && (
        <СтатистикаАдмина игроки={игроки} статистика={статистика} дуэли={дуэли} рекорды={рекорды} лента={сТекущимиИменами(лента, игроки)} метка={метка} />
      )}
      {вкладка === "лента" && <ЛентаАдмина лента={лента} всего={лента.length} игроки={игроки} />}
      {вкладка === "рассылка" && <РассылкаАдмина игроки={игроки} />}
      {вкладка === "события" && <><ТестИвентов /><СилаИгроков /></>}
      {вкладка === "защита" && <ЗащитаАдмина игроки={игроки} дуэли={дуэли} />}
    </div>
  );
}
