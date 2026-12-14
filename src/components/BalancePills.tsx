import { useLocation } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { Т } from "../texts";
import { useПроклятыйРежим, проклятыеОткрыты, очкиПроклятий, КАТЕГОРИИ } from "../lib/curses";
import { Иконка } from "./Icon";
import { коротко } from "../lib/format";

// Три «таблетки» с балансами (фишки, билеты, хэпэшки). Обновляются в реальном времени.
export default function БалансыПилюли() {
  const { user } = useUser();
  const { pathname } = useLocation();
  const [проклято] = useПроклятыйРежим();
  if (!user) return null;
  // список мини-игр в проклятом режиме: те же три плашки, но очки проклятий
  if (pathname === "/games" && проклято && проклятыеОткрыты()) {
    const очки = очкиПроклятий(user);
    return (
      <div className="relative z-[2] mx-4 mb-3 flex gap-2">
        {КАТЕГОРИИ.map((к) => (
          <div key={к} className={`pill pill-curse pill-curse-${к} flex flex-1 items-center justify-center gap-1.5 py-2 text-sm font-bold`} title={Т.проклятые.категории[к].название}>
            <span className="text-base leading-none">{Т.проклятые.категории[к].значок}</span>
            {коротко(очки[к])}
          </div>
        ))}
      </div>
    );
  }
  const пилюли = [
    { имя: "фишки" as const, значение: user.chips },
    { имя: "билеты" as const, значение: user.tickets },
    { имя: "хэпэшки" as const, значение: user.hearts },
  ];
  return (
    <div className="relative z-[2] mx-4 mb-3 flex gap-2">
      {пилюли.map((п) => (
        <div key={п.имя} className="pill flex flex-1 items-center justify-center gap-2 py-2 text-sm font-bold">
          <Иконка имя={п.имя} размер={20} />
          {коротко(п.значение)}
        </div>
      ))}
    </div>
  );
}
