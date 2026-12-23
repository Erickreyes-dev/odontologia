"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { anularOrdenCobro } from "@/app/(protected)/ordenes-cobro/actions";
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useWhatsappWeb } from "@/components/whatsapp-web";
import { diasEntre, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import type { OrdenAnulada, PermisosCobros, PorCobrar } from "../cobros-tipos";

function Antiguedad({ fila, hoy }: { fila: PorCobrar; hoy: string }) {
  const dias = diasEntre(fila.dia, hoy);
  const cuota = fila.tipo === "cuotas";
  const texto =
    dias < 0
      ? `Vence el ${textoDia(fila.dia, "d 'de' MMMM")}`
      : dias === 0
        ? cuota ? "Vence hoy" : "Hoy"
        : dias === 1
          ? cuota ? "Venció ayer" : "Ayer"
          : `${cuota ? "Venció hace" : "Hace"} ${dias} días`;
  // Una cuota vencida llama la atención desde el primer día; una orden, desde el segundo.
  const atrasada = dias > (cuota ? 0 : 1);
  return (
    <span className={cn("inline-block text-[13px]", atrasada ? "rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200" : "text-muted-foreground")}>
      {texto}
    </span>
  );
}

export function ListaPorCobrar({
  filas,
  anuladas,
  hoy,
  elegida,
  permisos,
  vacio,
  onCobrar,
  onAnulada,
}: {
  filas: PorCobrar[];
  anuladas: OrdenAnulada[];
  hoy: string;
  elegida: string | null;
  permisos: PermisosCobros;
  vacio: string;
  onCobrar: (fila: PorCobrar) => void;
  onAnulada: (fila: PorCobrar) => void;
}) {
  const router = useRouter();
  const { abrirWhatsapp } = useWhatsappWeb();
  const [anular, setAnular] = useState<PorCobrar | null>(null);
  const [anulando, setAnulando] = useState(false);
  const [verAnuladas, setVerAnuladas] = useState(false);

  const confirmarAnular = async () => {
    if (!anular) return;
    setAnulando(true);
    try {
      const resultado = await anularOrdenCobro(anular.id);
      if (!resultado.success) {
        toast.error(resultado.error);
        return;
      }
      toast.success("Orden anulada");
      onAnulada(anular);
      setAnular(null);
      router.refresh();
    } catch {
      toast.error("No se pudo anular. Intenta de nuevo.");
    } finally {
      setAnulando(false);
    }
  };

  return (
    <>
      <div className="overflow-hidden rounded-xl border bg-background">
        {filas.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">{vacio}</p>
        ) : (
          <ul className="divide-y">
            {filas.map((fila) => {
              const activa = fila.clave === elegida;
              return (
                <li
                  key={fila.clave}
                  className={cn(
                    "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_7.5rem_5.5rem_auto]",
                    activa && "bg-cyan-50 dark:bg-cyan-950/50",
                  )}
                >
                  <div className="min-w-0">
                    <h3 data-no-auto-translate="true" className="truncate text-[15px] font-semibold">{fila.paciente}</h3>
                    <p className="truncate text-sm text-muted-foreground">{fila.concepto}</p>
                  </div>
                  <div className="col-start-1 row-start-2 md:col-start-auto md:row-start-auto">
                    <Antiguedad fila={fila} hoy={hoy} />
                  </div>
                  <div className="col-span-2 text-right md:col-span-1">
                    <p className="text-[15px] font-semibold tabular-nums"><Money value={fila.saldo} /></p>
                    {fila.tipo === "orden" && fila.abonado > 0 ? (
                      <p className="text-xs text-muted-foreground">de <Money value={fila.monto} /></p>
                    ) : null}
                  </div>
                  {permisos.cobrar ? (
                    <Button type="button" variant={activa ? "brand" : "outline"} className="col-start-2 row-start-2 md:col-start-auto md:row-start-auto" aria-label={`Cobrar a ${fila.paciente}`} onClick={() => onCobrar(fila)}>
                      Cobrar
                    </Button>
                  ) : <span className="hidden md:block" />}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="ghost" size="icon" className="col-start-3 row-start-2 -mr-2 md:col-start-auto md:row-start-auto" aria-label={`Más opciones de ${fila.paciente}`}>
                        <MoreHorizontal aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      {fila.tipo === "orden" ? (
                        <DropdownMenuItem onSelect={() => abrirWhatsapp("orden_cobro", fila.id)}>Recordarle por WhatsApp</DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem asChild>
                        <Link href={`/pacientes/${fila.pacienteId}/perfil`} prefetch={false}>Ver ficha del paciente</Link>
                      </DropdownMenuItem>
                      {fila.tipo === "cuotas" || fila.financiamientoId ? (
                        <DropdownMenuItem asChild>
                          <Link href={`/pagos/financiamiento/${fila.tipo === "cuotas" ? fila.id : fila.financiamientoId}`} prefetch={false}>Ver financiamiento</Link>
                        </DropdownMenuItem>
                      ) : null}
                      {fila.tipo === "orden" && permisos.editar ? (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-700 focus:text-red-700 dark:text-red-400 dark:focus:text-red-400" onSelect={() => setTimeout(() => setAnular(fila))}>
                            Anular orden
                          </DropdownMenuItem>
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

      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <p>{filas.length > 0 ? "Lo más antiguo aparece primero. Al cobrar, la fila pasa a Pagos recibidos." : null}</p>
        {anuladas.length > 0 ? (
          <button type="button" aria-expanded={verAnuladas} onClick={() => setVerAnuladas(!verAnuladas)} className="font-medium text-cyan-800 hover:underline dark:text-cyan-300">
            {verAnuladas ? "Ocultar órdenes anuladas" : `Ver órdenes anuladas (${anuladas.length})`}
          </button>
        ) : null}
      </div>
      {verAnuladas ? (
        <ul className="mt-2 divide-y rounded-xl border bg-background text-sm text-muted-foreground">
          {anuladas.map((orden) => (
            <li key={orden.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <span className="min-w-0 truncate"><span data-no-auto-translate="true" className="font-medium">{orden.paciente}</span>, {orden.concepto}</span>
              <span className="shrink-0 tabular-nums">{textoDia(orden.dia, "d MMM yyyy")}, <s><Money value={orden.monto} /></s></span>
            </li>
          ))}
        </ul>
      ) : null}

      <AlertDialog open={anular !== null} onOpenChange={(open) => !open && setAnular(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Anular la orden de {anular?.paciente}?</AlertDialogTitle>
            <AlertDialogDescription>
              {anular?.concepto} por <Money value={anular?.saldo ?? 0} /> dejará de aparecer como deuda y no se puede reactivar.
              {anular?.tipo === "orden" && anular.abonado > 0 ? (
                <> El abono de <Money value={anular.abonado} /> sigue en Pagos recibidos: si se devuelve, reviértelo ahí.</>
              ) : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={anulando}>No anular</AlertDialogCancel>
            <AlertDialogAction
              disabled={anulando}
              className="bg-red-700 text-white hover:bg-red-800"
              onClick={(event) => {
                event.preventDefault();
                void confirmarAnular();
              }}
            >
              {anulando ? "Anulando…" : "Anular orden"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
