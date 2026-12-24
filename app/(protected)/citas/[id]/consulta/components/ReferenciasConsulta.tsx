"use client";

import { useId, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { crearReferencia } from "@/app/(protected)/referencias/actions";
import type { PacienteReceta } from "@/components/recetas";
import { descargarReferencia, FilaReferencia } from "@/components/referencias";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Membrete } from "@/lib/recetas-datos";
import { ESPECIALIDADES, referenciaSchema, type ReferenciaGuardada } from "@/lib/referencias";

type Props = {
  citaId: string;
  medico: string;
  referencias: ReferenciaGuardada[];
  paciente: PacienteReceta;
  clinica: Membrete;
  puedeCrear: boolean;
  puedeAnular: boolean;
  /** Lo que ya se escribió en la consulta, para no escribirlo dos veces. */
  borrador: () => { motivo: string; resumen: string };
};

const VACIA = { especialidad: "", dirigidaA: "", motivo: "", resumen: "", urgente: false };

export function ReferenciasConsulta({ citaId, medico, referencias: iniciales, paciente, clinica, puedeCrear, puedeAnular, borrador }: Props) {
  const id = useId();
  const [referencias, setReferencias] = useState(iniciales);
  const [abierto, setAbierto] = useState(false);
  const [datos, setDatos] = useState(VACIA);
  const [sugerido, setSugerido] = useState({ motivo: "", resumen: "" });
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const visibles = [...referencias.filter((referencia) => referencia.citaId === citaId), ...referencias.filter((referencia) => referencia.citaId !== citaId && !referencia.anulada).slice(0, 3)];
  const cambiar = (campos: Partial<typeof VACIA>) => {
    setError("");
    setDatos((antes) => ({ ...antes, ...campos }));
  };

  const abrir = () => {
    const nuevo = borrador();
    // Lo que el médico escribió en un borrador que cerró se respeta. Lo que se llenó solo se pone al día.
    setDatos((antes) => ({
      ...antes,
      motivo: antes.motivo === sugerido.motivo ? nuevo.motivo : antes.motivo,
      resumen: antes.resumen === sugerido.resumen ? nuevo.resumen : antes.resumen,
    }));
    setSugerido(nuevo);
    setError("");
    setAbierto(true);
  };

  const guardar = async (evento: FormEvent) => {
    evento.preventDefault();
    // El diálogo está dentro del formulario de la consulta: este envío es solo de la referencia.
    evento.stopPropagation();
    const revisada = referenciaSchema.safeParse({ citaId, ...datos });
    if (!revisada.success) return setError(revisada.error.issues[0].message);
    setOcupado(true);
    try {
      const resultado = await crearReferencia(revisada.data);
      if (!resultado.success) return setError(resultado.error);
      setReferencias((antes) => [resultado.referencia, ...antes]);
      setAbierto(false);
      setDatos(VACIA);
      setSugerido({ motivo: "", resumen: "" });
      toast.success("Referencia guardada");
      await descargarReferencia(resultado.referencia, paciente, clinica);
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
        <h2 id={`${id}-titulo`} className="text-base font-semibold">Referencias a especialista</h2>
        {puedeCrear ? <Button type="button" variant="outline" onClick={abrir}><Plus aria-hidden /> Nueva referencia</Button> : null}
      </div>
      {visibles.length > 0 ? (
        <ul className="divide-y border-t">
          {visibles.map((referencia) => (
            <li key={referencia.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <FilaReferencia referencia={referencia} paciente={paciente} clinica={clinica} onAnulada={puedeAnular ? (nueva) => setReferencias((antes) => antes.map((fila) => (fila.id === nueva.id ? nueva : fila))) : undefined} />
            </li>
          ))}
        </ul>
      ) : null}

      <Dialog open={abierto} onOpenChange={(abrirlo) => !ocupado && setAbierto(abrirlo)}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
          <form onSubmit={guardar} noValidate>
            <DialogHeader>
              <DialogTitle>Referir a <span data-no-auto-translate="true">{paciente.nombre}</span></DialogTitle>
              <DialogDescription>Al guardar se descarga la hoja para imprimir y firmar. Sale a nombre de <span data-no-auto-translate="true">{medico}</span>.</DialogDescription>
            </DialogHeader>
            <fieldset disabled={ocupado} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor={`${id}-especialidad`}>Especialidad</Label>
                  <Input id={`${id}-especialidad`} list={`${id}-especialidades`} className="mt-1.5 h-10" maxLength={120} autoComplete="off" value={datos.especialidad} onChange={(evento) => cambiar({ especialidad: evento.target.value })} />
                  <datalist id={`${id}-especialidades`}>{ESPECIALIDADES.map((especialidad) => <option key={especialidad} value={especialidad} />)}</datalist>
                </div>
                <div>
                  <Label htmlFor={`${id}-dirigida`}>Médico u hospital (si lo sabes)</Label>
                  <Input id={`${id}-dirigida`} className="mt-1.5 h-10" maxLength={160} autoComplete="off" value={datos.dirigidaA} onChange={(evento) => cambiar({ dirigidaA: evento.target.value })} />
                </div>
              </div>
              <div>
                <Label htmlFor={`${id}-motivo`}>Por qué lo envías</Label>
                <Textarea id={`${id}-motivo`} className="mt-1.5 min-h-20" maxLength={2000} value={datos.motivo} onChange={(evento) => cambiar({ motivo: evento.target.value })} />
              </div>
              <div>
                <Label htmlFor={`${id}-resumen`}>Resumen del caso</Label>
                <Textarea id={`${id}-resumen`} className="mt-1.5 min-h-44" maxLength={6000} value={datos.resumen} onChange={(evento) => cambiar({ resumen: evento.target.value })} />
                <p className="mt-1 text-sm text-muted-foreground">Se llenó con lo que escribiste en la consulta. Quita lo que el especialista no necesita saber.</p>
              </div>
              <label className="flex min-h-10 w-fit cursor-pointer items-center gap-2.5 text-[15px]">
                <input type="checkbox" className="size-4 accent-cyan-700" checked={datos.urgente} onChange={(evento) => cambiar({ urgente: evento.target.checked })} />
                Es urgente
              </label>
            </fieldset>
            {error ? <p role="alert" className="mt-3 text-sm font-medium text-red-700 dark:text-red-400">{error}</p> : null}
            <Button type="submit" variant="brand" className="mt-4 h-11 w-full" disabled={ocupado}>{ocupado ? "Guardando…" : "Guardar y descargar"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
