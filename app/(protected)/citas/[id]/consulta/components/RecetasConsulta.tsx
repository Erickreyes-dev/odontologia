"use client";

import { useRef, useState, type FormEvent } from "react";
import { Plus, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { descargar, FilaReceta, type PacienteReceta } from "@/components/recetas";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { textoDia } from "@/lib/fecha-clinica";
import { MAXIMO_MEDICAMENTOS, recetaSchema, type Medicamento, type RecetaGuardada } from "@/lib/recetas";
import type { Membrete } from "@/lib/recetas-datos";
import { anularReceta, crearReceta } from "../recetas-actions";

export type DatosRecetas = {
  recetas: (RecetaGuardada & { citaId: string | null })[];
  /** Sin permiso para ver el expediente, `null`: no se sabe si tiene alergias. */
  alergias: { tieneExpediente: boolean; texto: string } | null;
  paciente: PacienteReceta;
  clinica: Membrete;
};

type Fila = Medicamento & { clave: number };
const VACIO: Medicamento = { nombre: "", dosis: "", duracion: "", cantidad: "" };

export function RecetasConsulta({ citaId, medico, puedeCrear, puedeAnular, recetas: iniciales, alergias, paciente, clinica }: DatosRecetas & { citaId: string; medico: string; puedeCrear: boolean; puedeAnular: boolean }) {
  const siguiente = useRef(1);
  const [recetas, setRecetas] = useState(iniciales);
  const [abierto, setAbierto] = useState(false);
  const [filas, setFilas] = useState<Fila[]>([{ ...VACIO, clave: 0 }]);
  const [indicaciones, setIndicaciones] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const deHoy = recetas.filter((receta) => receta.citaId === citaId);
  const anterior = recetas.find((receta) => !receta.anulada);
  const conClave = (medicamentos: Medicamento[]) => medicamentos.map((medicamento) => ({ ...medicamento, clave: siguiente.current++ }));
  const escrita = indicaciones.trim() !== "" || filas.some((fila) => fila.nombre || fila.dosis || fila.duracion || fila.cantidad);

  const cambiar = (clave: number, campo: keyof Medicamento, valor: string) => {
    setError("");
    setFilas((antes) => antes.map((fila) => (fila.clave === clave ? { ...fila, [campo]: valor } : fila)));
  };
  const vaciar = () => {
    setFilas(conClave([VACIO]));
    setIndicaciones("");
    setError("");
  };

  const guardar = async (evento: FormEvent) => {
    evento.preventDefault();
    // El diálogo está dentro del formulario de la consulta: este envío es solo de la receta.
    evento.stopPropagation();
    const usadas = filas.filter((fila) => fila.nombre.trim() || fila.dosis.trim() || fila.duracion.trim() || fila.cantidad.trim());
    const revisada = recetaSchema.safeParse({ citaId, medicamentos: usadas.map(({ nombre, dosis, duracion, cantidad }) => ({ nombre, dosis, duracion, cantidad })), indicaciones });
    if (!revisada.success) return setError(revisada.error.issues[0].message);
    setError("");
    setOcupado(true);
    try {
      const resultado = await crearReceta(revisada.data);
      if (!resultado.success) return setError(resultado.error);
      setRecetas((antes) => [{ ...resultado.receta, citaId }, ...antes]);
      setAbierto(false);
      vaciar();
      toast.success("Receta guardada");
      await descargar(resultado.receta, paciente, clinica);
    } catch {
      setError("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };

  const anular = async (receta: RecetaGuardada) => {
    if (!window.confirm("¿Anular esta receta? Queda en el historial como anulada y ya no se puede descargar.")) return;
    try {
      const resultado = await anularReceta(receta.id);
      if (!resultado.success) return void toast.error(resultado.error);
      setRecetas((antes) => antes.map((fila) => (fila.id === receta.id ? { ...fila, anulada: true } : fila)));
      toast.success("Receta anulada");
    } catch {
      toast.error("No se pudo anular. Revisa tu conexión e intenta de nuevo.");
    }
  };

  if (!puedeCrear && deHoy.length === 0) return null;
  return (
    <section aria-labelledby="recetas-titulo" className="rounded-xl border bg-background">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <h2 id="recetas-titulo" className="text-base font-semibold">Receta</h2>
        {puedeCrear ? <Button type="button" variant="outline" onClick={() => setAbierto(true)}><Plus aria-hidden /> Nueva receta</Button> : null}
      </div>
      {deHoy.length > 0 ? (
        <ul className="divide-y border-t">
          {deHoy.map((receta) => (
            <li key={receta.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <FilaReceta receta={receta} paciente={paciente} clinica={clinica} onAnular={puedeAnular ? () => anular(receta) : undefined} />
            </li>
          ))}
        </ul>
      ) : null}

      <Dialog open={abierto} onOpenChange={(abrir) => !ocupado && setAbierto(abrir)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
          <form onSubmit={guardar} noValidate className="space-y-4">
            <DialogHeader>
              <DialogTitle>Receta para <span data-no-auto-translate="true">{paciente.nombre}</span></DialogTitle>
              <DialogDescription>Sale a nombre de <span data-no-auto-translate="true">{medico}</span>. Al guardar se descarga el PDF para firmar y sellar.</DialogDescription>
            </DialogHeader>

            {alergias?.texto ? (
              <p className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-[15px] font-semibold text-red-950 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100">
                <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
                <span className="min-w-0 break-words">Alergias: <span data-no-auto-translate="true">{alergias.texto}</span></span>
              </p>
            ) : (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                {!alergias ? "Tu usuario no puede ver el expediente." : alergias.tieneExpediente ? "Su expediente no tiene alergias anotadas." : "Todavía no tiene expediente."} Pregúntale si es alérgico a algún medicamento.
              </p>
            )}

            {anterior && !escrita ? (
              <Button type="button" variant="outline" className="h-auto min-h-10 whitespace-normal text-left" onClick={() => { setFilas(conClave(anterior.medicamentos)); setIndicaciones(anterior.indicaciones ?? ""); }}>
                Copiar la receta del {textoDia(anterior.dia, "d 'de' MMMM yyyy")}
              </Button>
            ) : null}

            <ol className="space-y-3">
              {filas.map((fila, indice) => {
                const campo = (nombre: keyof Medicamento, etiqueta: string, ejemplo: string, maximo: number, clase: string) => (
                  <div className={clase}>
                    <Label htmlFor={`receta-${nombre}-${fila.clave}`}>{etiqueta}</Label>
                    <Input id={`receta-${nombre}-${fila.clave}`} className="mt-1.5 h-10" value={fila[nombre]} maxLength={maximo} placeholder={ejemplo} autoComplete="off" disabled={ocupado} onChange={(evento) => cambiar(fila.clave, nombre, evento.target.value)} />
                  </div>
                );
                return (
                  <li key={fila.clave} className="rounded-lg border p-3">
                    <div className="mb-2 flex min-h-8 items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">Medicamento {indice + 1}</h3>
                      {filas.length > 1 ? <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Quitar el medicamento ${indice + 1}`} disabled={ocupado} onClick={() => setFilas((antes) => antes.filter((otra) => otra.clave !== fila.clave))}><X /></Button> : null}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-4">
                      {campo("nombre", "Nombre y presentación", "Nombre, 500 mg, tabletas", 200, "sm:col-span-4")}
                      {campo("dosis", "Cómo se toma", "1 tableta cada 8 horas", 300, "sm:col-span-2")}
                      {campo("duracion", "Durante", "7 días", 80, "")}
                      {campo("cantidad", "Cantidad", "21 tabletas", 80, "")}
                    </div>
                  </li>
                );
              })}
            </ol>
            {filas.length < MAXIMO_MEDICAMENTOS ? <Button type="button" variant="outline" disabled={ocupado} onClick={() => setFilas((antes) => [...antes, { ...VACIO, clave: siguiente.current++ }])}><Plus aria-hidden /> Agregar otro medicamento</Button> : null}

            <div>
              <Label htmlFor="receta-indicaciones">Indicaciones</Label>
              <Textarea id="receta-indicaciones" className="mt-1.5 min-h-20" maxLength={2000} value={indicaciones} placeholder="Reposo, dieta, cuándo volver" disabled={ocupado} onChange={(evento) => setIndicaciones(evento.target.value)} />
            </div>
            {error ? <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
            <Button type="submit" variant="brand" className="h-11 w-full" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar y descargar"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
