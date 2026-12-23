"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { conMayuscula, hora12, sumarMeses, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { CitaAgenda } from "../agenda-tipos";
import { rejillaMes } from "../rejilla-mes";

const SEMANA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

const urlDia = (dia: string) => `/citas?fecha=${dia}`;
const flecha =
  "flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600";

export function MiniMes({ fecha, hoy, diasConCitas }: { fecha: string; hoy: string; diasConCitas: string[] }) {
  const conCitas = new Set(diasConCitas);
  return (
    <section aria-label="Calendario del mes" className="rounded-xl border bg-background p-4">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="font-semibold">{conMayuscula(textoDia(fecha, "MMMM yyyy"))}</h2>
        <div className="-mr-1.5 flex">
          <Link href={urlDia(sumarMeses(fecha, -1))} prefetch={false} scroll={false} aria-label="Mes anterior" className={flecha}>
            <ChevronLeft className="size-4" aria-hidden />
          </Link>
          <Link href={urlDia(sumarMeses(fecha, 1))} prefetch={false} scroll={false} aria-label="Mes siguiente" className={flecha}>
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[13px]">
        {SEMANA.map((dia) => (
          <abbr key={dia} title={dia} className="py-1.5 text-muted-foreground no-underline">
            {dia.charAt(0).toUpperCase()}
          </abbr>
        ))}
        {rejillaMes(fecha).map((dia) =>
          dia.slice(0, 7) !== fecha.slice(0, 7) ? (
            <span key={dia} aria-hidden />
          ) : (
            <Link
              key={dia}
              href={urlDia(dia)}
              prefetch={false}
              scroll={false}
              aria-current={dia === fecha ? "date" : undefined}
              aria-label={`${textoDia(dia, "EEEE d 'de' MMMM")}${conCitas.has(dia) ? ", con citas" : ""}`}
              className={cn(
                "relative mx-auto flex size-9 items-center justify-center rounded-lg tabular-nums hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                dia === hoy && "font-bold text-cyan-800 dark:text-cyan-300",
                dia === fecha && "bg-cyan-700 font-bold text-white hover:bg-cyan-800 dark:bg-cyan-400 dark:text-slate-950 dark:hover:bg-cyan-300",
              )}
            >
              {Number(dia.slice(8))}
              {conCitas.has(dia) ? (
                <span aria-hidden className={cn("absolute bottom-1 size-1 rounded-full bg-cyan-700 dark:bg-cyan-400", dia === fecha && "bg-white dark:bg-slate-950")} />
              ) : null}
            </Link>
          ),
        )}
      </div>
    </section>
  );
}

const VISIBLES = 3;

export function VistaMes({ fecha, hoy, citas, onVer }: { fecha: string; hoy: string; citas: CitaAgenda[]; onVer: (cita: CitaAgenda) => void }) {
  const porDia = new Map<string, CitaAgenda[]>();
  citas.forEach((cita) => porDia.set(cita.dia, [...(porDia.get(cita.dia) ?? []), cita]));

  return (
    <div className="overflow-hidden rounded-xl border bg-background">
      <div className="grid grid-cols-7 border-b text-center text-[13px] font-medium text-muted-foreground md:text-left">
        {SEMANA.map((dia) => (
          <span key={dia} className="py-2 md:px-3">
            <span className="md:hidden" aria-hidden>{dia.charAt(0).toUpperCase()}</span>
            <span className="sr-only md:not-sr-only">{conMayuscula(dia)}</span>
          </span>
        ))}
      </div>
      <div className="-mb-px -mr-px grid grid-cols-7">
        {rejillaMes(fecha).map((dia) => {
          const delDia = porDia.get(dia) ?? [];
          const activas = delDia.filter((cita) => cita.estado !== "cancelada").length;
          const fuera = dia.slice(0, 7) !== fecha.slice(0, 7);
          return (
            <div key={dia} className={cn("relative min-h-16 min-w-0 border-b border-r p-1 md:min-h-32 md:p-1.5", fuera && "bg-slate-50 dark:bg-slate-900/40")}>
              <Link
                href={urlDia(dia)}
                prefetch={false}
                aria-label={`${textoDia(dia, "EEEE d 'de' MMMM")}, ${activas === 1 ? "1 cita" : `${activas} citas`}`}
                className="block rounded-md text-center after:absolute after:inset-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 md:text-left md:after:hidden"
              >
                <span
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-md text-sm tabular-nums md:hover:bg-accent",
                    fuera && "text-muted-foreground",
                    dia === hoy && "bg-cyan-700 font-bold text-white md:hover:bg-cyan-800 dark:bg-cyan-400 dark:text-slate-950",
                  )}
                >
                  {Number(dia.slice(8))}
                </span>
                {activas > 0 ? <span className="block text-xs font-semibold text-cyan-800 md:hidden dark:text-cyan-300">{activas}</span> : null}
              </Link>
              <ul className="mt-0.5 hidden space-y-0.5 md:block">
                {delDia.slice(0, delDia.length > VISIBLES + 1 ? VISIBLES : VISIBLES + 1).map((cita) => (
                  <li key={cita.id}>
                    <button
                      type="button"
                      onClick={() => onVer(cita)}
                      title={`${hora12(cita.hora)}, ${cita.paciente}`}
                      className={cn(
                        "flex w-full gap-1.5 rounded px-1.5 py-0.5 text-left text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                        cita.estado === "programada" ? "bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-950/60 dark:hover:bg-cyan-900" : "text-muted-foreground hover:bg-accent",
                      )}
                    >
                      <span className="shrink-0 tabular-nums">{hora12(cita.hora).split(" ")[0]}</span>
                      <span data-no-auto-translate="true" className={cn("truncate font-medium", cita.estado === "cancelada" && "line-through")}>
                        {cita.paciente}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {delDia.length > VISIBLES + 1 ? (
                <Link href={urlDia(dia)} prefetch={false} className="mt-0.5 hidden rounded px-1.5 text-xs font-medium text-cyan-800 hover:underline md:inline-block dark:text-cyan-300">
                  {delDia.length - VISIBLES} más
                </Link>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
