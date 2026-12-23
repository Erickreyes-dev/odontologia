"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type DownloadExcelButtonProps = {
  /** Ruta que genera el archivo en el servidor. */
  url: string;
  label: string;
  /** Qué incluye el archivo. Se muestra al pasar el cursor. */
  description: string;
};

const ERROR_GENERAL = "No se pudo descargar el Excel. Revisa tu conexión e intenta de nuevo.";

async function leerError(response: Response) {
  const body = await response.json().catch(() => null);
  return response.status === 429 ? body?.message : body?.error;
}

export function DownloadExcelButton({ url, label, description }: DownloadExcelButtonProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(url, { cache: "no-store" });
      const isExcel = response.headers.get("Content-Type")?.includes("spreadsheetml");
      if (!response.ok || !isExcel) throw new Error((await leerError(response)) || ERROR_GENERAL);

      const fileName = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "datos.xlsx";
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = fileName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
      toast.success("Excel descargado", { description: fileName });
    } catch (err) {
      // fetch lanza TypeError cuando no hay conexión; su mensaje viene en inglés.
      const message = err instanceof Error && !(err instanceof TypeError) ? err.message : ERROR_GENERAL;
      setError(message);
      toast.error(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-1 md:w-auto">
      <Button type="button" variant="outline" onClick={handleDownload} disabled={isLoading} aria-busy={isLoading} title={description} className="w-full md:w-auto">
        {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
        {isLoading ? "Preparando Excel..." : label}
      </Button>
      {error ? <p role="alert" className="max-w-xs text-sm text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}
