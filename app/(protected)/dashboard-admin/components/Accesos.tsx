"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { crearAdministradorDelSitio, devolverAccesoDelSitio, quitarAccesoDelSitio } from "../actions";
import { ClaveNueva } from "./ClaveNueva";

type Acceso = {
  id: string;
  usuario: string;
  correo: string | null;
  activo: boolean;
  sinEstrenar: boolean;
  clinica: string;
  vale: boolean;
  soloVer: boolean;
  soyYo: boolean;
};

const SIN_CONEXION = "No se pudo completar. Revisa tu conexión e intenta de nuevo.";

export function Accesos({ accesos }: { accesos: Acceso[] }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [creada, setCreada] = useState<{ usuario: string; clave: string; url: string } | null>(null);
  const [quitar, setQuitar] = useState<Acceso | null>(null);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const propios = accesos.filter((acceso) => acceso.vale);
  const ajenos = accesos.filter((acceso) => !acceso.vale);

  const crear = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const campos = new FormData(event.currentTarget);
    setError("");
    setOcupado(true);
    try {
      const resultado = await crearAdministradorDelSitio({ usuario: String(campos.get("usuario") ?? ""), correo: String(campos.get("correo") ?? "") });
      if (!resultado.success) return setError(resultado.error);
      setCreada(resultado);
      router.refresh();
    } catch {
      setError(SIN_CONEXION);
    } finally {
      setOcupado(false);
    }
  };

  const cambiar = async (accion: () => Promise<{ success: true } | { success: false; error: string }>, exito: string) => {
    setOcupado(true);
    try {
      const resultado = await accion();
      if (!resultado.success) return void toast.error(resultado.error);
      toast.success(exito);
      setQuitar(null);
      router.refresh();
    } catch {
      toast.error(SIN_CONEXION);
    } finally {
      setOcupado(false);
    }
  };

  const fila = (acceso: Acceso) => (
    <li key={acceso.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p data-no-auto-translate="true" className={cn("truncate text-[15px] font-semibold", !acceso.activo && "font-medium text-muted-foreground")}>
          {acceso.usuario}
          {acceso.soyYo ? <span className="ml-2 text-sm font-normal text-muted-foreground">Tú</span> : null}
        </p>
        <p data-no-auto-translate="true" className="truncate text-sm text-muted-foreground">
          {[acceso.correo ?? "Sin correo", acceso.vale ? null : acceso.clinica].filter(Boolean).join(", ")}
        </p>
      </div>
      <p className="text-sm text-muted-foreground">
        {!acceso.activo ? "Desactivada" : !acceso.vale ? "Sin efecto" : acceso.soloVer ? "Solo puede ver" : acceso.sinEstrenar ? "Aún no ha entrado" : "Control total"}
      </p>
      {acceso.soyYo ? null : acceso.vale && !acceso.activo ? (
        <Button type="button" variant="outline" className="h-10" disabled={ocupado} onClick={() => cambiar(() => devolverAccesoDelSitio(acceso.id), "Cuenta reactivada")}>Reactivar</Button>
      ) : (
        <Button type="button" variant="outline" className="h-10" disabled={ocupado} onClick={() => setQuitar(acceso)}>Quitar acceso</Button>
      )}
    </li>
  );

  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">Accesos</h1>
          <p className="mt-1 text-sm text-muted-foreground">Cuentas que pueden administrar todas las clínicas. Mantén solo las necesarias.</p>
        </div>
        <Button
          type="button"
          variant="brand"
          className="h-10"
          onClick={() => {
            setCreada(null);
            setError("");
            setAbierto(true);
          }}
        >
          <Plus aria-hidden />
          Agregar administrador
        </Button>
      </header>

      <ul className="mt-4 divide-y overflow-hidden rounded-xl border bg-background">{propios.map(fila)}</ul>

      {ajenos.length ? (
        <section className="mt-6">
          <h2 className="font-[family-name:var(--font-landing)] text-lg font-semibold tracking-tight">De otras clínicas</h2>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">Su rol tiene permisos del sitio que no le corresponden. El sistema ya los ignora; al quitarlos, siguen trabajando en su clínica igual que siempre.</p>
          <ul className="mt-3 divide-y overflow-hidden rounded-xl border bg-background">{ajenos.map(fila)}</ul>
        </section>
      ) : null}

      <Dialog open={abierto} onOpenChange={(open) => !ocupado && setAbierto(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-[family-name:var(--font-landing)] text-xl">{creada ? "Cuenta creada" : "Agregar administrador"}</DialogTitle>
            <DialogDescription>{creada ? "Entrega estos datos a esa persona." : "Podrá ver, cambiar y eliminar cualquier clínica del sitio."}</DialogDescription>
          </DialogHeader>
          {creada ? (
            <ClaveNueva {...creada} />
          ) : (
            <form onSubmit={crear} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="acceso-usuario">Usuario</Label>
                <Input id="acceso-usuario" name="usuario" className="h-11" autoComplete="off" autoCapitalize="none" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acceso-correo">Correo</Label>
                <Input id="acceso-correo" name="correo" type="email" className="h-11" autoComplete="off" />
              </div>
              {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
              <Button type="submit" variant="brand" className="h-11 w-full" disabled={ocupado}>{ocupado ? "Creando…" : "Crear cuenta"}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={quitar !== null} onOpenChange={(open) => !open && !ocupado && setQuitar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Quitar el acceso de {quitar?.usuario}?</AlertDialogTitle>
            <AlertDialogDescription>
              {quitar?.vale
                ? "Su cuenta queda desactivada y su sesión se cierra en unos segundos. Puedes reactivarla después."
                : `Se quitan los permisos del sitio a su rol en ${quitar?.clinica}, y a las demás personas con ese mismo rol. Seguirán entrando a su clínica.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={ocupado}>Cancelar</AlertDialogCancel>
            <Button type="button" className="h-11 bg-red-700 text-white hover:bg-red-800" disabled={ocupado} onClick={() => quitar && cambiar(() => quitarAccesoDelSitio(quitar.id), "Acceso quitado")}>{ocupado ? "Quitando…" : "Quitar acceso"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
