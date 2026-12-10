import { supabase } from "../lib/supabase";
import { Т } from "../texts";
import { РЕКОРДЫ_ДОСЫЛАТЬ_ДНЕЙ } from "../config";

export interface ЗаписьРекорда {
  id: number;
  column_key: string;
  old_holder: number;
  old_nick: string;
  new_nick: string;
}

export const НАЗВАНИЕ_ИГРЫ: Record<string, string> = {
  best_ksuha_run: Т.игры.ksuha.название,
  best_match3: Т.игры.три_в_ряд.название,
  best_jira_level: Т.игры.jira.название,
  best_babka_crash: Т.игры.бабка.название,
  best_drift_boss: Т.игры.дрифтБосс.название,
};

export async function получитьНепрочитанныеРекорды(telegramId: number): Promise<ЗаписьРекорда[]> {
  const { data, error } = await supabase
    .from("record_notices")
    .select("id, column_key, old_holder, old_nick, new_nick")
    .eq("old_holder", telegramId)
    .eq("seen", false)
    .order("id");
  if (error) throw error;
  return data ?? [];
}

export async function отметитьРекордыПросмотренными(ids: number[]) {
  if (!ids.length) return;
  const { error } = await supabase.from("record_notices").update({ seen: true }).in("id", ids);
  if (error) throw error;
}

/** Разослать в Telegram все неотправленные «твой рекорд побит» за последние дни.
 *  Вызывается после нового рекорда и при каждом заходе в игру — с любого телефона: если отправка
 *  не удалась (бот не настроен на этом адресе, сеть), её дошлёт следующий заход любого игрока.
 *  Запись сначала «занимаем» (tg_sent = true), чтобы два телефона не отправили её дважды;
 *  не получилось отправить — возвращаем tg_sent = false. */
export async function отправитьУведомленияОРекордах() {
  const с = new Date(Date.now() - РЕКОРДЫ_ДОСЫЛАТЬ_ДНЕЙ * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("record_notices")
    .select("id, column_key, old_holder, old_nick, new_nick")
    .eq("tg_sent", false)
    .gte("created_at", с)
    .order("id")
    .limit(20);
  if (error) throw error;
  for (const запись of data ?? []) {
    const занято = await supabase
      .from("record_notices").update({ tg_sent: true })
      .eq("id", запись.id).eq("tg_sent", false).select("id");
    if (занято.error || !занято.data?.length) continue; // уже отправляет другой телефон
    let ок = false;
    try {
      const r = await fetch("/api/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "record",
          to: запись.old_holder,
          name: запись.old_nick,
          game: НАЗВАНИЕ_ИГРЫ[запись.column_key] ?? "",
          by: запись.new_nick,
        }),
      });
      const j = await r.json().catch(() => ({ ok: false }));
      ок = !!j.ok;
      // Telegram отказал навсегда (игрок не запускал бота или заблокировал его) — не повторяем
      if (!ок && /bot was blocked|chat not found|can't initiate|user is deactivated/i.test(String(j.error ?? ""))) ок = true;
    } catch {}
    if (!ок) await supabase.from("record_notices").update({ tg_sent: false }).eq("id", запись.id);
  }
}
