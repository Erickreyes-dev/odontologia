"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Money } from "@/components/tenant-currency";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useWhatsappWeb } from "@/components/whatsapp-web";
import { diasEntre, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { revertPago, sendPagoEmail, sendPagoWhatsapp, updatePagoFecha } from "../actions";
import type { PaginaPagos, PagoRecibido } from "../cobros-tipos";
import { METODOS_PAGO } from "../schema";
import { descargarRecibo, type ClinicaRecibo } from "./recibo";

const metodoDe = (metodo: string) => METODOS_PAGO.find((opcion) => opcion.value === metodo)?.label ?? metodo;

export function PagosRecibidos({
  datos,
  hoy,
  clinica,
  puedeEditar,
  onPagina,
}: {
  datos: PaginaPagos;
  hoy: string;
  clinica: ClinicaRecibo;
  puedeEditar: boolean;
  onPagina: (pagina: number) => void;
}) {
  const router = useRouter();
  const { abrirWhatsapp, apiConectada } = useWhatsappWeb();
  const [revertir, setRevertir] = useState<PagoRecibido | null>(null);
  const [conFecha, setConFecha] = useState<PagoRecibido | null>(null);
  const [fecha, setFecha] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const hacer = async (accion: () => Promise<{ success: true; warning?: string } | { success: false; error: string }>, exito: string) => {
    setOcupado(true);
    try {
      const resultado = await accion();
      if (!resultado.success) {
        toast.error(resultado.error);
        return false;
      }
      toast.success(resultado.warning || exito);
      router.refresh();
      return true;
    } catch {
      toast.error("No se pudo completar. Revisa tu conexión e intenta de nuevo.");
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const cuando = (dia: string) => {
    const dias = diasEntre(dia, hoy);
    return dias === 0 ? "Hoy" : dias === 1 ? "Ayer" : textoDia(dia, dia.slice(0, 4) === hoy.slice(0, 4) ? "d 'de' MMMM" : "d MMM yyyy");
  };

  return (
    <>
      <div className="overflow-hidden rounded-xl border bg-background">
        {datos.pagos.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">No hay pagos que mostrar.</p>
        ) : (
          <ul className="divide-y">
            {datos.pagos.map((pago) => {
              const revertido = pago.estado === "REVERTIDO";
              return (
                <li key={pago.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 px-4 py-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_7.5rem_auto]">
                  <div className="min-w-0">
                    <h3 data-no-auto-translate="true" className={cn("truncate text-[15px] font-semibold", revertido && "font-medium text-muted-foreground")}>{pago.paciente}</h3>
                    <p className="truncate text-sm text-muted-foreground">{pago.concepto}</p>
                    <p className="text-sm text-muted-foreground md:hidden">{cuando(pago.dia)}, {metodoDe(pago.metodo)}</p>
                  </div>
                  <p className="hidden text-sm md:block">{cuando(pago.dia)}</p>
                  <div className="hidden min-w-0 text-sm md:block">
                    <p>{metodoDe(pago.metodo)}</p>
                    {pago.referencia ? <p className="truncate text-muted-foreground">{pago.referencia}</p> : null}
                  </div>
                  <div className="text-right">
                    <p className={cn("text-[15px] font-semibold tabular-nums", revertido && "font-medium text-muted-foreground line-through")}><Money value={pago.monto} /></p>
                    {revertido ? <p className="text-xs font-medium text-muted-foreground">Revertido</p> : pago.esAbono ? <p className="text-xs font-medium text-amber-800 dark:text-amber-300">Abono</p> : null}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="ghost" size="icon" className="-mr-2" disabled={ocupado} aria-label={`Más opciones del pago de ${pago.paciente}`}>
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => descargarRecibo(pago.id, clinica)}>Descargar recibo</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => abrirWhatsapp("pago", pago.id)}>Enviar por WhatsApp</DropdownMenuItem>
                      {apiConectada ? (
                        <DropdownMenuItem onSelect={() => hacer(() => sendPagoWhatsapp(pago.id), "Comprobante enviado por WhatsApp")}>Enviar por WhatsApp automático</DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem onSelect={() => hacer(() => sendPagoEmail(pago.id), "Comprobante enviado por correo")}>Enviar por correo</DropdownMenuItem>
                      {puedeEditar ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() => {
                              setFecha(pago.dia);
                              setTimeout(() => setConFecha(pago));
                            }}
                          >
                            Cambiar fecha
                          </DropdownMenuItem>
                          {pago.estado === "REGISTRADO" ? (
                            <DropdownMenuItem className="text-red-700 focus:text-red-700 dark:text-red-400 dark:focus:text-red-400" onSelect={() => setTimeout(() => setRevertir(pago))}>
                              Revertir pago
                            </DropdownMenuItem>
                          ) : null}
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p>{datos.total === 1 ? "1 pago" : `${datos.total} pagos`}</p>
        {datos.paginas > 1 ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={datos.pagina <= 1} onClick={() => onPagina(datos.pagina - 1)}>Anterior</Button>
            <span className="tabular-nums">Página {datos.pagina} de {datos.paginas}</span>
            <Button variant="outline" size="sm" disabled={datos.pagina >= datos.paginas} onClick={() => onPagina(datos.pagina + 1)}>Siguiente</Button>
          </div>
        ) : null}
      </div>

      <Dialog open={conFecha !== null} onOpenChange={(open) => !open && setConFecha(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Cambiar fecha del pago</DialogTitle>
            <DialogDescription>También cambia la fecha del recibo.</DialogDescription>
          </DialogHeader>
          <Input type="date" aria-label="Fecha del pago" value={fecha} onChange={(event) => setFecha(event.target.value)} className="h-11" />
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setConFecha(null)}>Cancelar</Button>
            <Button
              type="button"
              variant="brand"
              disabled={!fecha || ocupado}
              onClick={async () => {
                if (conFecha && (await hacer(() => updatePagoFecha({ pagoId: conFecha.id, fechaPago: new Date(`${fecha}T12:00:00`) }), "Fecha cambiada"))) setConFecha(null);
              }}
            >
              Guardar fecha
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={revertir !== null} onOpenChange={(open) => !open && setRevertir(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Revertir el pago de {revertir?.paciente}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se quitan <Money value={revertir?.monto ?? 0} /> de tus ingresos. La deuda vuelve a Por cobrar, salvo que la orden esté anulada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={ocupado}>No revertir</AlertDialogCancel>
            <AlertDialogAction
              disabled={ocupado}
              className="bg-red-700 text-white hover:bg-red-800"
              onClick={async (event) => {
                event.preventDefault();
                if (revertir && (await hacer(() => revertPago(revertir.id), "Pago revertido"))) setRevertir(null);
              }}
            >
              {ocupado ? "Revirtiendo…" : "Revertir pago"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
