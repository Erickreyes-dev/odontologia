"use client";

import Link from "next/link";
import { useState } from "react";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { FinanciamientoFila } from "../cobros-tipos";
import { ESTADOS_FINANCIAMIENTO } from "../schema";

const terminado = (fila: FinanciamientoFila) => fila.estado === "PAGADO" || fila.estado === "CANCELADO";

export function ListaFinanciamientos({ filas, hoy, elegida, puedeCobrar, onCobrar }: { filas: FinanciamientoFila[]; hoy: string; elegida: string | null; puedeCobrar: boolean; onCobrar: (clave: string) => void }) {
  const [verTerminados, setVerTerminados] = useState(false);
  const terminados = filas.filter(terminado).length;
  const visibles = filas.filter((fila) => verTerminados || !terminado(fila));

  return (
    <>
      <div className="overflow-hidden rounded-xl border bg-background">
        {visibles.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">No hay financiamientos activos.</p>
        ) : (
          <ul className="divide-y">
            {visibles.map((fila) => {
              const vencida = fila.proxima !== null && fila.proxima < hoy;
              const activa = fila.claveCobro !== null && fila.claveCobro === elegida;
              return (
                <li key={fila.id} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3.5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_8.5rem_13rem]", activa && "bg-cyan-50 dark:bg-cyan-950/50")}>
                  <div className="min-w-0">
                    <Link href={`/pagos/financiamiento/${fila.id}`} prefetch={false} data-no-auto-translate="true" className="block truncate text-[15px] font-semibold hover:underline">{fila.paciente}</Link>
                    <p className="truncate text-sm text-muted-foreground">{fila.plan ?? "Sin plan de tratamiento"}</p>
                  </div>
                  <div className="col-span-2 row-start-2 text-sm md:col-span-1 md:row-start-auto">
                    <div
                      role="progressbar"
                      aria-label="Cuotas pagadas"
                      aria-valuemin={0}
                      aria-valuemax={fila.cuotas}
                      aria-valuenow={fila.pagadas}
                      className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                    >
                      <div className="h-full rounded-full bg-cyan-700 dark:bg-cyan-400" style={{ width: `${Math.min(100, (fila.pagadas / Math.max(1, fila.cuotas)) * 100)}%` }} />
                    </div>
                    <p className="mt-1.5 text-muted-foreground">
                      {fila.pagadas} de {fila.cuotas} cuotas
                      {fila.proxima && !terminado(fila) ? (
                        <span className={cn(vencida && "font-medium text-amber-800 dark:text-amber-300")}>, {vencida ? "venció" : "vence"} el {textoDia(fila.proxima, "d 'de' MMMM")}</span>
                      ) : null}
                    </p>
                  </div>
                  <div className="text-right md:pr-3">
                    <p className="text-[15px] font-semibold tabular-nums"><Money value={fila.saldo} /></p>
                    <p className="text-xs text-muted-foreground">
                      {terminado(fila) ? ESTADOS_FINANCIAMIENTO.find(({ value }) => value === fila.estado)?.label : <>de <Money value={fila.montoTotal} /></>}
                    </p>
                  </div>
                  <div className="col-span-2 flex justify-end gap-2 md:col-span-1">
                    <Button asChild variant="outline" className="flex-1 md:flex-none">
                      <Link href={`/pagos/financiamiento/${fila.id}`} prefetch={false}>Ver detalle</Link>
                    </Button>
                    {puedeCobrar && fila.claveCobro ? (
                      <Button type="button" variant={activa ? "brand" : "outline"} className="flex-1 md:flex-none" aria-label={`Cobrar a ${fila.paciente}`} onClick={() => onCobrar(fila.claveCobro!)}>
                        Cobrar
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {terminados > 0 ? (
        <button type="button" aria-expanded={verTerminados} onClick={() => setVerTerminados(!verTerminados)} className="mt-3 text-sm font-medium text-cyan-800 hover:underline dark:text-cyan-300">
          {verTerminados ? "Ocultar los terminados" : `Ver los terminados (${terminados})`}
        </button>
      ) : null}
    </>
  );
}
