"use client";

import dynamic from "next/dynamic";

// El formulario solo funciona en el navegador, y Next.js solo permite `ssr: false` en componentes de cliente.
export const ConsultaFormLoader = dynamic(
  () => import("./ConsultaForm").then((mod) => mod.ConsultaForm),
  {
    ssr: false,
    loading: () => <div className="rounded-md border bg-card p-6 text-sm text-muted-foreground">Cargando formulario de consulta...</div>,
  }
);
