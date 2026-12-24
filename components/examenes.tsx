"use client";

import { useRef, useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { agregarResultado, anularOrdenExamen, marcarResultados } from "@/app/(protected)/examenes/actions";
import type { PacienteReceta } from "@/components/recetas";
import { Button } from "@/components/ui/button";
import { ARCHIVO_MUY_GRANDE, MAXIMO_ARCHIVO } from "@/lib/archivos";
import { cuantosExamenes, type OrdenExamenGuardada } from "@/lib/examenes";
import { edadTexto, textoDia } from "@/lib/fecha-clinica";
import { mediaUrl } from "@/lib/media-url";
import type { Membrete } from "@/lib/recetas-datos";

export async function descargarOrden(orden: OrdenExamenGuardada, paciente: PacienteReceta, clinica: Membrete) {
  try {
    const { descargarOrdenExamen } = await import("@/lib/pdf/orden-examen-pdf");
    // La edad es la que tenía el día de la orden.
    await descargarOrdenExamen(orden, { nombre: paciente.nombre, identidad: paciente.identidad, edad: paciente.nacimiento ? edadTexto(paciente.nacimiento, orden.dia) : null }, clinica);
  } catch {
    toast.error("No se pudo crear el PDF. Descárgalo desde la lista de órdenes.");
  }
}

type Props = {
  orden: OrdenExamenGuardada;
  paciente: PacienteReceta;
  clinica: Membrete;
  /** Puede guardar archivos de pacientes. */
  puedeSubir: boolean;
  puedeAnular?: boolean;
  onCambio: (orden: OrdenExamenGuardada) => void;
};

/** Una orden en una lista: qué se pidió, si ya volvieron los resultados y lo que se puede hacer con ella. */
export function FilaOrdenExamen({ orden, paciente, clinica, puedeSubir, puedeAnular, onCambio }: Props) {
  const selector = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const dia = textoDia(orden.dia, "d MMM yyyy");

  const ejecutar = async (accion: () => ReturnType<typeof anularOrdenExamen>, listo: string) => {
    setOcupado(true);
    try {
      const resultado = await accion();
      if (!resultado.success) return void toast.error(resultado.error);
      onCambio(resultado.orden);
      toast.success(listo);
    } catch {
      toast.error("No se pudo guardar el cambio. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setOcupado(false);
    }
  };

  const anular = () => {
    if (!window.confirm("¿Anular esta orden? Queda en el historial como anulada y ya no se puede descargar.")) return;
    void ejecutar(() => anularOrdenExamen(orden.id), "Orden anulada");
  };

  const subir = async (elegidos: File[]) => {
    if (elegidos.length === 0) return;
    const pesado = elegidos.find((archivo) => archivo.size > MAXIMO_ARCHIVO);
    if (pesado) return void toast.error(`No se subió nada: ${pesado.name}`, { description: ARCHIVO_MUY_GRANDE });
    setOcupado(true);
    let listos = 0;
    let guardada: OrdenExamenGuardada | null = null;
    try {
      for (const archivo of elegidos) {
        const datos = new FormData();
        datos.append("file", archivo);
        const respuesta = await fetch("/api/uploads/pacientes", { method: "POST", body: datos });
        if (!respuesta.ok) throw new Error();
        const subido = (await respuesta.json()) as { key: string; nombre?: string };
        const resultado = await agregarResultado({ ordenId: orden.id, nombre: subido.nombre || archivo.name, key: subido.key, mimeType: archivo.type, size: archivo.size });
        if (!resultado.success) throw new Error();
        guardada = resultado.orden;
        listos += 1;
      }
      toast.success("Resultados guardados");
    } catch {
      toast.error(`No se pudo subir ${elegidos[listos]?.name ?? "el archivo"}. Intenta de nuevo.`);
    } finally {
      setOcupado(false);
      if (guardada) onCambio(guardada);
    }
  };

  return (
    <>
      <div className="min-w-0 flex-1 basis-64">
        <p data-no-auto-translate="true" className="line-clamp-2 break-words text-[15px] font-medium">{orden.examenes.map((examen) => examen.nombre).join(", ")}</p>
        <p className="text-sm text-muted-foreground">
          {dia}, {cuantosExamenes(orden.examenes.length)}, <span data-no-auto-translate="true">{orden.medico}</span>
        </p>
        {orden.anulada ? null : orden.resultados ? (
          <p className="mt-0.5 text-sm font-medium text-emerald-800 dark:text-emerald-300">Resultados recibidos el {textoDia(orden.resultados, "d MMM yyyy")}</p>
        ) : (
          <p className="mt-0.5 text-sm font-medium text-amber-800 dark:text-amber-300">Faltan los resultados</p>
        )}
        {orden.archivos.length > 0 ? (
          <ul className="mt-1 flex flex-wrap gap-x-4">
            {orden.archivos.map((archivo) => (
              <li key={archivo.id} className="min-w-0">
                <a href={mediaUrl(archivo.key) ?? "#"} target="_blank" rel="noreferrer" className="inline-flex min-h-9 max-w-full items-center gap-1.5 text-sm font-medium text-cyan-800 underline-offset-4 hover:underline dark:text-cyan-300">
                  <FileText className="size-4 shrink-0" aria-hidden />
                  <span data-no-auto-translate="true" className="truncate">{archivo.nombre}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {orden.anulada ? (
        <p className="text-sm font-medium text-muted-foreground">Anulada</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {puedeSubir ? (
            <>
              <input
                ref={selector}
                type="file"
                multiple
                hidden
                accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                onChange={(evento) => {
                  const elegidos = Array.from(evento.target.files ?? []);
                  evento.target.value = "";
                  void subir(elegidos);
                }}
              />
              <Button type="button" variant={orden.resultados ? "ghost" : "outline"} disabled={ocupado} aria-label={`Subir resultados de la orden del ${dia}`} onClick={() => selector.current?.click()}>
                {ocupado ? "Un momento…" : orden.archivos.length > 0 ? "Subir otro" : "Subir resultados"}
              </Button>
              {!orden.resultados ? (
                <Button type="button" variant="ghost" disabled={ocupado} onClick={() => ejecutar(() => marcarResultados(orden.id, true), "Resultados recibidos")}>Los trajo en papel</Button>
              ) : orden.archivos.length === 0 ? (
                <Button type="button" variant="ghost" disabled={ocupado} onClick={() => ejecutar(() => marcarResultados(orden.id, false), "La orden queda pendiente")}>Volver a pendiente</Button>
              ) : null}
            </>
          ) : null}
          <Button type="button" variant="ghost" aria-label={`Descargar la orden del ${dia}`} onClick={() => descargarOrden(orden, paciente, clinica)}>Descargar</Button>
          {puedeAnular && !orden.resultados ? <Button type="button" variant="ghost" disabled={ocupado} aria-label={`Anular la orden del ${dia}`} onClick={anular}>Anular</Button> : null}
        </div>
      )}
    </>
  );
}
