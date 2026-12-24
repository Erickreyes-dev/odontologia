"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";

/** Recuerda lo que falta para agendar, sin impedir el uso del sistema. Solo donde viene al caso. */
export function AvisoPrimerosPasos({ faltan }: { faltan: number }) {
  const ruta = usePathname();
  if (!faltan || (ruta !== "/dashboard" && ruta !== "/citas")) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm text-cyan-950 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-100">
      <p>
        <span className="font-semibold">{faltan === 1 ? "Te falta 1 paso" : `Te faltan ${faltan} pasos`} para agendar tu primera cita.</span> Toma un par de minutos.
      </p>
      <Button asChild size="sm" variant="brand">
        <Link href="/configuracion-inicial">Continuar</Link>
      </Button>
    </div>
  );
}
