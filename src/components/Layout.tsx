import { useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import BottomNav from "./BottomNav";
import ДуэльнаяПлашка from "./DuelToast";
import RecordToast from "./RecordToast";
import { useFinalFreeze } from "../lib/useFinalFreeze";
import ВерхняяПанель from "./TopBar";
import БалансыПилюли from "./BalancePills";
import ПлашкаИвента from "./EventBar";
import ОкноИвента, { АтмосфераИвента } from "./EventModal";
import { стильФона, useАссеты } from "../lib/assets";
import { useИвенты, видел, отметить, синхронизироватьВремя, разбудитьБота, type Ивент } from "../lib/events";
import { АССЕТЫ } from "../config";

const ФОНЫ: Record<string, keyof typeof АССЕТЫ.фоны> = {
  "/": "главная", "/games": "игры", "/upgrades": "прокачка", "/exchange": "обмен", "/leaderboard": "лидерборд",
};

// Общая рамка основных экранов: верхняя панель, плашка ивента, (балансы), контент, нижнее меню, фон-картинка (если есть).
export default function Layout() {
  const { pathname } = useLocation();
  useАссеты();
  useFinalFreeze();
  const ключФона = ФОНЫ[pathname];

  // Ивенты: серверное время, «будильник» бота, окно при старте и окно итогов
  const { текущий, прошедший } = useИвенты();
  const [окно, setОкно] = useState<{ ивент: Ивент; итог: boolean } | null>(null);
  useEffect(() => {
    синхронизироватьВремя().then(разбудитьБота);
    const т = setInterval(() => { if (document.visibilityState === "visible") разбудитьБота(); }, 120_000);
    return () => clearInterval(т);
  }, []);
  useEffect(() => {
    if (окно) return;
    if (текущий && !видел("seen", текущий.id)) setОкно({ ивент: текущий, итог: false });
    else if (!текущий && прошедший && видел("seen", прошедший.id) && !видел("summary", прошедший.id)) setОкно({ ивент: прошедший, итог: true });
  }, [текущий?.id, текущий?.начало, прошедший?.id, окно]);
  const закрытьОкно = () => {
    if (окно) отметить(окно.итог ? "summary" : "seen", окно.ивент.id);
    setОкно(null);
  };

  return (
    <div
      className={`min-h-screen ${pathname === "/" ? "pb-20" : "pb-28"} ${текущий ? `event-${текущий.id}` : ""}`}
      style={pathname === "/" ? { backgroundColor: "#1B1515" } : ключФона ? стильФона(ключФона) : undefined}
    >
      {/* Лидерборд в верхней панели скрыт везде — на главной он свой (внутри автомата), на остальных не нужен */}
      <ВерхняяПанель скрытьЛидерборд={true} />
      <ПлашкаИвента onОткрыть={(и) => setОкно({ ивент: и, итог: false })} />
      {/* На главном экране свои крупные балансы */}
      {pathname !== "/" && <БалансыПилюли />}
      <Outlet />
      <BottomNav />
      <ДуэльнаяПлашка />
      <RecordToast />
      {текущий && <АтмосфераИвента key={текущий.id} id={текущий.id} />}
      {окно && <ОкноИвента key={окно.ивент.id + String(окно.итог)} ивент={окно.ивент} итог={окно.итог} onЗакрыть={закрытьОкно} />}
    </div>
  );
}
