import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { listUsers, updateUser, deleteUser } from "../api/users";
import type { User } from "../types";
import { Т } from "../texts";
import { загрузитьСтатистику, загрузитьВсеДуэли, загрузитьВсеРекорды } from "../lib/stats";
import type { СтрокаСтатистики, СтрокаДуэли, СтрокаРекорда } from "../lib/stats";
import { загрузитьЛенту, слушатьЛенту } from "../lib/activity";
import type { ЗаписьЛенты } from "../lib/activity";
import { уровеньОпытаСлота } from "../game/slotXp";
import { ОПЫТ_СЛОТА } from "../config";
import СтатистикаАдмина from "./AdminStats";
import РассылкаАдмина from "./AdminBroadcast";
import ЛентаАдмина from "./AdminFeed";
import ЗначокУчастника from "../components/VerifiedBadge";

// Поля, которые админ может править (названия подписей — в src/texts.ts, раздел админка.поля)
const ПОЛЯ: (keyof User)[] = [
  "chips", "tickets", "hearts", "slot_spins", "free_spin_level", "salary_level", "exchange_fee", "time_level", "trash_level",
  "best_ksuha_run", "puzzles_solved", "best_match3", "best_jira_level", "best_babka_crash", "best_drift_boss",
];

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
  const [вкладка, setВкладка] = useState<"игроки" | "статистика" | "лента" | "рассылка">("игроки");
  const [банId, setБанId] = useState("");

  const загрузить = async () => {
    setЗагрузка(true);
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
      setЛента(л);
    } catch (e: any) {
      setОшибка(Т.админка.ошибкиЗагрузки(e.message ?? ""));
    }
    setЗагрузка(false);
  };

  // Игроков грузим только когда точно известно, что пользователь — админ
  useEffect(() => {
    if (isAdmin) загрузить();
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

  const изменитьЛокально = (id: number, ключ: keyof User, значение: number) =>
    setИгроки((л) => л.map((u) => (u.telegram_id === id ? { ...u, [ключ]: значение } : u)));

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
      const сохранён = await updateUser(u.telegram_id, patch);
      setИгроки((л) => л.map((x) => (x.telegram_id === u.telegram_id ? сохранён : x)));
      setСообщение(Т.админка.сохранён(u.nickname));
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

  return (
    <div className="p-4 pb-16">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-2xl font-bold">{Т.админка.заголовок}</h1>
        <Link to="/" className="btn btn-secondary !px-3 !py-2 text-sm">{Т.админка.вИгру}</Link>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(["игроки", "статистика", "лента", "рассылка"] as const).map((в) => (
          <button key={в} onClick={() => setВкладка(в)} className={`btn !px-3 !py-2 text-sm ${вкладка === в ? "btn-primary" : "btn-secondary"}`}>
            {Т.админка.вкладки[в]}
          </button>
        ))}
        <button onClick={загрузить} title="Обновить цифры" className="btn btn-secondary ml-auto !px-3 !py-2 text-sm">↻</button>
      </div>

      {вкладка === "игроки" && (
      <>
      <div className="mb-3 flex gap-2">
        <input
          value={поиск}
          onChange={(e) => setПоиск(e.target.value)}
          placeholder={Т.админка.поиск}
          className="w-full rounded-xl bg-surface px-4 py-2 outline-none focus:ring-2 focus:ring-brand-blue"
        />
        <button onClick={загрузить} className="btn btn-secondary !px-3">↻</button>
      </div>

      <div className="card mb-3 flex flex-wrap items-center gap-2 p-3">
        <span className="text-sm text-white/70">Бан по ID:</span>
        <input value={банId} onChange={(e) => setБанId(e.target.value)} placeholder="telegram_id" className="w-40 rounded-lg bg-surface2 px-2 py-1 text-white" />
        <button onClick={() => баньПоId(true)} className="btn btn-danger !px-3 !py-2 text-sm">Забанить</button>
        <button onClick={() => баньПоId(false)} className="btn btn-primary !px-3 !py-2 text-sm">Разбанить</button>
      </div>
      <p className="mb-3 text-sm text-white/60">
        {Т.админка.показано(найденные.length, игроки.length)}
        {загрузка && Т.админка.загрузка}
      </p>
      {сообщение && <p className="mb-2 text-sm text-brand-yellow">{сообщение}</p>}
      {ошибка && <p className="mb-2 text-sm text-red-400">{ошибка}</p>}

      <div className="flex flex-col gap-3">
        {найденные.map((u) => (
          <div key={u.telegram_id} className="card p-3">
            <div className="mb-2 flex flex-wrap items-center gap-1.5 font-bold">
              <span>{u.emoji}</span>
              {u.verified && <ЗначокУчастника размер={15} />}
              <span>{u.nickname}</span>
              <span className="text-xs font-normal text-white/50">id {u.telegram_id}</span>
            </div>
            <label className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={!!u.verified}
                onChange={(e) => pereklyuchitUchastnika(u, e.target.checked)}
                className="h-4 w-4 accent-sky-400"
              />
              <span className="font-bold">{Т.админка.участник}</span>
              <span className="text-xs text-white/50">{Т.админка.участникПодсказка}</span>
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {ПОЛЯ.filter((п) => u[п] !== undefined).map((п) => (
                <label key={п} className="text-xs text-white/60">
                  {Т.админка.поля[п]}
                  <input
                    type="number"
                    min={п === "slot_spins" ? 1 : 0}
                    value={п === "slot_spins" ? уровеньОпытаСлота(u.slot_spins ?? 0).уровень : (u[п] as number)}
                    onChange={(e) =>
                      п === "slot_spins"
                        ? изменитьЛокально(u.telegram_id, п, спиновНаУровень(Number(e.target.value)))
                        : изменитьЛокально(u.telegram_id, п, Number(e.target.value))
                    }
                    className="mt-1 w-full rounded-lg bg-surface2 px-2 py-1 text-white"
                  />
                </label>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <button onClick={() => сохранить(u)} disabled={сохраняется === u.telegram_id} className="btn btn-primary !px-4 !py-2 text-sm">
                {сохраняется === u.telegram_id ? Т.админка.сохраняем : Т.админка.сохранить}
              </button>
              <button onClick={() => переключитьБан(u, !u.banned)} className={`btn !px-4 !py-2 text-sm ${u.banned ? "btn-primary" : "btn-secondary"}`}>{u.banned ? "Разбанить" : "Забанить"}</button>
              <button onClick={() => удалить(u)} className="btn btn-danger !px-4 !py-2 text-sm">{Т.админка.удалить}</button>
            </div>
          </div>
        ))}
        {!загрузка && найденные.length === 0 && <p className="text-center text-white/50">{Т.админка.никогоНеНашли}</p>}
      </div>
      </>
      )}
      {вкладка === "статистика" && (
        <СтатистикаАдмина игроки={игроки} статистика={статистика} дуэли={дуэли} рекорды={рекорды} лента={лента} />
      )}
      {вкладка === "лента" && <ЛентаАдмина лента={лента} всего={лента.length} />}
      {вкладка === "рассылка" && <РассылкаАдмина игроки={игроки} />}
    </div>
  );
}
