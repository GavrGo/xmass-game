// Значок «Участник» — галочка, которая появляется справа от эмодзи игрока.
// Выдаётся в админке (галочка «Участник»), хранится в базе: users.verified
// (создаётся миграцией migrations/017_verified.sql).
// Правило лидерборда: 1–3 места достаются только участникам со значком,
// с 4-го места все идут вперемешку по хэпэшкам — см. src/lib/leaderboard.ts.
//
// Как использовать в коде:   <ЗначокУчастника размер={16} />
export default function ЗначокУчастника({
  размер = 16,
  className = "",
}: {
  размер?: number;
  className?: string;
}) {
  return (
    <svg
      width={размер}
      height={размер}
      viewBox="0 0 24 24"
      role="img"
      aria-label="Участник"
      className={`shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] ${className}`}
    >
      <circle cx="12" cy="12" r="12" fill="#2ea8ff" />
      <circle cx="12" cy="12" r="10.4" fill="none" stroke="#bfe6ff" strokeWidth="1.3" opacity="0.95" />
      <path
        d="M6.6 12.6l3.5 3.5 7.3-7.6"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
