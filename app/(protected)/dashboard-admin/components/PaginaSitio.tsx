import type { ReactNode } from "react";

export const TITULO = "font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight";
export const SUBTITULO = "font-[family-name:var(--font-landing)] text-lg font-semibold tracking-tight";

/** Fondo y ancho comunes de las pantallas que administran el sitio. */
export function PaginaSitio({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-[80rem]">{children}</div>
    </div>
  );
}
