# Карта проекта xmass-game

Стек: React + TypeScript + Vite + Tailwind + react-router. Telegram Mini App. Деплой: Vercel (vercel.json). Данные: Supabase (supabase.sql, migrations/, src/lib/supabase.ts).

## Где что лежит

### Точка входа
- `src/main.tsx`, `src/App.tsx` — запуск и маршрутизация экранов.
- `src/index.css`, `src/theme.ts`, `tailwind.config.js` — стили и тема.

### Экраны (`src/screens/`)
- `Preloader.tsx`, `Onboarding.tsx`, `Home.tsx` — старт и главный экран. Онбординг начинается с ввода кода доступа (`ОНБОРДИНГ.кодДоступа` в `src/config.ts`, без учёта регистра; после верного кода флаг в localStorage). На главном — слот: ставки x1–x250 (большие открываются от баланса, `СЛОТ.открытиеСтавок`), подсказка ставки, кольцо бустов и выбор карт.
- `MiniGames.tsx` — список мини-игр.
- `Match3.tsx` — три в ряд. Правила и числа берутся из `src/config.ts` (`ТРИ_В_РЯД`), прогресс этапов — `MatchProgress.tsx`. `src/game/match3.ts` в экран не импортируется, проверять перед правкой.
- `KsuhaRun.tsx` — бег Ksuha Run (логика в `src/game/ksuhaRun.ts`). Кадры героев — `public/assets/ksuha/`: бег `ksuha-run-1…6`, `man-run-1…6`; позы `*-jump-1/2/3` (взлёт, верх, снижение), `*-dash`, `ksuha-hit`/`ksuha-fall` (удар, лежит), `man-grab`/`man-stop` (хватает, отдышка). Наборы и поправки масштаба поз — `КАДРЫ_КСЮХИ`/`КАДРЫ_МЭНА`, выбор позы — `позаГероини`/`позаПреследователя`; кадры выравниваются по корпусу (`центрКорпуса` в `src/lib/spriteBox.ts`). Исходники поз и промпты — `design/ksuha-run-poses/` (не деплоится).
- `Babka.tsx` — игра Бабка (логика в `src/game/babka.ts`). Анимации бабки — кадры `public/assets/babka/babka-*.png` (шаг 1–4, удар, лежит, подъём, Берсерк 1–2; холст 112×112 в пикселях `Babka.png`), выбор позы — `позаБабки` в `babka.ts`; `Babka.png` остаётся для хитбокса. Исходники, промпты и скрипт сведения к пикселям `pixelize.py` — `design/babka-poses/` (не деплоится).
- `DriftBoss.tsx` — Drift Boss (логика в `src/game/driftBoss.ts`).
- `Puzzle.tsx` — пазл (логика в `src/game/puzzle.ts`, картинки в `puzzleImages.ts`).
- `JiraFight.tsx` — мини-игра Jira Fight (логика в `src/game/jira.ts`).
- `Blackjack.tsx` — блэкджек (логика в `src/game/blackjack.ts`).
- `Exchange.tsx` — обмен (логика в `src/game/exchange.ts`). Обратный обмен билеты → фишки выключен: `ОБМЕН.билетыВФишки` в `src/config.ts`.
- `Upgrades.tsx` — улучшения.
- `Leaderboard.tsx` — таблица лидеров.

### Игровая логика (`src/game/`)
- `slot.ts` — спин слота: выпадение (с модами бустов), комбинации, Wild (с Wild — доля билетов), огоньки 🔥 (заряжают кольцо), средний спин и «сколько спинов хватит» для подсказки ставки.
- `boosts.ts` — кольцо бустов и карты-усилители: состояние, моды для слота, трата длительности, раздача, взять/заменить/пропустить; карты чёрного рынка (`рынок: true` в `БУСТЫ`, покупка — `users.artifacts` как `card:<id>`, цены — `ЧЁРНЫЙ_РЫНОК.карты`), Ctrl+C (`действующие`), копилка, «Утешительный приз» (копит доли ❤️ на карте), `сработавшие` (какие карты вспыхивают после спина), взрыв Берсерка. Числа — `КОЛЬЦО_БУСТОВ`, `БУСТЫ` в `src/config.ts`, тексты — `Т.бусты`.
- `skills.ts` — список навыков и их привязка к играм.
- `mastery.ts` — мастерство по играм.
- `artifacts.ts`, `slotXp.ts`, `wheel.ts`, `records.ts`, `emoji.ts`, `effects.ts` — артефакты, слоты, опыт слотов, колесо, рекорды, эмодзи, эффекты.

