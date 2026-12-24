"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { hora12, textoDia } from "@/lib/fecha-clinica";
import { describirSignos } from "@/lib/signos-vitales";
import { cn } from "@/lib/utils";
import type { CitaPerfil, PermisosPerfil } from "../perfil-tipos";
import { Lista, Seccion } from "./Seccion";

const ESTADOS: Record<string, string> = { programada: "Programada", atendida: "Atendida", cancelada: "Cancelada" };

export function Citas({ citas, hoy, puede, accion }: { citas: CitaPerfil[]; hoy: string; puede: PermisosPerfil; accion?: ReactNode }) {
  const [abierta, setAbierta] = useState<CitaPerfil | null>(null);
  const proximas = citas.filter((cita) => cita.estado === "programada" && cita.dia >= hoy).reverse();
  const anteriores = citas.filter((cita) => !proximas.includes(cita));

  const fila = (cita: CitaPerfil) => {
    const sinCerrar = cita.estado === "programada" && cita.dia < hoy;
    const servicios = cita.consulta?.servicios.map((servicio) => servicio.nombre).join(", ");
    return (
      <>
        <div className="w-32 shrink-0">
          <p className="text-[15px] font-medium">{cita.dia === hoy ? "Hoy" : textoDia(cita.dia, "d MMM yyyy")}</p>
          <p className="text-sm text-muted-foreground">{hora12(cita.hora)}</p>
        </div>
        <div className="min-w-0 flex-1 basis-52">
          <p className="break-words text-[15px]">{servicios || cita.motivo || "Sin motivo anotado"}</p>
          <p data-no-auto-translate="true" className="break-words text-sm text-muted-foreground">{cita.medico}</p>
        </div>
        {cita.estado !== "atendida" && !(cita.estado === "programada" && !sinCerrar) ? (
          <p className={cn("text-sm", sinCerrar ? "font-medium text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>{sinCerrar ? "Sin cerrar" : (ESTADOS[cita.estado] ?? cita.estado)}</p>
        ) : null}
        <div className="flex gap-1">
          {cita.consulta ? <Button type="button" variant="ghost" onClick={() => setAbierta(cita)} aria-label={`Ver la consulta del ${textoDia(cita.dia, "d 'de' MMMM yyyy")}`}>Ver consulta</Button> : null}
          {cita.estado === "programada" && puede.editarCitas ? (
            <>
              <Button asChild variant="ghost"><Link href={`/citas?editar=${cita.id}`} prefetch={false}>Cambiar</Link></Button>
              {cita.dia <= hoy ? <Button asChild variant="outline"><Link href={`/citas/${cita.id}/consulta`} prefetch={false}>Atender</Link></Button> : null}
            </>
          ) : null}
        </div>
      </>
    );
  };

  return (
    <div className="space-y-4">
      <Seccion titulo="Próximas citas" accion={accion}><Lista filas={proximas} vacio="No tiene citas agendadas.">{fila}</Lista></Seccion>
      <Seccion titulo="Citas anteriores"><Lista filas={anteriores} vacio="Todavía no ha venido." iniciales={10}>{fila}</Lista></Seccion>
      <DetalleConsulta cita={abierta} puedeEditar={puede.editarCitas} onCerrar={() => setAbierta(null)} />
    </div>
  );
}

export function DetalleConsulta({ cita, puedeEditar, onCerrar }: { cita: CitaPerfil | null; puedeEditar: boolean; onCerrar: () => void }) {
  const consulta = cita?.consulta;
  const notas = consulta
    ? ([["Motivo de la visita", consulta.motivoConsulta], ["Enfermedad actual", consulta.enfermedadActual], ["Signos vitales", describirSignos(consulta.signos).map(([nombre, valor]) => `${nombre}: ${valor}`).join(" · ")], ["Examen físico", consulta.examenFisico], ["Diagnóstico", consulta.diagnostico], ["Con código CIE-10", consulta.diagnosticos.map(({ codigo, nombre }) => `${codigo} ${nombre}`).join("\n")], ["Observaciones", consulta.observacionesClinicas], ["Notas", consulta.notas], ["Próximo control", consulta.control && [textoDia(consulta.control.dia, "d 'de' MMMM yyyy"), consulta.control.motivo].filter(Boolean).join(": ")]] as const).filter(([, texto]) => texto?.trim())
    : [];
  return (
    <Dialog open={Boolean(consulta)} onOpenChange={(open) => !open && onCerrar()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        {cita && consulta ? (
          <>
            <DialogHeader>
              <DialogTitle>Consulta del {textoDia(cita.dia, "d 'de' MMMM yyyy")}</DialogTitle>
              <DialogDescription>{cita.medico}, {cita.consultorio}</DialogDescription>
            </DialogHeader>
            {consulta.servicios.length > 0 ? (
              <ul className="divide-y rounded-lg border">
                {consulta.servicios.map((servicio) => (
                  <li key={servicio.id} className="flex justify-between gap-4 px-4 py-2.5 text-[15px]">
                    <span className="min-w-0 break-words">{servicio.nombre}{servicio.cantidad > 1 ? ` × ${servicio.cantidad}` : ""}</span>
                    <span className="shrink-0 tabular-nums"><Money value={servicio.precio * servicio.cantidad} /></span>
                  </li>
                ))}
                {consulta.descuento ? <li className="flex justify-between gap-4 px-4 py-2.5 text-[15px]"><span>Descuento</span><span className="tabular-nums">− <Money value={consulta.descuento} /></span></li> : null}
                <li className="flex justify-between gap-4 px-4 py-2.5 text-[15px] font-semibold"><span>Total</span><span className="tabular-nums"><Money value={consulta.total} /></span></li>
              </ul>
            ) : <p className="text-sm text-muted-foreground">No se anotaron servicios.</p>}
            {consulta.piezas.length > 0 ? <p className="text-[15px]"><span className="text-muted-foreground">Piezas tratadas:</span> {consulta.piezas.join(", ")}</p> : null}
            {consulta.productos.length > 0 ? <p className="text-[15px]"><span className="text-muted-foreground">Productos usados:</span> {consulta.productos.map((producto) => `${producto.nombre} × ${producto.cantidad}`).join(", ")}</p> : null}
            {notas.map(([titulo, texto]) => (
              <div key={titulo}>
                <h3 className="text-sm text-muted-foreground">{titulo}</h3>
                <p data-no-auto-translate="true" className="whitespace-pre-wrap break-words text-[15px]">{texto}</p>
              </div>
            ))}
            {puedeEditar ? <Button asChild variant="outline" className="h-11"><Link href={`/citas/${cita.id}/consulta`} prefetch={false}>Abrir consulta completa</Link></Button> : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
