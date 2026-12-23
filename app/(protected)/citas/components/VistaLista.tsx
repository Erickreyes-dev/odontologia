"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { ExportExcelButton } from "@/components/export-excel-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { hora12, sumarDias, sumarMeses, textoDia } from "@/lib/fecha-clinica";
import { cn } from "@/lib/utils";
import { getFilasExcel } from "../agenda-actions";
import type { CitaAgenda, FiltrosLista, ListaCitas } from "../agenda-tipos";
import { ESTADOS_CITA } from "../schema";
import { EstadoCita } from "./estado-cita";

export function VistaLista({ lista, hoy, onVer }: { lista: ListaCitas; hoy: string; onVer: (cita: CitaAgenda) => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [buscar, setBuscar] = useState(lista.buscar);
  const { desde, hasta, estado, pagina, paginas, total, citas } = lista;

  const filtrar = (cambios: Partial<FiltrosLista>) => {
    const filtros = { desde, hasta, buscar, estado, pagina: 1, ...cambios };
    // Un rango al revés no daría resultados: se corrige moviendo el otro extremo.
    if (filtros.desde > filtros.hasta) {
      if (cambios.hasta) filtros.desde = filtros.hasta;
      else filtros.hasta = filtros.desde;
    }
    const params = new URLSearchParams({ vista: "lista", desde: filtros.desde, hasta: filtros.hasta });
    if (filtros.buscar.trim()) params.set("buscar", filtros.buscar.trim());
    if (filtros.estado) params.set("estado", filtros.estado);
    if (filtros.pagina > 1) params.set("pagina", String(filtros.pagina));
    router.replace(`${pathname}?${params}`, { scroll: false });
  };

  const filtrarRef = useRef(filtrar);
  filtrarRef.current = filtrar;
  useEffect(() => {
    if (buscar.trim() === lista.buscar) return;
    const espera = setTimeout(() => filtrarRef.current({ buscar }), 350);
    return () => clearTimeout(espera);
  }, [buscar, lista.buscar]);

  const inicioMes = `${hoy.slice(0, 7)}-01`;
  const rangos = [
    { nombre: "Hoy", desde: hoy, hasta: hoy },
    { nombre: "Próximos 7 días", desde: hoy, hasta: sumarDias(hoy, 6) },
    { nombre: "Este mes", desde: inicioMes, hasta: sumarDias(sumarMeses(inicioMes, 1), -1) },
    { nombre: "Mes pasado", desde: sumarMeses(inicioMes, -1), hasta: sumarDias(inicioMes, -1) },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Buscar cita"
            placeholder="Paciente, doctor o motivo"
            value={buscar}
            onChange={(event) => setBuscar(event.target.value)}
            className="h-10 bg-background pl-9"
          />
        </div>
        <div className="flex items-end gap-2">
          {(["desde", "hasta"] as const).map((extremo) => (
            <div key={extremo} className="space-y-1">
              <Label htmlFor={extremo} className="text-xs text-muted-foreground">{extremo === "desde" ? "Desde" : "Hasta"}</Label>
              <Input
                id={extremo}
                type="date"
                value={lista[extremo]}
                onChange={(event) => event.target.value && filtrar({ [extremo]: event.target.value })}
                className="h-10 w-[9.5rem] bg-background"
              />
            </div>
          ))}
        </div>
        <Select value={estado || "todas"} onValueChange={(valor) => filtrar({ estado: valor === "todas" ? "" : valor })}>
          <SelectTrigger aria-label="Estado" className="h-10 w-44 bg-background">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todos los estados</SelectItem>
            {ESTADOS_CITA.map(({ value, label }) => (
              <SelectItem key={value} value={value}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="lg:ml-auto [&_button]:h-10">
          <ExportExcelButton data={[]} fileName={`citas-${desde}-a-${hasta}`} getData={() => getFilasExcel({ desde, hasta, buscar, estado })} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {rangos.map((rango) => {
          const activo = rango.desde === desde && rango.hasta === hasta;
          return (
            <button
              key={rango.nombre}
              type="button"
              aria-pressed={activo}
              onClick={() => filtrar({ desde: rango.desde, hasta: rango.hasta })}
              className={cn(
                "h-9 rounded-full border bg-background px-3.5 text-sm font-medium hover:border-cyan-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-600",
                activo && "border-cyan-700 bg-cyan-50 text-cyan-900 dark:border-cyan-400 dark:bg-cyan-950 dark:text-cyan-100",
              )}
            >
              {rango.nombre}
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl border bg-background">
        {citas.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">No hay citas con esos filtros.</p>
        ) : (
          <ul className="divide-y">
            {citas.map((cita, i) => (
              <li key={cita.id}>
                {i === 0 || citas[i - 1].dia !== cita.dia ? (
                  <h2 className="border-b bg-slate-50 px-4 py-2 text-[13px] font-semibold first-letter:uppercase dark:bg-slate-900/60">
                    {textoDia(cita.dia, "EEEE d 'de' MMMM yyyy")}
                  </h2>
                ) : null}
                <button
                  type="button"
                  onClick={() => onVer(cita)}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-0.5 px-4 py-3 text-left text-sm hover:bg-accent/60 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-600 md:grid-cols-[6rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,0.8fr)_6rem]"
                >
                  <span className="font-medium tabular-nums">{hora12(cita.hora)}</span>
                  <span className="row-start-2 min-w-0 md:row-start-auto">
                    <span data-no-auto-translate="true" className={cn("block truncate font-semibold", cita.estado === "cancelada" && "font-medium text-muted-foreground line-through")}>
                      {cita.paciente}
                    </span>
                    <span className="block truncate text-muted-foreground">{cita.motivo || "Sin motivo"}</span>
                  </span>
                  <span className="col-span-2 truncate text-muted-foreground md:col-span-1 md:text-foreground">{cita.medico}</span>
                  <span className="hidden truncate text-muted-foreground md:block">{cita.consultorio}</span>
                  <EstadoCita estado={cita.estado} className="col-start-2 row-start-1 md:col-start-auto md:row-start-auto" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p>{total === 1 ? "1 cita" : `${total} citas`}</p>
        {paginas > 1 ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={pagina <= 1} onClick={() => filtrar({ pagina: pagina - 1 })}>Anterior</Button>
            <span className="tabular-nums">Página {pagina} de {paginas}</span>
            <Button variant="outline" size="sm" disabled={pagina >= paginas} onClick={() => filtrar({ pagina: pagina + 1 })}>Siguiente</Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
