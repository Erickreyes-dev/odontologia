"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FileText, Upload } from "lucide-react";
import { toast } from "sonner";
import { eliminarArchivoPaciente, registrarArchivoPaciente } from "@/app/(protected)/pacientes/actions";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ARCHIVO_MUY_GRANDE, MAXIMO_ARCHIVO } from "@/lib/archivos";
import { mediaUrl } from "@/lib/media-url";
import { Lista, Seccion } from "./Seccion";

export type ArchivoPerfil = { id: string; nombre: string; key: string; mimeType: string | null };

export function Archivos({ pacienteId, archivos, puedeSubir, puedeBorrar }: { pacienteId: string; archivos: ArchivoPerfil[]; puedeSubir: boolean; puedeBorrar: boolean }) {
  const router = useRouter();
  const selector = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [borrar, setBorrar] = useState<ArchivoPerfil | null>(null);

  const subir = async (elegidos: File[]) => {
    if (elegidos.length === 0) return;
    const pesado = elegidos.find((archivo) => archivo.size > MAXIMO_ARCHIVO);
    if (pesado) return void toast.error(`No se subió nada: ${pesado.name}`, { description: ARCHIVO_MUY_GRANDE });
    setOcupado(true);
    let listos = 0;
    try {
      for (const archivo of elegidos) {
        const datos = new FormData();
        datos.append("file", archivo);
        const respuesta = await fetch("/api/uploads/pacientes", { method: "POST", body: datos });
        if (!respuesta.ok) throw new Error();
        const subido = (await respuesta.json()) as { key: string; nombre?: string };
        const resultado = await registrarArchivoPaciente({ ownerId: pacienteId, nombre: subido.nombre || archivo.name, key: subido.key, mimeType: archivo.type, size: archivo.size });
        if (!resultado.success) throw new Error();
        listos += 1;
      }
      toast.success(listos === 1 ? "Archivo guardado" : `${listos} archivos guardados`);
    } catch {
      toast.error(`No se pudo subir ${elegidos[listos]?.name ?? "el archivo"}. Intenta de nuevo.`);
    } finally {
      setOcupado(false);
      if (listos > 0) router.refresh();
    }
  };

  const eliminar = async (archivo: ArchivoPerfil) => {
    setOcupado(true);
    try {
      const resultado = await eliminarArchivoPaciente(archivo.id);
      if (!resultado.success) return void toast.error("No se pudo eliminar el archivo. Intenta de nuevo.");
      toast.success("Archivo eliminado");
      router.refresh();
    } catch {
      toast.error("No se pudo eliminar el archivo. Revisa tu conexión.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Seccion
      titulo="Radiografías y archivos"
      accion={
        puedeSubir ? (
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
            <Button type="button" variant="outline" disabled={ocupado} onClick={() => selector.current?.click()}><Upload aria-hidden />{ocupado ? "Un momento…" : "Subir archivos"}</Button>
          </>
        ) : null
      }
    >
      <Lista filas={archivos} vacio="Todavía no hay archivos.">
        {(archivo) => {
          const enlace = mediaUrl(archivo.key) ?? "#";
          return (
            <>
              <a href={enlace} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-3 underline-offset-4 hover:underline">
                {archivo.mimeType?.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={enlace} alt="" loading="lazy" className="size-12 shrink-0 rounded-md border bg-slate-100 object-cover dark:bg-slate-900" />
                ) : (
                  <span className="grid size-12 shrink-0 place-items-center rounded-md border"><FileText className="size-5 text-muted-foreground" aria-hidden /></span>
                )}
                <span data-no-auto-translate="true" className="min-w-0 break-words text-[15px]">{archivo.nombre}</span>
              </a>
              {puedeBorrar ? <Button type="button" variant="ghost" disabled={ocupado} onClick={() => setBorrar(archivo)} aria-label={`Eliminar ${archivo.nombre}`}>Eliminar</Button> : null}
            </>
          );
        }}
      </Lista>
      <AlertDialog open={borrar !== null} onOpenChange={(open) => !open && setBorrar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este archivo?</AlertDialogTitle>
            <AlertDialogDescription>{borrar?.nombre} se borra para siempre y no se puede recuperar.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-red-700 text-white hover:bg-red-800" onClick={() => borrar && eliminar(borrar)}>Eliminar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Seccion>
  );
}
