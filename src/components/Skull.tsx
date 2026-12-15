// Череп игры (как на костях) — svg, читается и в мелком размере. Пути — src/lib/skull.ts.
import type { CSSProperties } from "react";
import { ЧЕРЕП, ЧЕРЕП_ДЫРЫ } from "../lib/skull";

export function ИконкаЧерепа({ размер = 16, кость = "#f6ece6", дыры = "#1a0005", className = "", style }: {
  размер?: number | string; кость?: string; дыры?: string; className?: string; style?: CSSProperties;
}) {
  return (
    <svg className={`skull-ico ${className}`} width={размер} height={размер} viewBox="0 0 100 100" aria-hidden style={style}>
      <path d={ЧЕРЕП} fill={кость} />
      <path d={ЧЕРЕП_ДЫРЫ} fill={дыры} />
    </svg>
  );
}
