import { useEffect, useState } from "react";
import { getSafeTop } from "../lib/telegram";
import { ОБНОВЛЕНИЕ } from "../config";
import { Т } from "../texts";

declare const __BUILD_ID__: string; // номер сборки, зашивает vite.config.ts

/**
 * Плашка «Вышло обновление» — как уведомление о дуэли, только внутри игры (в чат ничего не уходит).
 * Открытая игра раз в минуту и при возврате в приложение читает /version.json: номер не совпал со своим —
 * значит, на сервер выложили новую версию. Кто зайдёт позже, сразу получит новую версию и плашку не увидит.
 */
export default function ПлашкаОбновления() {
  const [видна, setВидна] = useState(false);

  useEffect(() => {
    if (__BUILD_ID__ === "dev") return; // локальный npm run dev — не проверяем
    let показана = false;
    const проверить = async () => {
      if (показана || document.hidden) return;
      try {
        const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
        if (!r.ok) return;
        const { v } = await r.json();
        if (v && v !== __BUILD_ID__) { показана = true; setВидна(true); }
      } catch { /* нет сети — проверим в следующий раз */ }
    };
    const таймер = setInterval(проверить, ОБНОВЛЕНИЕ.проверятьСекунд * 1000);
    document.addEventListener("visibilitychange", проверить);
    return () => { clearInterval(таймер); document.removeEventListener("visibilitychange", проверить); };
  }, []);

  useEffect(() => {
    if (!видна) return;
    const t = setTimeout(() => setВидна(false), ОБНОВЛЕНИЕ.показМс);
    return () => clearTimeout(t);
  }, [видна]);

  if (!видна) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[91] flex justify-center px-3" style={{ top: getSafeTop() + 8 }}>
      <button
        onClick={() => setВидна(false)}
        aria-label={Т.обновление.скрыть}
        className="duel-toast pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-2xl px-4 py-3 text-left text-white"
        style={{ background: "linear-gradient(135deg,#123a63,#081a30)", border: "1px solid rgba(110,190,255,.8)", boxShadow: "0 8px 28px rgba(0,0,0,.55), 0 0 22px rgba(80,170,255,.4)" }}
      >
        <span className="text-3xl leading-none">🔄</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-extrabold leading-tight">{Т.обновление.заголовок}</span>
          <span className="mt-0.5 block text-xs leading-snug text-white/80">{Т.обновление.текст}</span>
        </span>
      </button>
    </div>
  );
}
