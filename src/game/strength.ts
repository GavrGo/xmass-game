// Сила игрока в экономике — чистые формулы (без базы). Загрузка и «моя сила» — lib/economy.ts.
// По каждому показателю берётся место игрока среди всех играющих (перцентиль), потом среднее с весами.
import { СИЛА_ИГРОКА, ОБМЕН, type ПоСиле } from "../config";

export interface ДанныеЭкономики {
  telegram_id: number;
  nickname?: string;
  hearts?: number; chips?: number; tickets?: number; slot_spins?: number;
  free_spin_level?: number; salary_level?: number; time_level?: number; exchange_level?: number; trash_level?: number;
  chips_earned?: number; tickets_earned?: number; hearts_won?: number;
  created_at?: string;
  updated_at?: string; // последняя запись игрока в users — по ней видно, играет ли он
}
export type Показатель = keyof typeof СИЛА_ИГРОКА.веса;

const н = (x: unknown) => Number(x) || 0;
export function показатели(д: ДанныеЭкономики): Record<Показатель, number> {
  return {
    хэпэшки: н(д.hearts),
    капитал: н(д.tickets) + н(д.chips) / ОБМЕН.фишекЗаБилет,
    заработано: н(д.tickets_earned) + н(д.chips_earned) / ОБМЕН.фишекЗаБилет,
    выиграноХэпэшек: н(д.hearts_won),
    // уровни прокачки + условный «уровень» слота (потраченные билеты, по логарифму — чтобы не перевешивали)
    прокачка: н(д.free_spin_level) + н(д.salary_level) + н(д.time_level) + н(д.exchange_level) + н(д.trash_level) + Math.log10(1 + н(д.slot_spins)),
  };
}
const активен = (д: ДанныеЭкономики) => н(д.slot_spins) > 0 || н(д.chips_earned) > 0 || н(д.tickets_earned) > 0 || н(д.hearts) > 0;
/** Играет ли: есть след в экономике и что-то делал в игре за последние СИЛА_ИГРОКА.неиграющийПослеДней дней. */
export function играет(д: ДанныеЭкономики, сейчас = Date.now()): boolean {
  if (!активен(д)) return false;
  const т = д.updated_at ? Date.parse(д.updated_at) : NaN;
  return !Number.isFinite(т) || сейчас - т < СИЛА_ИГРОКА.неиграющийПослеДней * 86_400_000;
}

/** Сила всех игроков: telegram_id → 0…1. Разброс — только среди играющих; не играющие — 0. */
export function рассчитатьСилу(список: ДанныеЭкономики[], сейчас = Date.now()): Map<number, number> {
  const итог = new Map<number, number>();
  const акт = список.filter((д) => играет(д, сейчас));
  for (const д of список) if (!играет(д, сейчас)) итог.set(д.telegram_id, 0);
  if (акт.length === 0) return итог;
  if (акт.length === 1) { итог.set(акт[0].telegram_id, 0.5); return итог; }
  const знач = акт.map(показатели);
  const веса = СИЛА_ИГРОКА.веса;
  const всегоВес = Object.values(веса).reduce((а, в) => а + в, 0) || 1;
  акт.forEach((д, i) => {
    let s = 0;
    for (const к of Object.keys(веса) as Показатель[]) {
      const v = знач[i][к];
      let меньше = 0, равно = 0;
      for (const з of знач) { if (з[к] < v) меньше++; else if (з[к] === v) равно++; }
      // перцентиль со средним рангом при равенстве: 0 — меньше всех, 1 — больше всех
      s += веса[к] * ((меньше + (равно - 1) / 2) / (акт.length - 1));
    }
    итог.set(д.telegram_id, s / всегоВес);
  });
  return итог;
}

/** Значение «по силе» s (0…1): слабому при 0, сильному при 1, между — плавно. */
export const значениеПоСиле = (д: ПоСиле, s: number) => д.слабому + (д.сильному - д.слабому) * s;

/** Средний доход игрока в день в фишках (билеты переводятся по курсу обмена): весь заработок ÷ дни в игре (не меньше 1). */
export function дневнойДоход(д: ДанныеЭкономики, сейчас = Date.now()): number {
  const всего = н(д.chips_earned) + н(д.tickets_earned) * ОБМЕН.фишекЗаБилет;
  const старт = д.created_at ? Date.parse(д.created_at) : NaN;
  const дней = Number.isFinite(старт) ? Math.max(1, (сейчас - старт) / 86_400_000) : 1;
  return всего / дней;
}

/** Красивое число: две значащие цифры (1 523 400 → 1 500 000, 648 000 → 650 000, 9 870 → 9 900). */
export function красиво(x: number): number {
  if (!(x > 0)) return 0;
  const шаг = Math.pow(10, Math.max(0, Math.floor(Math.log10(x)) - 1));
  return Math.round(x / шаг) * шаг;
}
