// Антифрод: сколько раз игрок выходил из игры посреди партии (свернул Telegram, переключился на другое
// приложение). Частые уходы в пошаговых играх — признак «кормит скрины нейронке или решателю».
// Ничего не запрещает: при пороге из АНТИФРОД пишет флажок, его видит админ во вкладке «Защита».
import { useEffect, useRef } from "react";
import { supabase } from "./supabase";
import { tg } from "./telegram";
import { АНТИФРОД } from "../config";

interface Счёт { активна: boolean; раз: number; мс: number; ушёл: number }

export function useУходы(игра: string) {
  const с = useRef<Счёт>({ активна: false, раз: 0, мс: 0, ушёл: 0 });

  useEffect(() => {
    const ушёл = () => {
      const x = с.current;
      if (!x.активна || x.ушёл) return;
      x.раз += 1;
      x.ушёл = Date.now();
    };
    const вернулся = () => {
      const x = с.current;
      if (!x.ушёл) return;
      x.мс += Date.now() - x.ушёл;
      x.ушёл = 0;
    };
    const видимость = () => (document.visibilityState === "hidden" ? ушёл() : вернулся());
    document.addEventListener("visibilitychange", видимость);
    tg?.onEvent?.("deactivated", ушёл);
    tg?.onEvent?.("activated", вернулся);
    return () => {
      document.removeEventListener("visibilitychange", видимость);
      tg?.offEvent?.("deactivated", ушёл);
      tg?.offEvent?.("activated", вернулся);
    };
  }, []);

  /** Партия началась. */
  const начать = () => { с.current = { активна: true, раз: 0, мс: 0, ушёл: 0 }; };

  /** Партия закончилась: при частых уходах — флажок админу. */
  const закончить = (подробно: Record<string, unknown> = {}) => {
    const x = с.current;
    if (!x.активна) return;
    if (x.ушёл) { x.мс += Date.now() - x.ушёл; x.ушёл = 0; }
    x.активна = false;
    if (x.раз < АНТИФРОД.уходовДоФлажка) return;
    supabase
      .rpc("fraud_report", { p_kind: "leaves", p_detail: { game: игра, times: x.раз, seconds: Math.round(x.мс / 1000), ...подробно } })
      .then(() => {}, () => {});
  };

  return { начать, закончить };
}
