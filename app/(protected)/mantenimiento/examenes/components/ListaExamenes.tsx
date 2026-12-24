"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { cambiarExamen } from "@/app/(protected)/examenes/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { claveExamen, examenClinicaSchema, GRUPOS, porGrupo, simple } from "@/lib/examenes";
import type { ExamenLista } from "@/lib/examenes-datos";

export function ListaExamenes({ inicial }: { inicial: ExamenLista[] }) {
  const [lista, setLista] = useState(inicial);
  const [guardando, setGuardando] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState("");

  /** Guarda el cambio de un examen y, si sale bien, actualiza la lista. */
  const guardar = async (examen: ExamenLista, visible: boolean) => {
    const clave = claveExamen(examen);
    setGuardando((antes) => new Set(antes).add(clave));
    try {
      const resultado = await cambiarExamen({ grupo: examen.grupo, nombre: examen.nombre }, visible);
      if (!resultado.success) return void toast.error(resultado.error);
      setLista((antes) => {
        if (examen.propio) return visible ? [...antes, examen] : antes.filter((fila) => claveExamen(fila) !== clave);
        return antes.map((fila) => (claveExamen(fila) === clave ? { ...fila, oculto: !visible } : fila));
      });
      return true;
    } catch {
      toast.error("No se pudo guardar el cambio. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setGuardando((antes) => new Set([...antes].filter((otra) => otra !== clave)));
    }
  };

  const agregar = async (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const revisado = examenClinicaSchema.safeParse(Object.fromEntries(new FormData(formulario)));
    if (!revisado.success) return setError(revisado.error.issues[0].message);
    const repetido = lista.find((examen) => simple(examen.nombre) === simple(revisado.data.nombre));
    if (repetido) return setError(`Ya está en ${repetido.grupo}${repetido.oculto ? ", sin marcar" : ""}.`);
    setError("");
    if (await guardar({ ...revisado.data, propio: true, oculto: false }, true)) {
      toast.success("Examen agregado");
      formulario.reset();
    }
  };

  return (
    <>
      <form onSubmit={agregar} noValidate className="mt-6 rounded-xl border bg-background p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <Label htmlFor="examen-nombre">Agregar un examen</Label>
            <Input id="examen-nombre" name="nombre" className="mt-1.5 h-11" maxLength={120} autoComplete="off" onChange={() => setError("")} />
          </div>
          <div className="basis-56">
            <Label htmlFor="examen-grupo">Grupo</Label>
            <div className="mt-1.5"><NativeSelect id="examen-grupo" name="grupo">{GRUPOS.map((grupo) => <option key={grupo}>{grupo}</option>)}</NativeSelect></div>
          </div>
          <Button type="submit" variant="brand" className="h-11" disabled={guardando.size > 0}>Agregar</Button>
        </div>
        {error ? <p role="alert" className="mt-2 text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
      </form>

      <div className="mt-6 gap-x-8 sm:columns-2 lg:columns-3">
        {porGrupo(lista).map(([grupo, examenes]) => (
          <fieldset key={grupo} className="mb-6 break-inside-avoid">
            <legend className="w-full border-b pb-1 text-sm font-semibold">{grupo}</legend>
            {examenes.map((examen) => {
              const clave = claveExamen(examen);
              const ocupado = guardando.has(clave);
              if (examen.propio)
                return (
                  <div key={clave} className="flex min-h-9 items-center gap-2 px-1 text-[15px]">
                    <span data-no-auto-translate="true" className="min-w-0 flex-1 break-words">{examen.nombre}</span>
                    <Button type="button" variant="ghost" size="icon" className="size-8" disabled={ocupado} aria-label={`Quitar ${examen.nombre}`} onClick={() => guardar(examen, false)}><X aria-hidden /></Button>
                  </div>
                );
              return (
                <label key={clave} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded px-1 py-1 text-[15px] leading-snug hover:bg-accent">
                  <input type="checkbox" className="size-4 shrink-0 accent-cyan-700" checked={!examen.oculto} disabled={ocupado} onChange={(evento) => guardar(examen, evento.target.checked)} />
                  <span className={examen.oculto ? "text-muted-foreground" : undefined}>{examen.nombre}</span>
                </label>
              );
            })}
          </fieldset>
        ))}
      </div>
    </>
  );
}
