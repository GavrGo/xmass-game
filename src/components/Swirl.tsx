// Медленный цветной водоворот — фон выбора карт-усилителей и материала костей (стиль .boost-swirl).
// Картинки уже размыты заранее (256×256, 2–3 КБ, вшиты в код): живой blur на весь экран каждый кадр сильно грузил телефон.
// Цвета: draft — выбор карты, cursed — проклятая карта и кости торговца, calm — бросок удачи.
import draft from "../assets/swirl-draft.webp?inline";
import cursed from "../assets/swirl-cursed.webp?inline";
import calm from "../assets/swirl-calm.webp?inline";

const КАРТИНКИ = { draft, cursed, calm };

export default function Водоворот({ вид }: { вид: keyof typeof КАРТИНКИ }) {
  return <img src={КАРТИНКИ[вид]} alt="" draggable={false} className={`boost-swirl ${вид}`} />;
}
