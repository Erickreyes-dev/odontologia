"use client";

import { FileText, Loader2, X } from "lucide-react";
import { mediaUrl } from "@/lib/media-url";

export type ArchivoConsulta = { id: string; nombre: string; key: string; mimeType: string | null; size: number | null; createAt: Date };

/** Sube un archivo y devuelve lo necesario para registrarlo en la consulta. */
export async function subirArchivoConsulta(file: File): Promise<{ nombre: string; key: string }> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch("/api/uploads/consultas", { method: "POST", body: formData });
  const uploaded = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(uploaded.error || "No se pudo subir el archivo");
  return { nombre: uploaded.nombre || file.name, key: uploaded.key };
}

export function AdjuntosConsulta({
  archivos,
  pendientes,
  busy,
  onRemovePendiente,
  onDelete,
}: {
  archivos: ArchivoConsulta[];
  /** Elegidos antes de guardar la consulta. Se suben al guardarla. */
  pendientes: File[];
  busy: boolean;
  onRemovePendiente: (file: File) => void;
  onDelete: (archivo: ArchivoConsulta) => void;
}) {
  if (!archivos.length && !pendientes.length) return null;

  const removeClass =
    "flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600 disabled:opacity-50";

  return (
    <ul aria-label="Archivos de la consulta" className="mt-3 grid gap-2 sm:grid-cols-2">
      {pendientes.map((file, index) => (
        <li key={`${file.name}-${file.lastModified}-${index}`} className="flex min-w-0 items-center gap-2.5 rounded-md border border-dashed py-1.5 pl-2.5 pr-1.5 text-sm">
          {busy ? (
            <Loader2 className="size-5 shrink-0 animate-spin text-muted-foreground" aria-hidden />
          ) : (
            <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate">{file.name}</span>
            <span className="block text-xs text-muted-foreground">Se sube al guardar</span>
          </span>
          <button type="button" className={removeClass} disabled={busy} aria-label={`Quitar ${file.name}`} onClick={() => onRemovePendiente(file)}>
            <X className="size-4" />
          </button>
        </li>
      ))}
      {archivos.map((archivo) => (
        <li key={archivo.id} className="flex min-w-0 items-center gap-2.5 rounded-md border py-1.5 pl-2.5 pr-1.5 text-sm">
          <a
            href={mediaUrl(archivo.key) ?? "#"}
            target="_blank"
            rel="noreferrer"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600"
          >
            {archivo.mimeType?.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaUrl(archivo.key) ?? ""} alt="" className="size-9 shrink-0 rounded border object-cover" />
            ) : (
              <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <span className="truncate">{archivo.nombre}</span>
          </a>
          <button type="button" className={removeClass} disabled={busy} aria-label={`Eliminar ${archivo.nombre}`} onClick={() => onDelete(archivo)}>
            <X className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}