### Компоненты (`src/components/`)
- Общие: `Layout.tsx`, `TopBar.tsx`, `BottomNav.tsx`, `Modal.tsx`, `GameMenu.tsx`, `GameResult.tsx`, `ExitButton.tsx` (кнопка «Выйти» во время забега в Бабке, Ksuha Run, Drift Boss), `Icon.tsx`, `Emoji.tsx`, `BalancePills.tsx`, `NumberInput.tsx` (поле для чисел: выделяет при тапе, границы применяет после ввода — использовать для всех ставок и сумм).
- Слоты: `SlotReels.tsx`, `SlotEffects.tsx`, `SlotXpBar.tsx`, `SpinButton.tsx`, `AutoSpinButton.tsx`, `AvatarSpinModal.tsx`.
- Бусты слота: `BoostRing.tsx` (кольцо вокруг экрана), `BoostDraft.tsx` (выбор карт: раздача, выбор, замена, полёт на полку), `BoostCard.tsx` (карта: арт из PNG или кодом, текст, эффекты редкостей), `BoostShelf.tsx` (активные карты боком за левым краем у кнопки Spin; тап — разворот с подробностями; `рассыпать` — карта рассыпается при бомбе или замене; `сработали` — карта вспыхивает, её хэпэшки вылетают к балансу `data-balance`), `CardDust.tsx` (эффект рассыпания карты в пыль, canvas). Стили — раздел «КАРТЫ-УСИЛИТЕЛИ» в `src/index.css`.
- Дуэли: `DuelModal.tsx`, `DuelToast.tsx`.
- Прочее: `MasteryPopup.tsx`, `MatchProgress.tsx`, `BlackMarket.tsx`, `FortuneWheel.tsx`, `MerchantStage.tsx`, `LevelBanner.tsx`, `Fireworks.tsx`, `Sparks.tsx`, `FlashesCanvas.tsx`, `PlayingCard.tsx`, `RecordsBlock.tsx`, `SpeechBubble.tsx`, `TotalRow.tsx`, `WheelParts.tsx`, `LockIcon.tsx`.

### Настройки и тексты
- `src/config.ts` — все числа баланса (очки, этапы, награды, навыки, порог уровней). Числа менять только здесь.
- `src/texts.ts` — тексты интерфейса и подписи.
- `src/types.ts` — общие типы.

### Данные и сервер
- `src/lib/supabase.ts` — клиент Supabase.
- `src/api/duels.ts`, `src/api/users.ts` — запросы дуэлей и пользователей.
- `src/store/UserContext.tsx` — состояние пользователя и синхронизация между устройствами: на экране «версия из базы + ещё не подтверждённые изменения»; `change(прибавить, записать, мастерство)` уходит в базу через RPC `user_apply` (база прибавляет к своему значению). Без миграции 020 — старый способ записи.
- `src/lib/` — хуки и утилиты: `useMastery.ts`, `useGlobalRecord.ts`, `useDuelNotices.ts`, `useIncomingDuels.ts`, `useNoSwipes.ts`, `useFinalFreeze.ts`, `sound.ts`, `haptic.ts`, `telegram.ts`, `format.ts`, `stats.ts`, `activity.ts`, `slotStorage.ts` (запасные копии фриспинов, блокировки, опыта слота и бустов в памяти телефона — только если в базе нет колонок; сброс при регистрации), `assets.ts`, `spriteBox.ts`, `spiralTransition.ts`, `final.ts`, `juice.ts` (тряска `трясти`, набегающее число `useСчётчик`, серия вибраций — для эффектов дуэли и колеса), `keyboard.ts` (пока открыта клавиатура — класс `kb-open`, нижнее меню прячется, поле прокручивается в центр).
- `api/broadcast.js`, `api/notify.js` — серверные функции Vercel (уведомления в Telegram через бота).
- `migrations/` — миграции `002`–`025`, `supabase.sql` — базовая схема. `013` — таблица `record_notices` и триггеры смены глобального рекорда. `014` — `best_drift_boss`, `015` — `plays_drift`, `019` — таблица `activity_log` (живая лента админки), счётчики `chips_earned`/`chips_spent`/`tickets_earned`/`hearts_won`/`hearts_lost`/`max_chips_win` в `user_stats` и триггеры записи дуэлей и рекордов в ленту. `020` — колонки `free_spins`, `slot_lock_until`, `mastery` и функция `user_apply` (атомарные изменения игрока, рекорды только растут). `021` — колонка `slot_boosts` (кольцо и карты-усилители слота; пишется вместе со спином через `user_apply`). `023` — `duel_create` не даёт ставку больше хэпэшек соперника. `024` — `stat_inc` снова принимает `plays_drift`/`plays_blackjack` (011 их потеряла) и досчитывает их из ленты. `022` — лента хранит 3 дня / до 300 000 строк (было 5000) и индексы для выборки за период.
- `src/api/records.ts`, `src/components/RecordToast.tsx` — уведомления о смене глобального рекорда (Telegram + всплывашка при входе в игру).

