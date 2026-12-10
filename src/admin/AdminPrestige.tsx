// Админка, вкладка «События»: престиж мастерства — когда откроется и тест для себя (только это устройство).
import { useState } from "react";
import { РАСПИСАНИЕ, задатьТестПрестижа, тестПрестижа } from "../lib/events";
import { ПРЕСТИЖ } from "../config";
import { Т } from "../texts";

const ТП = Т.престиж.админ;

export default function ПрестижАдмина() {
  const [тест, setТест] = useState(тестПрестижа());
  const и = РАСПИСАНИЕ.find((x) => x.id === ПРЕСТИЖ.открытиеПосле);
  const когда = и ? new Date(и.конец).toLocaleString("ru-RU", { timeZone: "Europe/Moscow", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
  const переключить = () => { задатьТестПрестижа(!тест); setТест(!тест); };
  return (
    <div className="card mt-4 p-3">
      <div className="mb-1 text-sm font-bold">✦ {ТП.заголовок}</div>
      <p className="mb-3 text-xs text-white/50">{ТП.подсказка(когда)}</p>
      <button onClick={переключить} className={`w-full rounded-lg py-2 text-xs font-bold ${тест ? "bg-red-500/80" : "bg-fuchsia-600 text-white"}`}>
        {тест ? ТП.выкл : ТП.вкл}
      </button>
    </div>
  );
}
