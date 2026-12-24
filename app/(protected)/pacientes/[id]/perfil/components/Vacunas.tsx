"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { agregarVacuna, eliminarVacuna } from "@/app/(protected)/pacientes/vacunas-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { edadTexto, textoDia } from "@/lib/fecha-clinica";
import { DOSIS, VACUNAS, vacunaSchema, type VacunaGuardada } from "@/lib/vacunas";
import { Lista, Seccion } from "./Seccion";

type Props = { pacienteId: string; nacimiento: string | null; hoy: string; vacunas: VacunaGuardada[]; puedeAgregar: boolean; puedeBorrar: boolean };

export function Vacunas({ pacienteId, nacimiento, hoy, vacunas, puedeAgregar, puedeBorrar }: Props) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  const guardar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const campos = new FormData(evento.currentTarget);
    const revisada = vacunaSchema.safeParse({ pacienteId, ...Object.fromEntries(["nombre", "dosis", "dia", "lote"].map((campo) => [campo, String(campos.get(campo) ?? "")])) });
    if (!revisada.success) return setError(revisada.error.issues[0].message);
    setError("");
    setOcupado(true);
    try {
      const resultado = await agregarVacuna(revisada.data);
      if (!resultado.success) return setError(resultado.error);
      toast.success("Vacuna guardada");
      setAbierto(false);
      router.refresh();
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };

  const eliminar = async (vacuna: VacunaGuardada) => {
    if (!window.confirm(`¿Eliminar ${vacuna.nombre} del ${textoDia(vacuna.dia, "d MMM yyyy")}? No se puede recuperar.`)) return;
    setOcupado(true);
    try {
      const resultado = await eliminarVacuna(vacuna.id);
      if (!resultado.success) return void toast.error(resultado.error);
      toast.success("Vacuna eliminada");
      router.refresh();
    } catch {
      toast.error("No se pudo eliminar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Seccion titulo="Vacunas" accion={puedeAgregar ? <Button type="button" variant="outline" onClick={() => { setError(""); setAbierto(true); }}>Agregar vacuna</Button> : null}>
      <Lista filas={vacunas} vacio="No tiene vacunas anotadas.">
        {(vacuna) => (
          <>
            <div data-no-auto-translate="true" className="min-w-0 flex-1 basis-56">
              <p className="break-words text-[15px] font-medium">{vacuna.nombre}</p>
              <p className="text-sm text-muted-foreground">{[vacuna.dosis, vacuna.lote && `lote ${vacuna.lote}`].filter(Boolean).join(", ")}</p>
            </div>
            <p className="text-sm">
              {textoDia(vacuna.dia, "d MMM yyyy")}
              {nacimiento && vacuna.dia >= nacimiento ? <span className="block text-muted-foreground">A los {edadTexto(nacimiento, vacuna.dia)}</span> : null}
            </p>
            {puedeBorrar ? <Button type="button" variant="ghost" disabled={ocupado} aria-label={`Eliminar ${vacuna.nombre} del ${textoDia(vacuna.dia, "d MMM yyyy")}`} onClick={() => eliminar(vacuna)}>Eliminar</Button> : null}
          </>
        )}
      </Lista>
      <Dialog open={abierto} onOpenChange={(abrirlo) => !ocupado && setAbierto(abrirlo)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
          <form onSubmit={guardar} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>Agregar vacuna</DialogTitle>
              <DialogDescription>Sirve para las que se ponen aquí y para copiar las de su carné.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="vacuna-nombre">Vacuna</Label>
              <Input id="vacuna-nombre" name="nombre" list="vacunas-lista" maxLength={120} autoComplete="off" className="h-11" disabled={ocupado} />
              <datalist id="vacunas-lista">{VACUNAS.map((nombre) => <option key={nombre} value={nombre} />)}</datalist>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="vacuna-dosis">Dosis</Label>
                <Input id="vacuna-dosis" name="dosis" list="vacunas-dosis" maxLength={60} autoComplete="off" className="h-11" disabled={ocupado} />
                <datalist id="vacunas-dosis">{DOSIS.map((nombre) => <option key={nombre} value={nombre} />)}</datalist>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vacuna-dia">Día en que se puso</Label>
                <Input id="vacuna-dia" name="dia" type="date" min={nacimiento ?? undefined} max={hoy} defaultValue={hoy} className="h-11" disabled={ocupado} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vacuna-lote">Lote (si lo tienes)</Label>
              <Input id="vacuna-lote" name="lote" maxLength={60} autoComplete="off" className="h-11" disabled={ocupado} />
            </div>
            {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
            <Button type="submit" variant="brand" className="h-11 w-full" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </Seccion>
  );
}