### Админка
- `src/admin/` — `AdminPage.tsx`, `AdminPlayerCard.tsx` (карточка игрока: разделы-спойлеры баланс / прокачка / рекорды / мастерство в играх / управление), `AdminStats.tsx`, `AdminBroadcast.tsx`, `AdminFeed.tsx` (вкладка «Лента»: живая лента событий и выборка за 1 час / 6 часов / сутки / конкретный день — `загрузитьПериод` в `src/lib/activity.ts`; ник и эмодзи — текущие по telegram_id, `сТекущимиИменами`; локальный `npm run dev` в ленту и статистику не пишет, пока нет `VITE_DEV_WRITE_LOG=1`), `EventLine.tsx` (одна строка ленты, названия и цвета видов событий).

### Ресурсы
- `public/` — картинки и статика (в т.ч. `public/match3/`).
- `assets/`, `sounds/`, `puzzles/`, `match3/` — медиафайлы.
- Ивенты: расписание и набеги — `src/events.json` (время МСК, его же читает бот), числа — `ИВЕНТЫ` в `src/config.ts`, тексты — `Т.ивенты`. Логика — `src/lib/events.ts` (серверное время, состояние, тестовый режим админа, личная выгода, «будильник» бота), плашка-таймер — `src/components/EventBar.tsx`, окно старта/итогов и атмосфера — `src/components/EventModal.tsx` (подключены в `Layout.tsx`), эффекты Золотого слота — `src/components/GoldenSlot.tsx` (×1.5 — в `крутить()` на `Home.tsx`), тест ивентов в админке (вкладка «Рассылка») — `src/admin/AdminEventTest.tsx`. Арт ивентов — `public/assets/events/` (нет файла — рисуется кодом); золотые корпус и кнопки — `АССЕТЫ.золотойСлот` в config, выбор файла — `картинкаUI` в `src/lib/assets.ts`. Исходники от художника — `design/events/`, подгонка под контуры обычных картинок — `design/events/fit_to_original.py` (результат сразу в `public/assets/events/`). Сообщения бота о старте/конце ивентов и набегов — `api/events-tick.js` + миграция `025_event_notices.sql`. «Месть торговца» (id `angry-merchant`, в интерфейсе ивенты называются «событиями», набеги — «выходками торговца»): логика — `src/lib/merchant.ts` (залог лучшей по мастерству игры; 4 задания: проиграть фишки на колесе, пропустить карты-усилители, вызвать 5 игроков на дуэль, докачать 3 игры до уровня игры в залоге; «Платить процент» — `послеДолга` на выигрышах до конца события; выходки идут всё событие, каждые 3 часа новая: обменник закрыт / комиссия 50% / больше черепов / рекорды не платят (`useMastery.ts`) / мастерство ÷3 (`useMastery.ts`) / наценка 15% на прокачку и чёрный рынок (`сНаценкой`, `ЦенаСНаценкой`); плашка-«проклятая карта» и бегущая строка `Бегущая` — `EventBar.tsx`), печать, окно «Залог», замок маршрутов и всплывашка доли — `src/components/MerchantSeal.tsx`; состояние игрока в `users.artifacts`: `seal:angry-merchant:<игра>`, `seal-base:…` ({lvl} на момент залога), `seal-prog:…` ({wl, sk} — проиграно на колесе, пропущено карт; пишут `FortuneWheel.tsx` и `Home.tsx` через `добавитьПрогресс`), `seal-free:…:tasks|debt`; числа — `ИВЕНТЫ.торговец`, тексты — `Т.ивенты.торговец`. Тест выходок — в админке (кнопки ⚔️ у события). Стили — раздел «ИВЕНТЫ» в `src/index.css`.
- `design/events/README.md` — план ивентов до финала (Золотой слот, «Вы рассердили торговца», Ярмарка, Охота за головами): даты, механики, оформление, порядок работы (не деплоится).
- `public/assets/boosts/card-<id>.jpg` (или `.png`, он важнее) — арт карт-усилителей (600×840, без текста; текст игра пишет в нижней трети, бейдж спинов — в правом верхнем углу; нет файла — карта рисуется кодом). Разметка, стиль и список карт — `design/boost-cards/` (не деплоится), исходники — Figma JAM, секция «Карты-усилители — все 14».

## Правила работы

0. В начале любой правки открывать этот файл и не искать код заново по всему проекту.
1. Числа баланса правим только в `src/config.ts`, не в экранах.
2. Тексты интерфейса — в `src/texts.ts`.
3. После изменений проверять `npx tsc --noEmit` и `npx vite build`.
4. Результат отдавать архивом zip в `/home/user/deliver/` с номером версии. 
5. Если меняется структура файлов, обновить эту карту.
