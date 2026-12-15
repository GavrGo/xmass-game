import { lazy, Suspense, useEffect, useState } from "react";
import { запомнитьТестера } from "./lib/curses";
import { Routes, Route, Navigate } from "react-router-dom";
import { useUser } from "./store/UserContext";
import Onboarding, { забытьКодДоступа } from "./screens/Onboarding";
import Прелоадер from "./screens/Preloader";
import ПлашкаОбновления from "./components/UpdateToast";
import Layout from "./components/Layout";
import Home from "./screens/Home";
import Upgrades from "./screens/Upgrades";
import MiniGames from "./screens/MiniGames";
import Exchange from "./screens/Exchange";
import Leaderboard from "./screens/Leaderboard";
import KsuhaRun from "./screens/KsuhaRun";
import Puzzle from "./screens/Puzzle";
import Match3 from "./screens/Match3";
import JiraFight from "./screens/JiraFight";
import Babka from "./screens/Babka";
import Blackjack from "./screens/Blackjack";
import DriftBoss from "./screens/DriftBoss";
import Starfall from "./screens/Starfall";
import Dice from "./screens/Dice";
import MerchantFight from "./screens/MerchantFight";
import AdminPage from "./admin/AdminPage";
import { ПРЕЛОАДЕР, РАЗРЕШЕНИЕ_ПИСАТЬ_ПОВТОР_ЧАСОВ } from "./config";
import { дослатьМоиРекорды } from "./api/records";
import { запуститьСилу } from "./lib/economy";
import { дослатьНалог } from "./lib/treasury";
import { Т } from "./texts";
import { загрузитьСписокФайлов, useПредзагрузкаUI } from "./lib/assets";
import { звук } from "./lib/sound";
import { запуститьУчётВремени } from "./lib/stats";
import { обработатьПросроченные } from "./api/duels";
import { ЗапертаяИгра, ДоляТорговца } from "./components/MerchantSeal";
import { запомнитьИгрокаДляДоли } from "./lib/merchant";

const Центр = ({ children }: { children: React.ReactNode }) => (
  <div className="flex h-screen items-center justify-center p-6 text-center">{children}</div>
);

// Основная игра: заставка → онбординг для новых → вкладки для остальных
function Game() {
  const { user, loading, error, telegramId } = useUser();
  const { готово: uiГотов, доля } = useПредзагрузкаUI();
  const [заставкаПоказана, setЗаставкаПоказана] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setЗаставкаПоказана(true), ПРЕЛОАДЕР.минМс);
    return () => clearTimeout(t);
  }, []);

  запомнитьТестера(user); // тестер проклятых игр (галочка в админке) — открыть их до релиза
  const игрокЕсть = !!user;
  useEffect(() => { запомнитьИгрокаДляДоли(user); }, [user]); // «Месть торговца»: доля с выигрышей
  useEffect(() => {
    if (!игрокЕсть) return;
    забытьКодДоступа();
    запуститьУчётВремени();
    обработатьПросроченные();
    if (user) запуститьСилу(user.telegram_id); // сила в экономике — для личных чисел событий
    дослатьНалог(); // налог в казну, не ушедший с прошлого раза
    // Без разрешения бот не может писать игроку в личку (дуэли, побитые рекорды).
    // Telegram присылает allows_write_to_pm только когда разрешение есть, поэтому
    // проверяем «не true», а не «=== false». Отказался — спросим снова не раньше чем через сутки.
    const w = (window as any).Telegram?.WebApp;
    const id = w?.initDataUnsafe?.user?.id;
    const ключ = "write-access-asked";
    const спрашивали = Number(localStorage.getItem(ключ) || 0);
    if (
      w?.initDataUnsafe?.user?.allows_write_to_pm !== true &&
      typeof w?.requestWriteAccess === "function" &&
      Date.now() - спрашивали > РАЗРЕШЕНИЕ_ПИСАТЬ_ПОВТОР_ЧАСОВ * 3_600_000
    ) {
      try {
        localStorage.setItem(ключ, String(Date.now()));
        w.requestWriteAccess((разрешил: boolean) => {
          if (разрешил && id) дослатьМоиРекорды(Number(id)).catch(() => {});
        });
      } catch {}
    }
  }, [игрокЕсть]);

  if (loading || !заставкаПоказана || !uiГотов) return <Прелоадер доля={доля} />;
  if (error) return <Центр>{Т.общее.ошибка(error)}</Центр>;
  if (!telegramId) return <Центр>{Т.приложение.откройтеЧерезТелеграм}</Центр>;
  if (!user) return <Onboarding />; // новый игрок → онбординг

  return (
    <>
    <ДоляТорговца />
    <ПлашкаОбновления />
    <Routes>
      {/* Игры на весь экран, без нижнего меню. ЗапертаяИгра — игра в залоге у торговца (ивент «Месть торговца») */}
      <Route path="/games/ksuha-run" element={<ЗапертаяИгра игра="ksuha"><KsuhaRun /></ЗапертаяИгра>} />
      <Route path="/games/puzzle" element={<ЗапертаяИгра игра="puzzle"><Puzzle /></ЗапертаяИгра>} />
      <Route path="/games/match3" element={<ЗапертаяИгра игра="match3"><Match3 /></ЗапертаяИгра>} />
      <Route path="/games/jira" element={<ЗапертаяИгра игра="jira"><JiraFight /></ЗапертаяИгра>} />
      <Route path="/games/babka" element={<ЗапертаяИгра игра="babka"><Babka /></ЗапертаяИгра>} />
      <Route path="/games/drift-boss" element={<ЗапертаяИгра игра="drift"><DriftBoss /></ЗапертаяИгра>} />
      <Route path="/games/starfall" element={<Starfall />} />
      <Route path="/games/dice" element={<Dice />} />
      <Route path="/games/merchant" element={<MerchantFight />} />
      <Route path="/blackjack" element={<Blackjack />} />
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/upgrades" element={<Upgrades />} />
        <Route path="/games" element={<MiniGames />} />
        <Route path="/exchange" element={<Exchange />} />
        <Route path="/leaderboard" element={<Leaderboard />} />
      </Route>
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
    </>
  );
}

const СтендКубика = lazy(() => import("./screens/DiceLab"));

export default function App() {
  // Один раз при старте: список картинок/звуков, звуковой менеджер и «клик» на любую кнопку
  useEffect(() => {
    загрузитьСписокФайлов();
    звук.инициализировать();
    const клик = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("button, a") && !el.closest("[data-bez-klika]")) звук.sfx("клик");
    };
    document.addEventListener("click", клик);
    return () => document.removeEventListener("click", клик);
  }, []);

  // Админка работает независимо от онбординга
  return (
    <Routes>
      <Route path="/admin" element={<AdminPage />} />
      {/* стенд 3D-кубика (не для игроков) — отдельный кусок, three.js в игру не попадает */}
      <Route path="/lab/dice3d" element={<Suspense fallback={null}><СтендКубика /></Suspense>} />
      <Route path="*" element={<Game />} />
    </Routes>
  );
}
