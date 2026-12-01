// Звуковой менеджер: фоновая музыка и короткие звуки по событиям.
// Файлы кладите в public/sounds/music/ и public/sounds/sfx/ (имена — в src/config.ts, раздел ЗВУКИ).
// Нет файла — звук просто не играет, ничего не ломается.
//
// Как подключить звук в коде:   звук.sfx("клик");
// Как сменить музыку:            звук.музыка("игра");
//
// Короткие звуки играются через Web Audio: так они могут звучать «внахлёст» и не обрезают
// друг друга (тики барабана идут каждые 30–60 мс — обычный <audio> их проглатывает).
// Если Web Audio недоступен, остаётся обычный <audio> — звук всё равно будет.
import { ЗВУКИ, ЭффектЗвука, ТрекМузыки, ГРОМКОСТИ_ЭФФЕКТОВ, ИНТЕРВАЛЫ_ЭФФЕКТОВ } from "../config";
import { естьФайл } from "./assets";

const КЛЮЧ_МУЗЫКА = "100hp_music_on";
const КЛЮЧ_ЭФФЕКТЫ = "100hp_sfx_on";
const КЛЮЧ_ВИБРАЦИЯ = "100hp_haptic_on";

function прочитать(ключ: string, поумолчанию: boolean): boolean {
  try {
    const v = localStorage.getItem(ключ);
    return v === null ? поумолчанию : v === "1";
  } catch { return поумолчанию; }
}
function записать(ключ: string, значение: boolean) {
  try { localStorage.setItem(ключ, значение ? "1" : "0"); } catch {}
}

class ЗвуковойМенеджер {
  музыкаВкл = прочитать(КЛЮЧ_МУЗЫКА, ЗВУКИ.музыкаПоумолчанию);
  эффектыВкл = прочитать(КЛЮЧ_ЭФФЕКТЫ, ЗВУКИ.эффектыПоумолчанию);
  вибрацияВкл = прочитать(КЛЮЧ_ВИБРАЦИЯ, true);

  private запрошенныйТрек: ТрекМузыки | null = "главная";
  private играющийТрек: ТрекМузыки | null = null;
  private аудио: HTMLAudioElement | null = null;
  private разрешено = false; // браузеры разрешают звук только после касания экрана
  private слушатели = new Set<() => void>();

  // --- короткие звуки (Web Audio) ---
  private контекст: AudioContext | null = null;
  private буферы = new Map<ЭффектЗвука, AudioBuffer | null>();
  private загрузки = new Map<ЭффектЗвука, Promise<AudioBuffer | null>>();
  private последнийРаз = new Map<ЭффектЗвука, number>();
  private прогрето = false;
  private играющие = new Set<AudioBufferSourceNode>(); // что звучит прямо сейчас (Web Audio)
  private запасные = new Set<HTMLAudioElement>();      // что звучит прямо сейчас (запасной <audio>)

  /** Подписка на изменения (для кнопки «звук вкл/выкл»). Возвращает функцию отписки. */
  подписаться(f: () => void): () => void {
    this.слушатели.add(f);
    return () => { this.слушатели.delete(f); };
  }
  private сообщить() { this.слушатели.forEach((f) => f()); }

  /** Вызвать один раз при старте приложения: ждём первое касание, чтобы можно было включить музыку. */
  инициализировать() {
    const разблокировать = () => {
      this.разрешено = true;
      this.разбудить();
      this.применить();
      this.прогреть();
      window.removeEventListener("pointerdown", разблокировать);
      window.removeEventListener("keydown", разблокировать);
    };
    window.addEventListener("pointerdown", разблокировать);
    window.addEventListener("keydown", разблокировать);
  }

  // ---------- короткие звуки ----------

  /** Путь к файлу звука без ведущего слэша (как в списке файлов игры). */
  private путь(имя: ЭффектЗвука) { return ЗВУКИ.папкаЭффектов + ЗВУКИ.эффекты[имя]; }

  /** Итоговая громкость конкретного звука: общая × индивидуальная. */
  private громкость(имя: ЭффектЗвука) {
    return ЗВУКИ.громкостьЭффектов * (ГРОМКОСТИ_ЭФФЕКТОВ[имя] ?? 1);
  }

  private создатьКонтекст(): AudioContext | null {
    if (this.контекст) return this.контекст;
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    try { this.контекст = new AC(); } catch { return null; }
    return this.контекст;
  }

  /** Разбудить звук браузера (после первого касания он «спит» и не играет). */
  private разбудить() {
    const ctx = this.создатьКонтекст();
    if (ctx && ctx.state === "suspended") void ctx.resume().catch(() => {});
  }

  /** Загрузить файл звука в память один раз. null — файла нет или он не читается. */
  private буфер(имя: ЭффектЗвука): Promise<AudioBuffer | null> {
    if (this.буферы.has(имя)) return Promise.resolve(this.буферы.get(имя) ?? null);
    const уже = this.загрузки.get(имя);
    if (уже) return уже;
    const ctx = this.создатьКонтекст();
    if (!ctx) { this.буферы.set(имя, null); return Promise.resolve(null); }
    const загрузка = (async () => {
      try {
        const ответ = await fetch("/" + this.путь(имя), { cache: "force-cache" });
        if (!ответ.ok) throw new Error("нет файла");
        const данные = await ответ.arrayBuffer();
        const готовый = await ctx.decodeAudioData(данные);
        this.буферы.set(имя, готовый);
        return готовый;
      } catch {
        this.буферы.set(имя, null);
        return null;
      }
    })();
    this.загрузки.set(имя, загрузка);
    return загрузка;
  }

