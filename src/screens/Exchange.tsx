import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUser } from "../store/UserContext";
import { ОБМЕН, МАГАЗИН_ОБМЕННИКА, ОНБОРДИНГ, АССЕТЫ } from "../config";
import { комиссияОбменаПроц, курсОбменаФишек } from "../game/effects";
import { useНабег, комиссияСНабегом, пощажён } from "../lib/merchant";
import { идутКостиТорговца } from "../lib/dice";
import { посчитатьОбмен, Направление } from "../game/exchange";
import { прочитатьКрутки, записатьКрутки } from "../game/emoji";
import AvatarSpinModal from "../components/AvatarSpinModal";
import { Иконка, Картинка } from "../components/Icon";
import { звук } from "../lib/sound";
import { Т } from "../texts";
import Эм from "../components/Emoji";
import MerchantStage from "../components/MerchantStage";
import ЧёрныйРынок from "../components/BlackMarket";
import { журнал } from "../lib/activity";
import { добавитьВыгоду, идётИвент, скидкаКомиссииЯрмарки } from "../lib/events";
import ПолеЧисла from "../components/NumberInput";

export default function Exchange() {
  const { user, change, telegramId } = useUser();
  const navigate = useNavigate();
  const [направление, setНаправление] = useState<Направление>("chipsToTickets");
  const [ввод, setВвод] = useState("");
  const [сообщение, setСообщение] = useState("");
  const [занят, setЗанят] = useState(false);

  // --- Магазин ---
  const [новыйНик, setНовыйНик] = useState("");
  const [сообщениеМагазина, setСообщениеМагазина] = useState("");
  const [крутки, setКрутки] = useState(() => прочитатьКрутки(telegramId));
  const [окноАватара, setОкноАватара] = useState(false);

  // Набеги торговца («Месть торговца»): обменник закрыт или грабительская комиссия
  const набег = useНабег();
  if (!user) return null;

  const базоваяКомиссия = комиссияОбменаПроц(user);
  const комиссия = комиссияСНабегом(базоваяКомиссия);
  const ярмарка = идётИвент("fair"); // своя комиссия меньше (отстающим — ноль) и почти не растёт
  const закрыто = набег === "exchange-closed" && !пощажён(); // отстающих торговец щадит
  const курс = курсОбменаФишек(user);
  const количество = Math.max(0, Math.floor(Number(ввод) || 0));
  const { получите, спишется } = посчитатьОбмен(ОБМЕН.билетыВФишки ? направление : "chipsToTickets", количество, комиссия, курс);

  // Обратный обмен (билеты → фишки) выключается в config.ts: ОБМЕН.билетыВФишки
  const фишкиВБилеты = направление === "chipsToTickets" || !ОБМЕН.билетыВФишки;
  const баланс = фишкиВБилеты ? user.chips : user.tickets;
  const хватает = количество <= баланс;
  const можно = !занят && получите >= 1 && хватает && !закрыто;
  const ТО = Т.обмен;

  const подтвердить = async () => {
    if (!можно) return;
    setЗанят(true);
    let выгодаБилетов = 0;
    try {
      // рост комиссии считается от обычной (набег не «залипает» в профиле игрока)
      const шаг = Math.round((ОБМЕН.шагКомиссииПослеОбменаПроцентов * (100 - скидкаКомиссииЯрмарки())) / 100); // на Ярмарке растёт меньше
      const новаяКомиссия = Math.min(ОБМЕН.максимальнаяКомиссияПроцентов, базоваяКомиссия + шаг);
      const выросла = новаяКомиссия > базоваяКомиссия;
      // Ярмарка: в итоги события — билеты сверх того, что вышло бы с обычной комиссией
      if (ярмарка && фишкиВБилеты) выгодаБилетов = получите - посчитатьОбмен("chipsToTickets", спишется, базоваяКомиссия, курс).получите;
      await change(
        фишкиВБилеты
          ? { chips: -спишется, tickets: получите }
          : { tickets: -спишется, chips: получите },
        { exchange_fee: новаяКомиссия }
      );
      if (выгодаБилетов > 0) добавитьВыгоду("fair", { tickets: выгодаБилетов });
      журнал(
        фишкиВБилеты
          ? { вид: "обмен", фишки: -спишется, билеты: получите }
          : { вид: "обмен", билеты: -спишется, фишки: получите },
      );
      setСообщение(ТО.готово(
        фишкиВБилеты ? Т.общее.фишки(спишется) : Т.общее.билеты(спишется),
        фишкиВБилеты ? Т.общее.билеты(получите) : Т.общее.фишки(получите),
      )+(выросла ? `. ${ТО.комиссияВыросла(новаяКомиссия - базоваяКомиссия)}` : ""));
      setВвод("");
      звук.sfx("обмен"); // ← звук обмена
    } catch (e: any) {
      setСообщение(ТО.ошибка(e.message));
      звук.sfx("ошибка");
    }
    setЗанят(false);
  };

  const переключить = () => {
    setНаправление(фишкиВБилеты ? "ticketsToChips" : "chipsToTickets");
    setВвод("");
    setСообщение("");
  };

  // ---------- Смена никнейма ----------
  const цНик = МАГАЗИН_ОБМЕННИКА.сменаНика.цена;
  const ник = новыйНик.trim();
  const ник_ок = ник.length >= ОНБОРДИНГ.минДлинаНика && ник.length <= ОНБОРДИНГ.максДлинаНика && ник !== user.nickname;

  const сменитьНик = async () => {
    if (занят || !ник_ок || user.chips < цНик) return;
    setЗанят(true);
    setСообщениеМагазина("");
    try {
      await change({ chips: -цНик }, { nickname: ник });
      setСообщениеМагазина(ТО.магазин.ник.готово(ник));
      setНовыйНик("");
      звук.sfx("покупка");
    } catch (e: any) {
      setСообщениеМагазина(ТО.ошибка(e.message));
      звук.sfx("ошибка");
    }
    setЗанят(false);
  };

  // ---------- Крутки эмодзи ----------
  const цКрутки = МАГАЗИН_ОБМЕННИКА.кручкиЭмодзи.цена;
  const колКруток = МАГАЗИН_ОБМЕННИКА.кручкиЭмодзи.количество;

  const купитьКрутки = async () => {
    if (занят || user.chips < цКрутки) return;
    setЗанят(true);
    setСообщениеМагазина("");
    try {
      await change({ chips: -цКрутки });
      const новое = крутки + колКруток;
      записатьКрутки(telegramId, новое);
      setКрутки(новое);
      setОкноАватара(true); // сразу открываем выбор аватара
      звук.sfx("покупка");
    } catch (e: any) {
      setСообщениеМагазина(ТО.ошибка(e.message));
      звук.sfx("ошибка");
    }
    setЗанят(false);
  };

  const списатьКрутку = () => {
    const новое = Math.max(0, крутки - 1);
    записатьКрутки(telegramId, новое);
    setКрутки(новое);
  };

  return (
    <div className="px-4">
      <MerchantStage процент={комиссия} высота={250} диск ярмарка={ярмарка} />
      <button onClick={() => { звук.sfx("клик"); navigate("/blackjack"); }} className="btn btn-primary mt-3 w-full">{Т.блэкджек.кнопка}</button>
      <p className="mb-4 mt-2 px-6 text-center text-[11px] leading-snug text-muted">{Т.блэкджек.подпись}</p>
      {/* «Месть торговца»: кости против выходок (проклятые; после события — «Бросок удачи» в мини-играх) */}
      {идутКостиТорговца() && (
        <>
          <button onClick={() => { звук.sfx("клик"); navigate("/games/dice"); }} className="dice-exchange-btn w-full">{Т.кости.торговец.кнопка}</button>
          <p className="mb-4 mt-2 px-6 text-center text-[11px] leading-snug text-muted">{Т.кости.торговец.подпись}</p>
        </>
      )}

      {/* Панель обмена */}
      <div className="card relative overflow-hidden p-4">
        {закрыто && (
          <div className="raid-shutters">
            <div className="raid-shutters-slats" />
            <div className="relative z-10 px-6 text-center">
              <div className="text-3xl">🔒</div>
              <div className="mt-1 text-lg font-black text-white">{Т.ивенты.торговец.обменЗакрыт}</div>
              <div className="mt-1 text-xs text-white/70">{Т.ивенты.торговец.обменЗакрытТекст}</div>
            </div>
          </div>
        )}
        <h3 className="mb-3 text-center text-lg font-bold">{ТО.заголовок}</h3>

        <div className="rounded-2xl bg-surface2 p-3">
          <div className="text-xs text-muted">{ТО.платишь}</div>
          <div className="mt-1 flex items-center gap-3">
            <div className="flex items-center gap-2 font-bold">
              <Иконка имя={фишкиВБилеты ? "фишки" : "билеты"} размер={26} />
              {фишкиВБилеты ? ТО.фишки : ТО.билеты}
            </div>
            <ПолеЧисла
              значение={ввод === "" ? "" : Number(ввод)} мин={0} макс={баланс} пустоеМожно
              onChange={(n) => { setВвод(String(n)); setСообщение(""); }}
              placeholder="0"
              className="ml-auto w-28 bg-transparent text-right text-2xl font-bold text-white outline-none placeholder:text-white/30"
            />
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-muted">
            <span>{ТО.баланс(баланс)}</span>
            <button onClick={() => setВвод(String(баланс))} className="rounded-md bg-surface px-2 py-0.5 font-bold text-white">{ТО.всё}</button>
          </div>
        </div>

        <div className="my-2 flex justify-center">
          {ОБМЕН.билетыВФишки ? (
            <button onClick={переключить} className="flex h-10 w-10 items-center justify-center rounded-full bg-surface2 text-xl ring-4 ring-[#1E1F24] active:scale-95">{ТО.переключить}</button>
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface2 text-xl text-white/60 ring-4 ring-[#1E1F24]">↓</div>
          )}
        </div>

        <div className="rounded-2xl bg-surface2 p-3">
          <div className="text-xs text-muted">{ТО.получаешь}</div>
          <div className="mt-1 flex items-center gap-3">
            <div className="flex items-center gap-2 font-bold">
              <Иконка имя={фишкиВБилеты ? "билеты" : "фишки"} размер={26} />
              {фишкиВБилеты ? ТО.билеты : ТО.фишки}
            </div>
            <div className="ml-auto text-2xl font-bold text-brand-yellow">{получите}</div>
          </div>
        </div>

        <div className="mt-3 space-y-0.5 text-center text-xs text-muted">
          <div><Эм>{ТО.курс(курс)}</Эм></div>
          <div>
            <span className={набег === "commission" ? "raid-commission" : ""}>{ТО.комиссия(комиссия)}</span> · {ТО.спишется}: {спишется}
          </div>
          {ярмарка && комиссия < базоваяКомиссия && <div className="font-bold text-emerald-300">{Т.ивенты.ярмарка.комиссия(базоваяКомиссия)}</div>}
          {набег === "commission" && <div className="font-bold text-red-400">{Т.ивенты.торговец.комиссияНабег}</div>}
        </div>

        {!хватает && <p className="mt-2 text-center text-sm text-red-400">{ТО.нехватаетСредств}</p>}
        {количество > 0 && получите < 1 && хватает && <p className="mt-2 text-center text-sm text-muted">{ТО.слишкомМало}</p>}

        <button onClick={подтвердить} disabled={!можно} className="btn btn-primary mt-3 w-full !py-3 text-lg">{ТО.кнопка}</button>
        {сообщение && <p className="mt-3 text-center text-sm text-brand-yellow"><Эм>{сообщение}</Эм></p>}
      </div>

      {/* ================= МАГАЗИН ================= */}
      <h3 className="mb-3 mt-6 text-lg font-bold">{ТО.магазин.заголовок}</h3>

      <div className="card mb-3 p-4">
        <div className="font-bold">{ТО.магазин.ник.заголовок}</div>
        <p className="mb-2 text-sm text-muted">{ТО.магазин.ник.сейчас(user.nickname)}</p>
        <input
          value={новыйНик}
          onChange={(e) => setНовыйНик(e.target.value)}
          maxLength={ОНБОРДИНГ.максДлинаНика}
          placeholder={ТО.магазин.ник.подсказка}
          className="w-full rounded-xl bg-surface2 px-4 py-2.5 text-white outline-none placeholder:text-muted focus:ring-2 focus:ring-brand-blue"
        />
        <button onClick={сменитьНик} disabled={занят || !ник_ок || user.chips < цНик} className="btn btn-primary mt-2 w-full"><Эм>{ТО.магазин.ник.кнопка(цНик)}</Эм></button>
        {user.chips < цНик && <p className="mt-1 text-xs text-red-400">{ТО.магазин.нехватаетФишек}</p>}
      </div>

      <div className="card p-4">
        <div className="font-bold">{ТО.магазин.крутки.заголовок(user.emoji, колКруток)}</div>
        <p className="mb-2 text-sm text-muted">
          {ТО.магазин.крутки.описание}
          {крутки > 0 && ТО.магазин.крутки.осталось(крутки)}
        </p>
        {крутки > 0 && (
          <button onClick={() => setОкноАватара(true)} className="btn btn-primary mb-2 w-full">{ТО.магазин.крутки.крутить(крутки)}</button>
        )}
        <button onClick={купитьКрутки} disabled={занят || user.chips < цКрутки} className="btn btn-primary w-full"><Эм>{ТО.магазин.крутки.купить(колКруток, цКрутки)}</Эм></button>
        {user.chips < цКрутки && <p className="mt-1 text-xs text-red-400">{ТО.магазин.нехватаетФишек}</p>}
      </div>

      {сообщениеМагазина && <p className="mt-3 text-center text-sm text-brand-yellow">{сообщениеМагазина}</p>}

      <ЧёрныйРынок />

      {окноАватара && (
        <AvatarSpinModal
          текущий={user.emoji}
          осталось={крутки}
          onКрутка={списатьКрутку}
          onВыбрать={(э) => change({}, { emoji: э })}
          onЗакрыть={() => setОкноАватара(false)}
        />
      )}
    </div>
  );
}
