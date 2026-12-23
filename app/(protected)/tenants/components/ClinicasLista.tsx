"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { diasEntre, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { FILTROS, textoVence, type ClinicaFila, type EstadoClinica as Estado } from "../clinicas-tipos";
import { EstadoClinica } from "./EstadoClinica";

const hace = (dia: string | null, hoy: string) => {
  if (!dia) return "Sin actividad";
  const dias = diasEntre(dia, hoy);
  return dias <= 0 ? "Activa hoy" : dias === 1 ? "Activa ayer" : dias < 60 ? `Activa hace ${dias} días` : `Sin actividad desde ${textoDia(dia, "MMM yyyy")}`;
};

type Datos = { filas: ClinicaFila[]; totales: Record<string, number>; total: number; pagina: number; paginas: number; hoy: string };

export function ClinicasLista({ datos, buscar, estado, accion }: { datos: Datos; buscar: string; estado: Estado | "todas"; accion?: ReactNode }) {
  const router = useRouter();
  const [texto, setTexto] = useState(buscar);
  const pedido = useRef(buscar);

  const url = (cambios: { buscar?: string; estado?: string; pagina?: number }) => {
    const valores = { buscar: pedido.current, estado, pagina: 1, ...cambios };
    const params = new URLSearchParams();
    if (valores.buscar) params.set("buscar", valores.buscar);
    if (valores.estado !== "todas") params.set("estado", valores.estado);
    if (valores.pagina > 1) params.set("pagina", String(valores.pagina));
    const consulta = params.toString();
    return `/tenants${consulta ? `?${consulta}` : ""}`;
  };

  useEffect(() => {
    const limpio = texto.trim();
    if (limpio === pedido.current) return;
    const espera = setTimeout(() => {
      pedido.current = limpio;
      router.replace(url({ buscar: limpio }), { scroll: false });
    }, 300);
    return () => clearTimeout(espera);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="mr-auto font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">Clínicas</h1>
        {accion}
      </header>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <nav aria-label="Filtrar clínicas" className="flex max-w-full gap-1 overflow-x-auto">
          {FILTROS.filter((filtro) => filtro.value === "todas" || filtro.value === estado || datos.totales[filtro.value] > 0).map((filtro) => (
            <Link
              key={filtro.value}
              href={url({ estado: filtro.value })}
              scroll={false}
              aria-current={filtro.value === estado ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600",
                filtro.value === estado ? "border-cyan-700 bg-cyan-700 text-white dark:border-cyan-400 dark:bg-cyan-400 dark:text-slate-950" : "bg-background hover:bg-accent",
              )}
            >
              {filtro.label}
              <span className="tabular-nums opacity-75">{datos.totales[filtro.value] ?? 0}</span>
            </Link>
          ))}
        </nav>
        <div className="relative w-full sm:ml-auto sm:w-72">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input type="search" aria-label="Buscar clínica" placeholder="Nombre, dirección o correo" value={texto} onChange={(event) => setTexto(event.target.value)} className="h-10 bg-background pl-9" />
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border bg-background">
        {datos.filas.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">{buscar ? `Ninguna clínica coincide con «${buscar}».` : "No hay clínicas en este grupo."}</p>
        ) : (
          <ul className="divide-y">
            {datos.filas.map((clinica) => {
              const lleno = clinica.usuarios > clinica.maxUsuarios;
              return (
                <li key={clinica.id}>
                  <Link
                    href={`/tenants/${clinica.id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 px-4 py-3 hover:bg-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,1fr)_9.5rem_auto]"
                  >
                    <div className="min-w-0">
                      <h2 data-no-auto-translate="true" className="truncate text-[15px] font-semibold">
                        {clinica.nombre}
                        {clinica.esDelSitio ? <span className="ml-2 text-sm font-normal text-muted-foreground">Administra el sitio</span> : null}
                      </h2>
                      <p data-no-auto-translate="true" className="truncate text-sm text-muted-foreground">{clinica.correo ?? clinica.slug}</p>
                      <p className="text-sm text-muted-foreground lg:hidden">{clinica.plan}, {textoVence(clinica.dias).toLowerCase()}</p>
                    </div>
                    <div className="hidden min-w-0 text-sm lg:block">
                      <p data-no-auto-translate="true" className="truncate">{clinica.plan}</p>
                      <p className={cn("text-muted-foreground", lleno && "font-medium text-amber-800 dark:text-amber-300")}>{clinica.usuarios} de {clinica.maxUsuarios} usuarios</p>
                    </div>
                    <div className="hidden min-w-0 text-sm lg:block">
                      <p>{clinica.pacientes.toLocaleString("en-US")} {clinica.pacientes === 1 ? "paciente" : "pacientes"}</p>
                      <p className="truncate text-muted-foreground">{hace(clinica.ultimaActividad, datos.hoy)}</p>
                    </div>
                    <div>
                      <EstadoClinica estado={clinica.estado} />
                      {clinica.estado !== "desactivada" && clinica.estado !== "sin-pagar" ? <p className="hidden text-sm text-muted-foreground lg:block">{textoVence(clinica.dias)}</p> : null}
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {datos.paginas > 1 ? (
        <nav aria-label="Páginas" className="mt-3 flex items-center justify-end gap-2 text-sm">
          <span className="mr-2 tabular-nums text-muted-foreground">Página {datos.pagina} de {datos.paginas}</span>
          <Button type="button" variant="outline" size="icon" className="size-10" aria-label="Página anterior" disabled={datos.pagina <= 1} onClick={() => router.push(url({ pagina: datos.pagina - 1 }))}><ChevronLeft aria-hidden /></Button>
          <Button type="button" variant="outline" size="icon" className="size-10" aria-label="Página siguiente" disabled={datos.pagina >= datos.paginas} onClick={() => router.push(url({ pagina: datos.pagina + 1 }))}><ChevronRight aria-hidden /></Button>
        </nav>
      ) : null}
    </>
  );
}
