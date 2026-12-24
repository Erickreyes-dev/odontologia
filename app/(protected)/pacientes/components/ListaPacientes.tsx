"use client";

import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { MenuFila } from "@/components/catalogo";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useWhatsappWeb } from "@/components/whatsapp-web";
import { conMayuscula, diasEntre, hora12, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { PacienteFila } from "../lista-tipos";

export type PermisosLista = { editar: boolean; agendar: boolean };

const COLUMNAS = "lg:grid-cols-[minmax(0,1.5fr)_5.5rem_minmax(0,1fr)_10.5rem_2.25rem] xl:grid-cols-[minmax(0,1.5fr)_6rem_minmax(0,1.1fr)_minmax(0,1fr)_11rem_2.25rem]";

function hace(dia: string, hoy: string) {
  const dias = diasEntre(dia, hoy);
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Ayer";
  if (dias < 30) return `Hace ${dias} días`;
  return textoDia(dia, "d MMM yyyy");
}

function ProximaCita({ cita, hoy }: { cita: NonNullable<PacienteFila["proxima"]>; hoy: string }) {
  const dias = diasEntre(hoy, cita.dia);
  const dia = dias === 0 ? "Hoy" : dias === 1 ? "Mañana" : conMayuscula(textoDia(cita.dia, cita.dia.slice(0, 4) === hoy.slice(0, 4) ? "EEE d MMM" : "d MMM yyyy"));
  return (
    <span className={cn("inline-block whitespace-nowrap text-sm", dias === 0 ? "rounded-full bg-cyan-100 px-2.5 py-0.5 font-semibold text-cyan-900 dark:bg-cyan-950 dark:text-cyan-200" : "font-medium")}>
      {dia}, {hora12(cita.hora)}
    </span>
  );
}

export function ListaPacientes({ pacientes, hoy, puede }: { pacientes: PacienteFila[]; hoy: string; puede: PermisosLista }) {
  const { abrirWhatsapp } = useWhatsappWeb();

  return (
    <div className="overflow-hidden rounded-xl border bg-background">
      <div aria-hidden className={cn("hidden gap-x-4 border-b px-4 py-2.5 text-sm text-muted-foreground lg:grid", COLUMNAS)}>
        <span className="pl-[3.25rem]">Paciente</span>
        <span>Edad</span>
        <span className="hidden xl:block">Contacto</span>
        <span>Última visita</span>
        <span>Próxima cita</span>
      </div>
      <ul className="divide-y">
        {pacientes.map((paciente) => {
          const telefono = paciente.telefono?.replace(/[^\d+]/g, "");
          const agendar = `/citas?nueva=1&pacienteId=${paciente.id}`;
          return (
            // El enlace del nombre cubre toda la fila; lo que se puede tocar aparte va encima (z-10).
            <li
              key={paciente.id}
              className={cn(
                "relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-cyan-50/60 has-[h2_a:focus-visible]:outline has-[h2_a:focus-visible]:outline-2 has-[h2_a:focus-visible]:-outline-offset-2 has-[h2_a:focus-visible]:outline-cyan-600 dark:hover:bg-cyan-950/30",
                COLUMNAS,
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  aria-hidden
                  data-no-auto-translate="true"
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                    paciente.activo ? "bg-cyan-100 text-cyan-900 dark:bg-cyan-950 dark:text-cyan-200" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
                  )}
                >
                  {paciente.iniciales}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 data-no-auto-translate="true" className="truncate text-[15px] font-semibold">
                      <Link href={`/pacientes/${paciente.id}/perfil`} prefetch={false} className="outline-none after:absolute after:inset-0">{paciente.nombre}</Link>
                    </h2>
                    {paciente.activo ? null : <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">Inactivo</span>}
                  </div>
                  <p className="truncate text-sm tabular-nums text-muted-foreground">
                    <span className="sr-only">Identidad </span>{paciente.identidad}
                    {paciente.edad ? <span className="lg:hidden"> · {paciente.edad}</span> : null}
                  </p>
                </div>
              </div>

              <div className="hidden text-sm lg:block">
                <p>{paciente.edad ?? <span className="text-muted-foreground">Sin fecha</span>}</p>
                {paciente.genero ? <p className="text-muted-foreground">{paciente.genero}</p> : null}
              </div>

              <div className="hidden min-w-0 text-sm xl:block">
                {paciente.telefono ? <a href={`tel:${telefono}`} className="relative z-10 tabular-nums underline-offset-4 hover:underline">{paciente.telefono}</a> : null}
                {paciente.correo ? <p data-no-auto-translate="true" title={paciente.correo} className="truncate text-muted-foreground">{paciente.correo}</p> : null}
                {!paciente.telefono && !paciente.correo ? <p className="text-muted-foreground">Sin contacto</p> : null}
              </div>

              <div className="col-start-1 min-w-0 pl-[3.25rem] text-sm lg:col-start-auto lg:pl-0">
                <p className={paciente.ultima ? undefined : "text-muted-foreground"}>
                  <span className="text-muted-foreground lg:sr-only">Última visita: </span>
                  {paciente.ultima ? hace(paciente.ultima.dia, hoy) : "Ninguna"}
                </p>
                {paciente.ultima?.detalle ? <p title={paciente.ultima.detalle} className="hidden truncate text-muted-foreground lg:block">{paciente.ultima.detalle}</p> : null}
              </div>

              <div className={cn("col-start-1 pl-[3.25rem] text-sm lg:col-start-auto lg:block lg:pl-0", !paciente.proxima && "hidden")}>
                {paciente.proxima ? (
                  <p>
                    <span className="text-muted-foreground lg:sr-only">Próxima cita: </span>
                    <ProximaCita cita={paciente.proxima} hoy={hoy} />
                  </p>
                ) : puede.agendar && paciente.activo ? (
                  <Button asChild variant="outline" className="relative z-10">
                    <Link href={agendar} prefetch={false} aria-label={`Agendar cita a ${paciente.nombre}`}><CalendarPlus aria-hidden />Agendar</Link>
                  </Button>
                ) : (
                  <p className="text-muted-foreground"><span className="sr-only">Próxima cita: </span>Sin agendar</p>
                )}
              </div>

              <MenuFila nombre={paciente.nombre} className="relative z-10 col-start-2 row-start-1 lg:col-start-auto lg:row-start-auto">
                <DropdownMenuItem asChild><Link href={`/pacientes/${paciente.id}/perfil`}>Ver perfil</Link></DropdownMenuItem>
                {puede.agendar ? <DropdownMenuItem asChild><Link href={agendar}>Agendar cita</Link></DropdownMenuItem> : null}
                {paciente.telefono ? (
                  <>
                    <DropdownMenuItem onSelect={() => abrirWhatsapp("paciente", paciente.id)}>Enviar WhatsApp</DropdownMenuItem>
                    <DropdownMenuItem asChild className="xl:hidden"><a href={`tel:${telefono}`}>Llamar</a></DropdownMenuItem>
                  </>
                ) : null}
                {puede.editar ? <DropdownMenuItem asChild><Link href={`/pacientes/${paciente.id}/edit`}>Editar datos</Link></DropdownMenuItem> : null}
              </MenuFila>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
