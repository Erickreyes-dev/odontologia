"use client";

import Link from "next/link";
import type { PagoRecibido, PorCobrar } from "@/app/(protected)/pagos/cobros-tipos";
import { descargarRecibo, type ClinicaRecibo } from "@/app/(protected)/pagos/components/recibo";
import { METODOS_PAGO } from "@/app/(protected)/pagos/schema";
import { Money } from "@/components/tenant-currency";
import { Button } from "@/components/ui/button";
import { textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { FinanciamientoPerfil, PermisosPerfil } from "../perfil-tipos";
import { ENLACE, Lista, Seccion } from "./Seccion";

const metodoDe = (metodo: string) => METODOS_PAGO.find((opcion) => opcion.value === metodo)?.label ?? metodo;
const ESTADOS: Record<string, string> = { ACTIVO: "Activo", PAGADO: "Pagado", CANCELADO: "Cancelado", VENCIDO: "Vencido" };

export function Pagos({ pacienteId, hoy, pendiente, pagos, financiamientos, clinica, puede }: { pacienteId: string; hoy: string; pendiente: PorCobrar[]; pagos: PagoRecibido[]; financiamientos: FinanciamientoPerfil[]; clinica: ClinicaRecibo; puede: PermisosPerfil }) {
  return (
    <div className="space-y-4">
      <Seccion titulo="Por cobrar" accion={puede.verCobros && pendiente.length > 0 ? <Link href={`/pagos?pacienteId=${pacienteId}`} prefetch={false} className={ENLACE}>Cobrar</Link> : null}>
        <Lista filas={pendiente.map((fila) => ({ ...fila, id: fila.clave }))} vacio="No debe nada.">
          {(fila) => {
            const vencida = fila.tipo === "cuotas" && fila.dia < hoy;
            return (
              <>
                <div className="min-w-0 flex-1 basis-56">
                  <h3 className="break-words text-[15px] font-medium">{fila.concepto}</h3>
                  <p className={cn("text-sm", vencida ? "font-medium text-amber-800 dark:text-amber-300" : "text-muted-foreground")}>
                    {fila.tipo === "cuotas" ? `${vencida ? "Venció" : "Vence"} el ${textoDia(fila.dia, "d MMM yyyy")}` : `Desde el ${textoDia(fila.dia, "d MMM yyyy")}`}
                  </p>
                </div>
                <p className="text-[15px] font-semibold tabular-nums"><Money value={fila.saldo} /></p>
              </>
            );
          }}
        </Lista>
      </Seccion>

      {financiamientos.length > 0 ? (
        <Seccion titulo="Financiamientos" accion={puede.verCobros ? <Link href={`/pagos?ver=financiamientos&pacienteId=${pacienteId}`} prefetch={false} className={ENLACE}>Ver en Cobros</Link> : null}>
          <Lista filas={financiamientos} vacio="">
            {(financiamiento) => (
              <>
                <div className="min-w-0 flex-1 basis-56">
                  <h3 data-no-auto-translate="true" className="break-words text-[15px] font-medium">{financiamiento.nombre}</h3>
                  <p className="text-sm text-muted-foreground">
                    {financiamiento.pagadas} de {financiamiento.cuotas} cuotas pagadas{financiamiento.estado === "ACTIVO" && financiamiento.proxima ? `, próxima el ${textoDia(financiamiento.proxima, "d MMM yyyy")}` : ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[15px] font-semibold tabular-nums"><Money value={financiamiento.total} /></p>
                  <p className="text-sm text-muted-foreground">{financiamiento.estado === "ACTIVO" ? <>Faltan <Money value={financiamiento.saldo} /></> : (ESTADOS[financiamiento.estado] ?? financiamiento.estado)}</p>
                </div>
                {puede.verCobros ? <Button asChild variant="ghost"><Link href={`/pagos/financiamiento/${financiamiento.id}`} prefetch={false}>Ver cuotas</Link></Button> : null}
              </>
            )}
          </Lista>
        </Seccion>
      ) : null}

      <Seccion titulo="Pagos recibidos">
        <Lista filas={pagos} vacio="Todavía no ha pagado nada." iniciales={10}>
          {(pago) => {
            const revertido = pago.estado === "REVERTIDO";
            return (
              <>
                <div className="min-w-0 flex-1 basis-56">
                  <h3 className={cn("break-words text-[15px] font-medium", revertido && "text-muted-foreground")}>{pago.concepto}</h3>
                  <p className="break-words text-sm text-muted-foreground">{textoDia(pago.dia, "d MMM yyyy")}, {metodoDe(pago.metodo).toLowerCase()}{pago.referencia ? `, ${pago.referencia}` : ""}{pago.esAbono ? ". Abono" : ""}</p>
                </div>
                <div className="text-right">
                  <p className={cn("text-[15px] font-semibold tabular-nums", revertido && "font-medium text-muted-foreground line-through")}><Money value={pago.monto} /></p>
                  {revertido ? <p className="text-xs font-medium text-muted-foreground">Revertido</p> : null}
                </div>
                {puede.verCobros && pago.recibo ? <Button type="button" variant="ghost" onClick={() => descargarRecibo(pago.id, clinica)}>Recibo</Button> : null}
              </>
            );
          }}
        </Lista>
      </Seccion>
    </div>
  );
}
