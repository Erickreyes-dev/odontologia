"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cambiarEstadoClinica, eliminarClinica } from "../actions";

type Clinica = { id: string; nombre: string; activa: boolean; usuarios: number; pacientes: number; citas: number; pagos: number };

const cantidad = (total: number, uno: string, varios: string) => `${total.toLocaleString("en-US")} ${total === 1 ? uno : varios}`;

export function ZonaRiesgo({ clinica }: { clinica: Clinica }) {
  const router = useRouter();
  const [dialogo, setDialogo] = useState<"desactivar" | "eliminar" | null>(null);
  const [nombre, setNombre] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const hacer = async (accion: () => Promise<{ success: true; aviso?: string } | { success: false; error: string }>, exito: string, alTerminar: () => void) => {
    setOcupado(true);
    try {
      const resultado = await accion();
      if (!resultado.success) return void toast.error(resultado.error);
      if (resultado.aviso) toast.warning(resultado.aviso);
      else toast.success(exito);
      setDialogo(null);
      alTerminar();
    } catch {
      toast.error("No se pudo completar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };

  const cambiar = (activa: boolean) => hacer(() => cambiarEstadoClinica(clinica.id, activa), activa ? "Clínica activada" : "Clínica desactivada", () => router.refresh());

  return (
    <>
      {clinica.activa ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-prose text-sm text-muted-foreground">Al desactivarla, nadie de su equipo podrá entrar. Sus datos se conservan y puedes activarla de nuevo.</p>
          <Button type="button" variant="outline" className="h-11" onClick={() => setDialogo("desactivar")}>Desactivar clínica</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-prose text-sm text-muted-foreground">Está desactivada: su equipo no puede entrar y sus datos se conservan.</p>
            <Button type="button" variant="brand" className="h-11" disabled={ocupado} onClick={() => cambiar(true)}>Activar clínica</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="max-w-prose text-sm text-muted-foreground">Eliminarla borra todos sus datos para siempre.</p>
            <Button
              type="button"
              variant="outline"
              className="h-11 border-red-300 text-red-700 hover:bg-red-50 hover:text-red-800 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
              onClick={() => {
                setNombre("");
                setDialogo("eliminar");
              }}
            >
              Eliminar clínica
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={dialogo !== null} onOpenChange={(open) => !open && !ocupado && setDialogo(null)}>
        <AlertDialogContent>
          {dialogo === "eliminar" ? (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void hacer(() => eliminarClinica(clinica.id, nombre), "Clínica eliminada", () => router.push("/tenants"));
              }}
            >
              <AlertDialogHeader>
                <AlertDialogTitle>¿Eliminar {clinica.nombre}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Se borran {cantidad(clinica.pacientes, "paciente", "pacientes")}, {cantidad(clinica.citas, "cita", "citas")}, {cantidad(clinica.pagos, "pago", "pagos")}, sus usuarios y sus archivos. No se puede deshacer.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="confirmar-nombre">Escribe <span data-no-auto-translate="true" className="font-semibold">{clinica.nombre}</span> para confirmar</Label>
                <Input id="confirmar-nombre" className="h-11" value={nombre} onChange={(event) => setNombre(event.target.value)} autoComplete="off" />
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel type="button" className="h-11" disabled={ocupado}>Cancelar</AlertDialogCancel>
                <Button type="submit" className="h-11 bg-red-700 text-white hover:bg-red-800" disabled={ocupado || nombre.trim() !== clinica.nombre.trim()}>{ocupado ? "Eliminando…" : "Eliminar para siempre"}</Button>
              </AlertDialogFooter>
            </form>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Desactivar {clinica.nombre}?</AlertDialogTitle>
                <AlertDialogDescription>{clinica.usuarios === 1 ? "Su único usuario perderá" : `Sus ${clinica.usuarios} usuarios perderán`} el acceso en unos segundos, aunque estén trabajando ahora. No se borra nada.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="h-11" disabled={ocupado}>Cancelar</AlertDialogCancel>
                <Button type="button" className="h-11 bg-red-700 text-white hover:bg-red-800" disabled={ocupado} onClick={() => cambiar(false)}>{ocupado ? "Desactivando…" : "Desactivar"}</Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
