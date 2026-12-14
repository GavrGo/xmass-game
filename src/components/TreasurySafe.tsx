// Сейф «Рождественской казны» с падающими за ним фишками (окно «Лута казны» и баннер события treasury)
import { useRef, useState } from "react";
import { ЗВЕЗДОПАД, путьКартинкиСимвола } from "../config";

const путьПредмета = (вид: "chip" | "bag") => "/" + путьКартинкиСимвола(ЗВЕЗДОПАД.символы[вид]);

/** Сейф казны: плавно парит, за ним падают фишки. Над окном «Лута казны» и в баннере события treasury. Нет картинки сейфа — коробка фишек. */
export function СейфКазны({ вБаннере = false }: { вБаннере?: boolean }) {
  const [сейф, setСейф] = useState(true);
  const фишки = useRef(Array.from({ length: 14 }, (_, i) => ({
    x: 8 + ((i * 37) % 84), d: 1.6 + ((i * 13) % 10) / 10, з: -((i * 0.29) % 2.4), s: 16 + ((i * 7) % 12), r: (i * 53) % 360,
  }))).current;
  return (
    <div className={`loot-safe-stage ${вБаннере ? "loot-safe-banner" : ""}`}>
      <div className="loot-safe-rain">
      {фишки.map((ф, i) => (
        <img key={i} src={путьПредмета("chip")} alt="" draggable={false} className="loot-safe-chip"
          style={{ left: `${ф.x}%`, width: ф.s, height: ф.s, animationDuration: `${ф.d}s`, animationDelay: `${ф.з}s`, ["--r" as string]: `${ф.r}deg` }} />
      ))}
      </div>
      {сейф
        ? <img src={"/" + ЗВЕЗДОПАД.картинкаСейфа} alt="" draggable={false} className="loot-safe" onError={() => setСейф(false)} />
        : <img src={путьПредмета("bag")} alt="" draggable={false} className="loot-safe loot-safe-small" />}
    </div>
  );
}

