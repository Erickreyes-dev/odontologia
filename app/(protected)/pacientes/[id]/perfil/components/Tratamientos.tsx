"use client";

import Link from "next/link";
import type { Cotizacion } from "@/app/(protected)/cotizaciones/schema";
import { ESTADOS_COTIZACION } from "@/app/(protected)/cotizaciones/schema";
import { toast } from "sonner";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { useTenantCurrency } from "@/hooks/use-tenant-currency";
import { textoDia } from "@/lib/fecha-clinica";
import type { ClinicaRecibo } from "@/app/(protected)/pagos/components/recibo";
import type { Paciente } from "../../../schema";
import type { PermisosPerfil, PlanPerfil } from "../perfil-tipos";
import { ENLACE, Lista, Seccion } from "./Seccion";

export type CotizacionPerfil = Cotizacion & { dia: string };

const ESTADOS_PLAN: Record<string, string> = { ACTIVO: "En curso", PAUSADO: "En pausa", COMPLETADO: "Terminado", CANCELADO: "Cancelado" };

export function Tratamientos({ paciente, planes, cotizaciones, clinica, puede }: { paciente: Paciente & { id: string }; planes: PlanPerfil[]; cotizaciones: CotizacionPerfil[]; clinica: ClinicaRecibo; puede: PermisosPerfil }) {
  const moneda = useTenantCurrency();
  const descargar = async (cotizacion: CotizacionPerfil) => {
    try {
      const { generateCotizacionPDF } = await import("@/lib/pdf/cotizacion-pdf");
      generateCotizacionPDF(cotizacion, paciente, { nombre: clinica.nombre, correo: clinica.correo ?? undefined, telefono: clinica.telefono ?? undefined }, moneda);
    } catch {
      toast.error("No se pudo crear el PDF. Intenta de nuevo.");
    }
  };

  return (
    <div className="space-y-4">
      <Seccion titulo="Planes de tratamiento" accion={puede.crearPlanes ? <Link href={`/planes-tratamiento/create?pacienteId=${paciente.id}`} prefetch={false} className={ENLACE}>Nuevo plan</Link> : null}>
        <Lista filas={planes.map((plan) => ({ ...plan, avance: plan.pasos ? Math.round((plan.hechos / plan.pasos) * 100) : 0 }))} vacio="No tiene planes de tratamiento.">
          {(plan) => (
            <>
              <div className="min-w-0 flex-1 basis-56">
                <h3 data-no-auto-translate="true" className="break-words text-[15px] font-semibold">{plan.nombre}</h3>
                <p className="text-sm text-muted-foreground">Desde el {textoDia(plan.inicio, "d MMM yyyy")}{plan.medico ? `, ${plan.medico}` : ""}</p>
              </div>
              <div className="w-44">
                <p className="text-sm">{ESTADOS_PLAN[plan.estado] ?? plan.estado}, {plan.hechos} de {plan.pasos} pasos</p>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden><div className="h-full rounded-full bg-cyan-700 dark:bg-cyan-500" style={{ width: `${plan.avance}%` }} /></div>
              </div>
              <div className="flex gap-1">
                {puede.verPlanes ? <Button asChild variant="ghost"><Link href={`/planes-tratamiento/${plan.id}`} prefetch={false}>Ver plan</Link></Button> : null}
                {puede.editarPlanes && plan.estado === "ACTIVO" ? <Button asChild variant="ghost"><Link href={`/planes-tratamiento/${plan.id}/edit`} prefetch={false}>Editar</Link></Button> : null}
              </div>
            </>
          )}
        </Lista>
      </Seccion>

      <Seccion titulo="Cotizaciones" accion={puede.crearCotizaciones ? <Link href={`/cotizaciones/create?pacienteId=${paciente.id}`} prefetch={false} className={ENLACE}>Nueva cotización</Link> : null}>
        <Lista filas={cotizaciones.map((cotizacion) => ({ ...cotizacion, id: cotizacion.id ?? "" }))} vacio="No tiene cotizaciones.">
          {(cotizacion) => (
            <>
              <div className="min-w-0 flex-1 basis-56">
                <h3 className="break-words text-[15px] font-medium">{cotizacion.detalles?.map((detalle) => detalle.servicioNombre).join(", ") || "Sin servicios"}</h3>
                <p className="text-sm text-muted-foreground">{textoDia(cotizacion.dia, "d MMM yyyy")}, {(ESTADOS_COTIZACION.find((estado) => estado.value === cotizacion.estado)?.label ?? cotizacion.estado).toLowerCase()}</p>
              </div>
              <p className="text-[15px] font-semibold tabular-nums"><Money value={cotizacion.total} /></p>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" onClick={() => descargar(cotizacion)}>Descargar</Button>
                {puede.editarCotizaciones ? <Button asChild variant="ghost"><Link href={`/cotizaciones/${cotizacion.id}/edit`} prefetch={false}>Editar</Link></Button> : null}
              </div>
            </>
          )}
        </Lista>
      </Seccion>
    </div>
  );
}
