// Админка, вкладка «События»: престиж мастерства (открывается после «Мести торговца») — тест для себя, внутри карточки «Мести».
import { useState } from "react";
import { РАСПИСАНИЕ, задатьТестПрестижа, тестПрестижа } from "../lib/events";
import { ПРЕСТИЖ } from "../config";
import { Т } from "../texts";

const ТП = Т.престиж.админ;

export default function ПрестижАдмина({ onИзменение }: { onИзменение?: () => void } = {}) {
  const [тест, setТест] = useState(тестПрестижа());
  const и = РАСПИСАНИЕ.find((x) => x.id === ПРЕСТИЖ.открытиеПосле);
  const когда = и ? new Date(и.конец).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
  const переключить = () => { задатьТестПрестижа(!тест); setТест(!тест); onИзменение?.(); };
  return (
    <div className="rounded-lg bg-black/20 p-2">
      <div className="text-[11px] font-bold text-white/80">✦ {ТП.заголовок}</div>
      <p className="mt-0.5 text-[11px] text-white/45">{ТП.подсказка(когда)}</p>
      <button onClick={переключить} className={`mt-1.5 w-full rounded-lg py-1.5 text-[11px] font-bold ${тест ? "bg-red-500/80" : "bg-fuchsia-600/80 text-white"}`}>
        {тест ? ТП.выкл : ТП.вкл}
      </button>
    </div>
  );
}