  /** Заранее загрузить все звуки — чтобы первый тик не ждал загрузки. */
  прогреть() {
    if (this.прогрето) return;
    this.прогрето = true;
    (Object.keys(ЗВУКИ.эффекты) as ЭффектЗвука[]).forEach((имя) => { void this.буфер(имя); });
  }

  /** Короткий звук по событию. */
  sfx(имя: ЭффектЗвука, тон = 1) {
    if (!this.эффектыВкл) return;
    if (естьФайл(this.путь(имя)) === false) return; // файла нет — молчим

    // слишком часто один и тот же звук — не играем (защита от «пулемёта»)
    const интервал = ИНТЕРВАЛЫ_ЭФФЕКТОВ[имя] ?? 0;
    const сейчас = performance.now();
    if (интервал > 0) {
      const прошлый = this.последнийРаз.get(имя) ?? -1e9;
      if (сейчас - прошлый < интервал) return;
    }
    this.последнийРаз.set(имя, сейчас);

    this.разбудить();
    const громкость = this.громкость(имя);
    const ctx = this.контекст;
    const готовый = this.буферы.get(имя);

    if (ctx && готовый) {
      try {
        const источник = ctx.createBufferSource();
        const регулятор = ctx.createGain();
        источник.buffer = готовый;
        источник.playbackRate.value = тон;
        регулятор.gain.value = громкость;
        источник.connect(регулятор);
        регулятор.connect(ctx.destination);
        this.играющие.add(источник);
        источник.onended = () => { this.играющие.delete(источник); };
        источник.start();
        return;
      } catch {}
    }

    // Первый раз файл ещё не в памяти — играем обычным <audio> и параллельно грузим в память
    void this.буфер(имя);
    try {
      const a = new Audio("/" + this.путь(имя));
      a.volume = громкость;
      a.playbackRate = тон;
      (a as any).preservesPitch = false;
      (a as any).mozPreservesPitch = false;
      (a as any).webkitPreservesPitch = false;
      this.запасные.add(a);
      a.onended = () => { this.запасные.delete(a); };
      void a.play().catch(() => {});
    } catch {}
  }

  // ---------- музыка ----------

  /** Включить фоновый трек (null — тишина). */
  музыка(трек: ТрекМузыки | null) {
    this.запрошенныйТрек = трек;
    this.применить();
  }

  private применить() {
    const хотим = this.музыкаВкл && this.разрешено ? this.запрошенныйТрек : null;
    if (хотим === this.играющийТрек) return;
    if (this.аудио) { this.аудио.pause(); this.аудио = null; }
    this.играющийТрек = null;
    if (!хотим) return;
    const путь = ЗВУКИ.папкаМузыки + ЗВУКИ.музыка[хотим];
    if (естьФайл(путь) === false) return;
    try {
      const a = new Audio("/" + путь);
      a.loop = true;
      a.volume = ЗВУКИ.громкостьМузыки;
      void a.play().catch(() => {});
      this.аудио = a;
      this.играющийТрек = хотим;
    } catch {}
  }

  переключитьМузыку() {
    this.музыкаВкл = !this.музыкаВкл;
    записать(КЛЮЧ_МУЗЫКА, this.музыкаВкл);
    this.разбудить();
    this.применить();
    this.сообщить();
  }

  /** Оборвать всё, что уже звучит. Нужно при выключении звука: ничего не должно доигрывать. */
  остановитьВсе() {
    this.играющие.forEach((и) => { try { и.stop(); } catch {} });
    this.играющие.clear();
    this.запасные.forEach((a) => { try { a.pause(); a.currentTime = 0; } catch {} });
    this.запасные.clear();
  }

  /** Одна кнопка в шапке: выключает/включает ВСЁ — и музыку, и звуки. */
  переключитьЗвук() {
    const включить = !(this.музыкаВкл || this.эффектыВкл);
    this.музыкаВкл = включить;
    this.эффектыВкл = включить;
    записать(КЛЮЧ_МУЗЫКА, this.музыкаВкл);
    записать(КЛЮЧ_ЭФФЕКТЫ, this.эффектыВкл);
    if (включить) {
      this.разбудить();
      this.прогреть();
    } else {
      this.остановитьВсе(); // выключили — сразу тишина, без хвостов
    }
    this.применить();
    this.сообщить();
  }

  переключитьЭффекты() {
    this.эффектыВкл = !this.эффектыВкл;
    записать(КЛЮЧ_ЭФФЕКТЫ, this.эффектыВкл);
    if (this.эффектыВкл) {
      this.разбудить();
      this.прогреть();
    } else {
      this.остановитьВсе();
    }
    this.сообщить();
  }

  переключитьВибрацию() {
    this.вибрацияВкл = !this.вибрацияВкл;
    записать(КЛЮЧ_ВИБРАЦИЯ, this.вибрацияВкл);
    this.сообщить();
  }
}

export const звук = new ЗвуковойМенеджер();
