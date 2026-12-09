import { useEffect, useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useUser } from "./store/UserContext";
import Onboarding, { забытьКодДоступа } from "./screens/Onboarding";
import Прелоадер from "./screens/Preloader";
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
import AdminPage from "./admin/AdminPage";
import { ПРЕЛОАДЕР } from "./config";
import { Т } from "./texts";
import { загрузитьСписокФайлов, useПредзагрузкаUI } from "./lib/assets";
import { звук } from "./lib/sound";
import { запуститьУчётВремени } from "./lib/stats";
import { обработатьПросроченные } from "./api/duels";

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

  const игрокЕсть = !!user;
  useEffect(() => {
    if (!игрокЕсть) return;
    забытьКодДоступа();
    запуститьУчётВремени();
    обработатьПросроченные();
    // Без разрешения бот не может писать игроку в личку (уведомления о дуэлях)
    const w = (window as any).Telegram?.WebApp;
    if (w?.initDataUnsafe?.user?.allows_write_to_pm === false && typeof w.requestWriteAccess === "function") {
      try { w.requestWriteAccess(); } catch {}
    }
  }, [игрокЕсть]);

  if (loading || !заставкаПоказана || !uiГотов) return <Прелоадер доля={доля} />;
  if (error) return <Центр>{Т.общее.ошибка(error)}</Центр>;
  if (!telegramId) return <Центр>{Т.приложение.откройтеЧерезТелеграм}</Центр>;
  if (!user) return <Onboarding />; // новый игрок → онбординг

  return (
    <Routes>
      {/* Игры на весь экран, без нижнего меню */}
      <Route path="/games/ksuha-run" element={<KsuhaRun />} />
      <Route path="/games/puzzle" element={<Puzzle />} />
      <Route path="/games/match3" element={<Match3 />} />
      <Route path="/games/jira" element={<JiraFight />} />
      <Route path="/games/babka" element={<Babka />} />
      <Route path="/games/drift-boss" element={<DriftBoss />} />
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
  );
}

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
      <Route path="*" element={<Game />} />
    </Routes>
  );
}
