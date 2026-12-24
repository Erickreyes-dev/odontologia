"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const ENLACE = "inline-flex min-h-9 items-center text-sm font-medium text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300";

export function Seccion({ titulo, accion, children, className }: { titulo: string; accion?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-background", className)}>
      <div className="flex min-h-[3.75rem] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2.5">
        <h2 className="font-[family-name:var(--font-landing)] text-lg font-semibold tracking-tight">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  );
}

export const Vacio = ({ children }: { children: ReactNode }) => <p className="px-5 pb-5 text-sm text-muted-foreground">{children}</p>;

/** Una lista que empieza corta: lo de hace años se abre solo si se busca. */
export function Lista<T extends { id: string }>({ filas, vacio, iniciales = 8, children }: { filas: T[]; vacio: string; iniciales?: number; children: (fila: T) => ReactNode }) {
  const [todas, setTodas] = useState(false);
  if (filas.length === 0) return <Vacio>{vacio}</Vacio>;
  const visibles = todas ? filas : filas.slice(0, iniciales);
  return (
    <>
      <ul className="divide-y border-t">
        {visibles.map((fila) => <li key={fila.id} className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-5 py-3 [&>:last-child]:ml-auto">{children(fila)}</li>)}
      </ul>
      {visibles.length < filas.length ? (
        <div className="border-t px-3 py-1.5"><Button type="button" variant="ghost" onClick={() => setTodas(true)}>Ver {filas.length - visibles.length} más</Button></div>
      ) : null}
    </>
  );
}
