"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { DownloadExcelButton } from "@/components/download-excel-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { GENEROS, ORDENES, type FiltrosPacientes, type PaginaPacientes, type ResumenPacientes, type Vista } from "../lista-tipos";
import { ListaPacientes, type PermisosLista } from "./ListaPacientes";

const PESTANAS: { vista: Vista; nombre: string }[] = [
  { vista: "todos", nombre: "Todos" },
  { vista: "con-cita", nombre: "Con próxima cita" },
  { vista: "inactivos", nombre: "Inactivos" },
];

const cuantos = (total: number) => `${total.toLocaleString("es-HN")} ${total === 1 ? "paciente" : "pacientes"}`;

type Props = { datos: PaginaPacientes; resumen: ResumenPacientes; filtros: FiltrosPacientes; hoy: string; puede: PermisosLista & { crear: boolean } };

export function PacientesClient({ datos, resumen, filtros, hoy, puede }: Props) {
  const router = useRouter();
  const [buscar, setBuscar] = useState(filtros.buscar);
  const [cargando, iniciar] = useTransition();

  // Con cualquier filtro distinto se vuelve a la primera página.
  const url = (cambios: Partial<FiltrosPacientes> = {}) => {
    const destino = { ...filtros, buscar, pagina: 1, ...cambios };
    const params = new URLSearchParams();
    if (destino.vista !== "todos") params.set("ver", destino.vista);
    if (destino.buscar.trim()) params.set("buscar", destino.buscar.trim());
    if (destino.genero) params.set("genero", destino.genero);
    if (destino.orden !== "nombre") params.set("orden", destino.orden);
    if (destino.pagina > 1) params.set("pagina", String(destino.pagina));
    const consulta = params.toString();
    return consulta ? `/pacientes?${consulta}` : "/pacientes";
  };
  // Al cambiar de página se vuelve arriba; al filtrar, la pantalla se queda donde está.
  const ir = (cambios: Partial<FiltrosPacientes>) => iniciar(() => router.replace(url(cambios), { scroll: cambios.pagina !== undefined }));

  const irRef = useRef(ir);
  irRef.current = ir;
  useEffect(() => {
    if (buscar.trim() === filtros.buscar) return;
    const espera = setTimeout(() => irRef.current({}), 350);
    return () => clearTimeout(espera);
  }, [buscar, filtros.buscar]);

  const filtrando = Boolean(filtros.buscar || filtros.genero);
  const nuevo = (
    <Button asChild variant="brand" className="h-10">
      <Link href="/pacientes/create"><Plus aria-hidden />Nuevo paciente</Link>
    </Button>
  );

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto">
          <h1 className="font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">Pacientes</h1>
          <p className="text-sm text-muted-foreground">
            {cuantos(resumen.todos)}
            {resumen.nuevosDelMes > 0 ? `, ${resumen.nuevosDelMes} ${resumen.nuevosDelMes === 1 ? "nuevo" : "nuevos"} este mes` : ""}
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto [&_button]:h-10 [&_button]:px-3">
          <DownloadExcelButton
            url="/api/exportar/pacientes"
            label="Descargar Excel"
            description="Todos los pacientes con sus citas, consultas, cotizaciones, planes, pagos y expediente. No depende de los filtros."
          />
          {puede.crear ? nuevo : null}
        </div>
      </header>

      <nav aria-label="Pacientes" className="mt-3 flex gap-5 overflow-x-auto overflow-y-hidden border-b">
        {PESTANAS.map(({ vista, nombre }) => (
          <Link
            key={vista}
            href={url({ vista })}
            prefetch={false}
            scroll={false}
            aria-current={filtros.vista === vista ? "page" : undefined}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              ir({ vista });
            }}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 border-transparent py-2.5 text-[15px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600",
              filtros.vista === vista && "border-cyan-700 font-semibold text-foreground dark:border-cyan-400",
            )}
          >
            {nombre}
            <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">{resumen[vista]}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_11rem_13rem]">
        <div className="relative col-span-2 lg:col-span-1">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar pacientes"
            placeholder="Nombre, identidad, teléfono o correo"
            value={buscar}
            maxLength={100}
            onChange={(event) => setBuscar(event.target.value)}
            className="h-11 bg-background pl-10 text-[15px] md:text-[15px]"
          />
        </div>
        <NativeSelect aria-label="Género" value={filtros.genero} onChange={(event) => ir({ genero: event.target.value })}>
          <option value="">Todo género</option>
          {GENEROS.map((genero) => <option key={genero}>{genero}</option>)}
        </NativeSelect>
        <NativeSelect aria-label="Ordenar por" value={filtros.orden} onChange={(event) => ir({ orden: event.target.value as FiltrosPacientes["orden"] })}>
          {ORDENES.map(({ valor, texto }) => <option key={valor} value={valor}>{texto}</option>)}
        </NativeSelect>
      </div>

      <div aria-busy={cargando} className={cn("mt-3 transition-opacity duration-200 motion-reduce:transition-none", cargando && "opacity-60")}>
        {datos.pacientes.length > 0 ? (
          <ListaPacientes pacientes={datos.pacientes} hoy={hoy} puede={puede} />
        ) : (
          <div className="flex flex-col items-center gap-4 rounded-xl border bg-background px-4 py-14 text-center">
            <p className="text-[15px] text-muted-foreground">
              {filtrando
                ? "Ningún paciente coincide con tu búsqueda."
                : filtros.vista === "con-cita"
                  ? "Ningún paciente tiene una cita por venir."
                  : filtros.vista === "inactivos"
                    ? "No tienes pacientes inactivos."
                    : "Todavía no tienes pacientes."}
            </p>
            {filtrando ? (
              <Button
                type="button"
                variant="outline"
                className="h-10"
                onClick={() => {
                  setBuscar("");
                  ir({ buscar: "", genero: "" });
                }}
              >
                Quitar filtros
              </Button>
            ) : filtros.vista === "todos" && puede.crear ? nuevo : null}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <p role="status">{datos.pacientes.length > 0 ? cuantos(datos.total) : ""}</p>
          {datos.paginas > 1 ? (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-9" disabled={cargando || datos.pagina <= 1} onClick={() => ir({ pagina: datos.pagina - 1 })}>Anterior</Button>
              <span className="tabular-nums">Página {datos.pagina} de {datos.paginas}</span>
              <Button variant="outline" size="sm" className="h-9" disabled={cargando || datos.pagina >= datos.paginas} onClick={() => ir({ pagina: datos.pagina + 1 })}>Siguiente</Button>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
