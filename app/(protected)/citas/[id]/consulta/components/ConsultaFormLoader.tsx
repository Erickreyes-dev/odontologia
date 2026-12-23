"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// El formulario solo funciona en el navegador, y Next.js solo permite `ssr: false` en componentes de cliente.
export const ConsultaFormLoader = dynamic(() => import("./ConsultaForm").then((mod) => mod.ConsultaForm), {
  ssr: false,
  loading: () => (
    <div role="status" aria-label="Cargando consulta">
      <Skeleton className="mb-4 h-14 w-72 max-w-full" />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-4">
          <Skeleton className="h-[30rem] rounded-xl" />
          <Skeleton className="h-52 rounded-xl" />
        </div>
        <Skeleton className="h-[30rem] rounded-xl" />
      </div>
    </div>
  ),
});
