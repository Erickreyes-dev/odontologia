"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Cifra } from "@/components/catalogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sumarDias, sumarMeses } from "@/lib/fecha-clinica";
import type { UsoProducto } from "../schema";

export function UsoEnConsultas({ uso, desde, hasta, hoy }: { uso: UsoProducto[]; desde: string; hasta: string; hoy: string }) {
  const router = useRouter();
  const [rango, setRango] = useState({ desde, hasta });
  const ver = (nuevo: { desde: string; hasta: string }) => {
    setRango(nuevo);
    if (nuevo.desde && nuevo.hasta && nuevo.desde <= nuevo.hasta) router.replace(`/inventario?ver=uso&desde=${nuevo.desde}&hasta=${nuevo.hasta}`, { scroll: false });
  };

  const inicioDeMes = `${hoy.slice(0, 8)}01`;
  const atajos = [
    { nombre: "Este mes", desde: inicioDeMes, hasta: hoy },
    { nombre: "Mes pasado", desde: sumarMeses(inicioDeMes, -1), hasta: sumarDias(inicioDeMes, -1) },
    { nombre: "Últimos 90 días", desde: sumarDias(hoy, -89), hasta: hoy },
  ];
  const mayor = uso[0]?.total ?? 0;

  return (
    <>
      <div className="mb-3 mt-4 flex flex-wrap items-end gap-x-10 gap-y-3">
        <Cifra titulo="Productos usados" principal>{uso.length}</Cifra>
        <div className="flex w-full flex-wrap items-end gap-2 sm:ml-auto sm:w-auto">
          <div className="flex flex-wrap gap-1">
            {atajos.map(({ nombre, ...dias }) => {
              const elegido = dias.desde === desde && dias.hasta === hasta;
              return (
                <Button key={nombre} type="button" variant={elegido ? "secondary" : "ghost"} className="h-10 px-3" aria-pressed={elegido} onClick={() => ver(dias)}>
                  {nombre}
                </Button>
              );
            })}
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
            <div className="space-y-1">
              <Label htmlFor="uso-desde" className="text-sm font-normal text-muted-foreground">Desde</Label>
              <Input id="uso-desde" type="date" max={hoy} value={rango.desde} onChange={(event) => ver({ ...rango, desde: event.target.value })} className="h-10 bg-background" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="uso-hasta" className="text-sm font-normal text-muted-foreground">Hasta</Label>
              <Input id="uso-hasta" type="date" max={hoy} value={rango.hasta} onChange={(event) => ver({ ...rango, hasta: event.target.value })} className="h-10 bg-background" />
            </div>
          </div>
        </div>
      </div>
      {rango.desde > rango.hasta ? <p role="alert" className="mb-3 text-sm text-red-700 dark:text-red-400">La fecha final es anterior a la inicial.</p> : null}

      {uso.length ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-background">
          {uso.map((producto) => (
            <li key={producto.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1.5 px-4 py-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_8rem] md:items-center">
              <div className="min-w-0">
                <h3 data-no-auto-translate="true" className="break-words text-[15px] font-semibold">{producto.nombre}</h3>
                <p className="text-sm text-muted-foreground">
                  {producto.consultas === 1 ? "En 1 consulta" : `En ${producto.consultas} consultas`}
                  {producto.servicios.length ? <span data-no-auto-translate="true">: {producto.servicios.map((servicio) => `${servicio.nombre} (${servicio.cantidad})`).join(", ")}</span> : null}
                </p>
              </div>
              <div aria-hidden className="col-span-2 row-start-2 h-2 rounded-r bg-slate-100 md:col-span-1 md:row-start-auto dark:bg-slate-800">
                <div className="h-full rounded-r bg-cyan-700 dark:bg-cyan-400" style={{ width: `${Math.max((producto.total / mayor) * 100, 1)}%` }} />
              </div>
              <p className="col-start-2 row-start-1 text-right text-sm md:col-start-auto md:row-start-auto">
                <span className="font-[family-name:var(--font-landing)] text-lg font-semibold tabular-nums">{producto.total}</span>
                {producto.unidad ? <span data-no-auto-translate="true" className="text-muted-foreground"> {producto.unidad}</span> : null}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border bg-background px-4 py-12 text-center text-sm text-muted-foreground">No se usaron productos en las consultas de esos días.</p>
      )}
    </>
  );
}
