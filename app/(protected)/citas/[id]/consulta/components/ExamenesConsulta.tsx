"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { Plus, Search, X } from "lucide-react";
import { toast } from "sonner";
import { crearOrdenExamen } from "@/app/(protected)/examenes/actions";
import { descargarOrden, FilaOrdenExamen } from "@/components/examenes";
import type { PacienteReceta } from "@/components/recetas";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { claveExamen, cuantosExamenes, ordenExamenSchema, OTRO_ESTUDIO, OTRO_EXAMEN, PAQUETES, porGrupo, simple, sugerirIndicaciones, type Examen, type OrdenExamenGuardada } from "@/lib/examenes";
import type { Membrete } from "@/lib/recetas-datos";

export type DatosExamenes = {
  ordenes: OrdenExamenGuardada[];
  /** Los exámenes que esta clínica tiene a la vista. */
  lista: Examen[];
  /** Puede guardar archivos de pacientes. */
  puedeSubir: boolean;
};

type Props = DatosExamenes & { citaId: string; medico: string; diagnostico: string; paciente: PacienteReceta; clinica: Membrete; puedeCrear: boolean; puedeAnular: boolean };

export function ExamenesConsulta({ citaId, medico, diagnostico, puedeCrear, puedeAnular, puedeSubir, ordenes: iniciales, lista, paciente, clinica }: Props) {
  const id = useId();
  const [ordenes, setOrdenes] = useState(iniciales);
  const [abierto, setAbierto] = useState(false);
  const [marcados, setMarcados] = useState<Examen[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [otro, setOtro] = useState("");
  const [motivo, setMotivo] = useState("");
  const [indicaciones, setIndicaciones] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  // Las de esta visita, y las anteriores que el médico quiere ver hoy: pendientes o con resultados.
  const visibles = [...ordenes.filter((orden) => orden.citaId === citaId), ...ordenes.filter((orden) => orden.citaId !== citaId && !orden.anulada).slice(0, 3)];
  const claves = useMemo(() => new Set(marcados.map(claveExamen)), [marcados]);
  const grupos = useMemo(() => {
    const buscado = simple(busqueda);
    return porGrupo(buscado ? lista.filter((examen) => simple(`${examen.nombre} ${examen.grupo}`).includes(buscado)) : lista);
  }, [lista, busqueda]);
  const paquetes = useMemo(
    () => PAQUETES.map((paquete) => ({ nombre: paquete.nombre, examenes: lista.filter((examen) => paquete.examenes.includes(examen.nombre)) })).filter((paquete) => paquete.examenes.length > 0),
    [lista],
  );
  const sugerencias = sugerirIndicaciones(marcados).filter((texto) => !indicaciones.includes(texto));

  const agregar = (nuevos: Examen[]) => {
    setError("");
    setMarcados((antes) => {
      const ya = new Set(antes.map(claveExamen));
      return [...antes, ...nuevos.filter((examen) => !ya.has(claveExamen(examen)))];
    });
  };
  const quitar = (quitados: Examen[]) => {
    const fuera = new Set(quitados.map(claveExamen));
    setMarcados((antes) => antes.filter((examen) => !fuera.has(claveExamen(examen))));
  };
  const agregarOtro = (grupo: string) => {
    const nombre = otro.trim();
    if (nombre.length < 2) return setError("Escribe el nombre del examen que no está en la lista.");
    // Si sí está en la lista, se marca ese.
    agregar([lista.find((examen) => simple(examen.nombre) === simple(nombre)) ?? { nombre, grupo }]);
    setOtro("");
  };

  const abrir = () => {
    if (!motivo) setMotivo(diagnostico.trim());
    setAbierto(true);
  };

  const guardar = async (evento: FormEvent) => {
    evento.preventDefault();
    // El diálogo está dentro del formulario de la consulta: este envío es solo de la orden.
    evento.stopPropagation();
    if (otro.trim()) return setError(`Falta agregar "${otro.trim()}": elige si es de laboratorio o de imagen, o borra el texto.`);
    const revisada = ordenExamenSchema.safeParse({ citaId, examenes: marcados.map(({ nombre, grupo }) => ({ nombre, grupo })), motivo, indicaciones });
    if (!revisada.success) return setError(revisada.error.issues[0].message);
    setError("");
    setOcupado(true);
    try {
      const resultado = await crearOrdenExamen(revisada.data);
      if (!resultado.success) return setError(resultado.error);
      setOrdenes((antes) => [resultado.orden, ...antes]);
      setAbierto(false);
      setMarcados([]);
      setBusqueda("");
      setMotivo("");
      setIndicaciones("");
      toast.success("Orden guardada");
      await descargarOrden(resultado.orden, paciente, clinica);
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };

  if (!puedeCrear && visibles.length === 0) return null;
  return (
    <section aria-labelledby={`${id}-titulo`} className="rounded-xl border bg-background">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <h2 id={`${id}-titulo`} className="text-base font-semibold">Exámenes</h2>
        {puedeCrear ? <Button type="button" variant="outline" onClick={abrir}><Plus aria-hidden /> Nueva orden</Button> : null}
      </div>
      {visibles.length > 0 ? (
        <ul className="divide-y border-t">
          {visibles.map((orden) => (
            <li key={orden.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <FilaOrdenExamen
                orden={orden}
                paciente={paciente}
                clinica={clinica}
                puedeSubir={puedeSubir}
                puedeAnular={puedeAnular}
                onCambio={(nueva) => setOrdenes((antes) => antes.map((fila) => (fila.id === nueva.id ? nueva : fila)))}
              />
            </li>
          ))}
        </ul>
      ) : null}

      <Dialog open={abierto} onOpenChange={(abrirlo) => !ocupado && setAbierto(abrirlo)}>
        <DialogContent className="flex h-[92svh] flex-col gap-0 p-0 sm:max-w-5xl">
          <form onSubmit={guardar} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-3 border-b p-4 pr-12 sm:px-6">
              <DialogTitle>Exámenes para <span data-no-auto-translate="true">{paciente.nombre}</span></DialogTitle>
              <DialogDescription className="sr-only">Marca los exámenes que necesita el paciente.</DialogDescription>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  type="search"
                  className="h-11 pl-9 text-[15px]"
                  aria-label="Buscar un examen"
                  placeholder="Buscar: glucosa, plaquetas, orina"
                  autoComplete="off"
                  value={busqueda}
                  onChange={(evento) => setBusqueda(evento.target.value)}
                  // Enter guardaría la orden a medio marcar.
                  onKeyDown={(evento) => evento.key === "Enter" && evento.preventDefault()}
                />
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4 sm:px-6">
              {busqueda ? null : (
                <fieldset disabled={ocupado}>
                  <legend className="mb-2 text-sm font-semibold">Marcar varios a la vez</legend>
                  <div className="flex flex-wrap gap-2">
                    {paquetes.map((paquete) => {
                      const completo = paquete.examenes.every((examen) => claves.has(claveExamen(examen)));
                      return (
                        <Button key={paquete.nombre} type="button" variant="outline" aria-pressed={completo} className={completo ? "border-cyan-700 bg-cyan-700/10 text-cyan-900 dark:border-cyan-400 dark:text-cyan-100" : undefined} onClick={() => (completo ? quitar : agregar)(paquete.examenes)}>
                          {paquete.nombre}
                        </Button>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {grupos.length === 0 ? <p className="text-sm text-muted-foreground">No está en la lista. Escríbelo abajo, en &quot;¿Falta alguno?&quot;.</p> : null}
              <div className="gap-x-8 sm:columns-2 lg:columns-3">
                {grupos.map(([grupo, examenes]) => (
                  <fieldset key={grupo} disabled={ocupado} className="mb-5 break-inside-avoid">
                    <legend className="w-full border-b pb-1 text-sm font-semibold">{grupo}</legend>
                    {examenes.map((examen) => {
                      const clave = claveExamen(examen);
                      return (
                        <label key={clave} className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded px-1 py-1 text-[15px] leading-snug hover:bg-accent has-[:checked]:font-medium">
                          <input type="checkbox" className="size-4 shrink-0 accent-cyan-700" checked={claves.has(clave)} onChange={(evento) => (evento.target.checked ? agregar : quitar)([examen])} />
                          {examen.nombre}
                        </label>
                      );
                    })}
                  </fieldset>
                ))}
              </div>

              <div>
                <Label htmlFor={`${id}-otro`}>¿Falta alguno?</Label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  <Input id={`${id}-otro`} className="h-10 min-w-0 flex-1 basis-60" maxLength={120} autoComplete="off" value={otro} disabled={ocupado} placeholder="Rayos X de tobillo derecho" onChange={(evento) => { setError(""); setOtro(evento.target.value); }} onKeyDown={(evento) => evento.key === "Enter" && evento.preventDefault()} />
                  <Button type="button" variant="outline" className="h-10" disabled={ocupado} onClick={() => agregarOtro(OTRO_EXAMEN)}>Es de laboratorio</Button>
                  <Button type="button" variant="outline" className="h-10" disabled={ocupado} onClick={() => agregarOtro(OTRO_ESTUDIO)}>Es de imagen</Button>
                </div>
              </div>

              <div>
                <Label htmlFor={`${id}-motivo`}>Motivo o diagnóstico</Label>
                <Input id={`${id}-motivo`} className="mt-1.5 h-10" maxLength={255} autoComplete="off" value={motivo} disabled={ocupado} onChange={(evento) => setMotivo(evento.target.value)} onKeyDown={(evento) => evento.key === "Enter" && evento.preventDefault()} />
                <p className="mt-1 text-sm text-muted-foreground">Sale impreso en la orden. Puedes dejarlo vacío.</p>
              </div>
              <div>
                <Label htmlFor={`${id}-indicaciones`}>Indicaciones para el paciente</Label>
                <Textarea id={`${id}-indicaciones`} className="mt-1.5 min-h-20" maxLength={2000} value={indicaciones} disabled={ocupado} onChange={(evento) => setIndicaciones(evento.target.value)} />
                {sugerencias.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {sugerencias.map((texto) => (
                      <Button key={texto} type="button" variant="outline" className="h-auto min-h-9 whitespace-normal text-left" disabled={ocupado} onClick={() => setIndicaciones((antes) => [antes.trim(), texto].filter(Boolean).join("\n"))}><Plus aria-hidden /> {texto}</Button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="space-y-3 border-t p-4 sm:px-6">
              {marcados.length > 0 ? (
                <ul aria-label="Exámenes marcados" className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                  {marcados.map((examen) => (
                    <li key={claveExamen(examen)} className="flex min-w-0 items-center rounded-md bg-cyan-700/10 pl-2.5 text-sm dark:bg-cyan-300/15">
                      <span className="min-w-0 break-words">{examen.nombre}</span>
                      <button type="button" disabled={ocupado} aria-label={`Quitar ${examen.nombre}`} className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-cyan-700/15 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600" onClick={() => quitar([examen])}><X className="size-3.5" aria-hidden /></button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="text-sm text-muted-foreground"><span aria-live="polite">{marcados.length === 0 ? "Todavía no marcas ninguno." : `${cuantosExamenes(marcados.length)}.`}</span> Sale a nombre de <span data-no-auto-translate="true">{medico}</span>.</p>
                <Button type="submit" variant="brand" className="h-11 w-full sm:w-auto sm:px-8" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar y descargar"}</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
