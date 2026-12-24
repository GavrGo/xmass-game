import { useEffect, useRef, useState } from "react";
import { трясти, хаптикСерия } from "../lib/juice";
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
  const { текущий, прошедший, набег } = useИвенты();
  // Начало набега торговца при открытой игре: красная вспышка, тряска, тяжёлая вибрация
  const [вспышкаНабега, setВспышкаНабега] = useState(0);
  const прошлыйНабег = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const id = набег?.id ?? null;
    if (прошлыйНабег.current !== undefined && id && id !== прошлыйНабег.current) {
      setВспышкаНабега(Date.now());
      трясти(document.getElementById("root"), 10, 500);
      хаптикСерия(["heavy", "heavy", "medium"], 110);
    }
    прошлыйНабег.current = id;
  }, [набег?.id]);
  const [окно, setОкно] = useState<{ ивент: Ивент; итог: boolean } | null>(null);
  useEffect(() => {
    синхронизироватьВремя().then(разбудитьБота);
    const т = setInterval(() => { if (document.visibilityState === "visible") разбудитьБота(); }, 120_000);
    return () => clearInterval(т);
  }, []);
  useEffect(() => {
    if (окно) return;
    // Сначала итоги закончившегося события, потом — старт нового (налог начинается сразу после Золотого слота:
    // игрок видит итоги золота, закрывает — и тут же «налоговая»). Окна появляются налету, без перезахода.
    if (прошедший && видел("seen", прошедший.id) && !видел("summary", прошедший.id)) setОкно({ ивент: прошедший, итог: true });
    else if (текущий && !видел("seen", текущий.id)) setОкно({ ивент: текущий, итог: false });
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
      {текущий && <АтмосфераИвента key={текущий.id} id={текущий.id} безЧастиц={текущий.id === "fair" && pathname === "/"} />}
      {вспышкаНабега > 0 && <div key={вспышкаНабега} className="raid-flash pointer-events-none fixed inset-0 z-[94]" />}
      {окно && <ОкноИвента key={окно.ивент.id + String(окно.итог)} ивент={окно.ивент} итог={окно.итог} onЗакрыть={закрытьОкно} />}
    </div>
  );
}
