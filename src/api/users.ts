// Все запросы к базе про игроков и админов — только здесь.
// Позже сюда же добавим функции слота, обмена и т.д.
import { supabase } from "../lib/supabase";
import { СТАРТ, ОБМЕН } from "../config";
import type { User } from "../types";

// ---------- Боты (миграция 029): не в рекордах, лидерборде и статистике ----------
let колонкаБотов: Promise<boolean> | null = null;
/** Есть ли в базе колонка is_bot (до миграции 029 её нет — тогда фильтр не ставим). */
export function ботыЕсть(): Promise<boolean> {
  колонкаБотов ??= Promise.resolve(supabase.from("users").select("is_bot").limit(1))
    .then(({ error }) => !error).catch(() => false);
  return колонкаБотов;
}
/** Убрать ботов из запроса к users, если колонка есть (есть = await ботыЕсть()).
 *  Сам запрос не await-ить до конца цепочки: await запускает его. */
function безБотов<Q>(q: Q, есть: boolean): Q {
  return есть ? (q as any).eq("is_bot", false) : q;
}

export async function getUser(telegramId: number): Promise<User | null> {
  const { data, error } = await supabase
    .from("users").select("*").eq("telegram_id", telegramId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function createUser(telegramId: number, nickname: string, emoji: string): Promise<User> {
  const { data, error } = await supabase
    .from("users")
    .insert({
      telegram_id: telegramId,
      nickname,
      emoji,
      chips: СТАРТ.фишки,
      tickets: СТАРТ.билеты,
      hearts: СТАРТ.хэпэшки,
      exchange_fee: ОБМЕН.базоваяКомиссияПроцентов,
    })
    .select().single();
  if (error) throw error;
  return data;
}

export async function updateUser(telegramId: number, patch: Partial<User>): Promise<User> {
  const { data, error } = await supabase
    .from("users").update(patch).eq("telegram_id", telegramId).select().single();
  if (error) throw error;
  return data;
}

/** Изменение игрока одним атомарным действием в базе (миграция 020_user_apply).
 *  inc — прибавить, set — записать, mastery — прибавить опыт мастерства по играм. */
export async function applyUser(
  telegramId: number,
  inc: Record<string, number>,
  set: Partial<User>,
  mastery: Record<string, number>,
): Promise<User> {
  const { data, error } = await supabase.rpc("user_apply", { p_id: telegramId, p_inc: inc, p_set: set, p_mastery: mastery });
  if (error) throw error;
  return data as User;
}

/** В базе ещё нет функции user_apply (миграция 020 не выполнена). */
export const нетФункцииApply = (e: any) =>
  e?.code === "PGRST202" || /user_apply/.test(String(e?.message ?? ""));

export async function listUsers(): Promise<User[]> {
  const { data, error } = await supabase
    .from("users").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function deleteUser(telegramId: number): Promise<void> {
  const { error } = await supabase.from("users").delete().eq("telegram_id", telegramId);
  if (error) throw error;
  // Счётчики статистики принадлежат профилю: если игрок зарегистрируется заново, он начнёт с нуля.
  // Дуэли и рекорды не удаляем (это история других игроков), админка отсекает их по дате регистрации.
  await supabase.from("user_stats").delete().eq("telegram_id", telegramId).then(() => {}, () => {});
}

export async function isAdmin(telegramId: number): Promise<boolean> {
  const { data, error } = await supabase
    .from("admins").select("telegram_id").eq("telegram_id", telegramId).maybeSingle();
  if (error) throw error;
  return !!data;
}

export type КолонкаРекорда = "best_ksuha_run" | "best_match3" | "best_jira_level" | "best_babka_crash" | "best_drift_boss" | "puzzles_solved"
  | "best_cursed_ksuha" | "best_cursed_babka" | "best_cursed_drift" | "best_cursed_match3" | "best_cursed_jira" | "best_cursed_puzzle";
export interface Рекорд { telegram_id: number; nickname: string; значение: number }

/** Глобальный рекорд в игре: кто и сколько (максимум среди всех игроков). */
export async function getGlobalRecord(колонка: КолонкаРекорда): Promise<Рекорд | null> {
  const { data, error } = await (безБотов(supabase
    .from("users")
    .select(`telegram_id, nickname, ${колонка}`), await ботыЕсть()))
    .order(колонка, { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const строка = data as any;
  return { telegram_id: строка.telegram_id, nickname: строка.nickname, значение: строка[колонка] ?? 0 };
}

// ---------- Лидерборд ----------
export interface СтрокаЛидерборда {
  telegram_id: number;
  nickname: string;
  emoji: string;
  hearts: number;
  verified?: boolean; // участник со значком — только он может занимать 1–3 места
}

/** Топ игроков по хэпэшкам (при равенстве выше тот, кто зарегистрировался раньше). */
export async function getLeaderboard(limit: number): Promise<СтрокаЛидерборда[]> {
  const колонки = "telegram_id, nickname, emoji, hearts, verified";
  const б = await ботыЕсть();
  // Участники со значком берутся все — они и занимают призовые места 1–3
  const участники = await (безБотов(supabase
    .from("users")
    .select(колонки), б))
    .eq("verified", true)
    .order("hearts", { ascending: false })
    .order("created_at", { ascending: true });
  if (участники.error) throw участники.error;
  const есть = участники.data ?? [];
  const остаток = Math.max(0, limit - есть.length);
  if (остаток === 0) return есть as СтрокаЛидерборда[];
  // Остальные — сколько осталось строк; выше 4-го места они не поднимутся
  const остальные = await (безБотов(supabase
    .from("users")
    .select(колонки), б))
    .eq("verified", false)
    .order("hearts", { ascending: false })
    .order("created_at", { ascending: true })
    .limit(остаток);
  if (остальные.error) throw остальные.error;
  return [...есть, ...(остальные.data ?? [])] as СтрокаЛидерборда[];
}

/** Место игрока: 1 + количество игроков, у которых хэпэшек строго больше. */
export async function getPlaceByHearts(hearts: number, verified?: boolean): Promise<number> {
  const б = await ботыЕсть();
  const посчитать = async (фильтр: "verified" | "not_verified" | "any") => {
    let q = безБотов(supabase.from("users").select("telegram_id", { count: "exact", head: true }), б);
    if (фильтр === "verified") q = q.eq("verified", true);
    if (фильтр === "not_verified") q = q.eq("verified", false);
    const { count, error } = await q.gt("hearts", hearts);
    if (error) throw error;
    return count ?? 0;
  };

  // Участник со значком: место среди участников
  if (verified === true) return (await посчитать("verified")) + 1;

  // Без значка: выше 4-го места не поднимается — перед ним все участники
  if (verified === false) {
    const { count, error } = await (безБотов(supabase
      .from("users").select("telegram_id", { count: "exact", head: true }), б)).eq("verified", true);
    if (error) throw error;
    const старт = Math.max(4, (count ?? 0) + 1);
    return старт + (await посчитать("not_verified"));
  }

  // Значок неизвестен — старый расчёт
  return (await посчитать("any")) + 1;
}

// ---------- Пятнашки ----------
export interface ЛидерПазлов { telegram_id: number; nickname: string; count: number }

/** Игрок, собравший больше всех пазлов за всё время. */
export async function getPuzzleLeader(): Promise<ЛидерПазлов | null> {
  const { data, error } = await (безБотов(supabase
    .from("users")
    .select("telegram_id, nickname, puzzles_solved"), await ботыЕсть()))
    .order("puzzles_solved", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { telegram_id: data.telegram_id, nickname: data.nickname, count: data.puzzles_solved ?? 0 };
}

export interface Победитель { telegram_id: number | null; nickname: string; emoji: string; hearts: number }

/** Замороженный победитель лидерборда (migrations/010). До дедлайна или без записи — null. */
export async function getFinalWinner(финалМс: number): Promise<Победитель | null> {
  const { data, error } = await supabase.rpc("leaderboard_final", { p_final: new Date(финалМс).toISOString() });
  if (error) throw error;
  return data && (data as Победитель).nickname ? (data as Победитель) : null;
}
