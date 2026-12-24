"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { CuotasPaciente } from "../inicio-tipos";

const VISIBLES = 6;

export function CuotasPendientes({ filas, hoy }: { filas: CuotasPaciente[]; hoy: string }) {
  const [todas, setTodas] = useState(false);

  const descargar = async () => {
    const XLSX = await import("xlsx");
    const hoja = XLSX.utils.json_to_sheet(
      filas.map((fila) => ({
        Paciente: fila.paciente,
        "Cuotas pendientes": fila.cuotas,
        "Cuotas vencidas": fila.vencidas,
        "Próximo vencimiento": fila.proxima,
        "Monto pendiente": fila.monto,
      })),
    );
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, hoja, "Cuotas pendientes");
    XLSX.writeFile(libro, `cuotas-pendientes-${hoy}.xlsx`);
  };

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border bg-background">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <h3 className="font-[family-name:var(--font-landing)] text-lg font-semibold tracking-tight">Cuotas pendientes</h3>
        {filas.length > 0 ? (
          <Button type="button" variant="outline" onClick={() => void descargar()}>
            <Download aria-hidden />
            Excel
          </Button>
        ) : null}
      </div>
      {filas.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-muted-foreground">Nadie debe cuotas.</p>
      ) : (
        <ul className="divide-y border-t">
          {(todas ? filas : filas.slice(0, VISIBLES)).map((fila) => (
            <li key={fila.pacienteId}>
              <Link href={`/pagos?ver=financiamientos&pacienteId=${fila.pacienteId}`} prefetch={false} className="flex items-center gap-3 px-5 py-3 hover:bg-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600">
                <span className="min-w-0 flex-1">
                  <span data-no-auto-translate="true" className="block truncate text-[15px] font-semibold">{fila.paciente}</span>
                  <span className={cn("block text-sm", fila.vencidas > 0 ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>
                    {fila.vencidas > 0
                      ? `${fila.vencidas} ${fila.vencidas === 1 ? "cuota vencida" : "cuotas vencidas"} de ${fila.cuotas}`
                      : `${fila.cuotas} ${fila.cuotas === 1 ? "cuota" : "cuotas"}, la próxima ${fila.proxima === hoy ? "vence hoy" : `el ${textoDia(fila.proxima, "d MMM yyyy")}`}`}
                  </span>
                </span>
                <span className="text-[15px] font-semibold tabular-nums"><Money value={fila.monto} /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {filas.length > VISIBLES ? (
        <div className="border-t px-3 py-2">
          <Button type="button" variant="ghost" onClick={() => setTodas(!todas)}>{todas ? "Ver menos" : `Ver las ${filas.length}`}</Button>
        </div>
      ) : null}
    </section>
  );
}
