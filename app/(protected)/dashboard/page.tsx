import { getSessionPermisos } from "@/auth";
import NoAcceso from "@/components/noAccess";
import { diaEnZona } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { Inicio } from "./components/Inicio";
import { getCuotasPendientes, getHoy, getPeriodo, getTendencia, rangoAnterior } from "./inicio-datos";
import { leerRango } from "./inicio-tipos";

type Params = Partial<Record<"desde" | "hasta", string | string[]>>;

export default async function InicioPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [params, permisos] = await Promise.all([searchParams, getSessionPermisos()]);
  if (!permisos?.includes("ver_pagos")) return <NoAcceso />;

  const zona = await getZonaClinica();
  const hoy = diaEnZona(new Date(), zona);
  const rango = leerRango(params.desde, params.hasta, hoy);
  const [dia, periodo, tendencia, cuotas] = await Promise.all([
    getHoy(hoy, zona, permisos.includes("ver_citas")),
    getPeriodo(rango, hoy, zona),
    getTendencia(hoy, zona),
    getCuotasPendientes(hoy, zona),
  ]);

  return <Inicio hoy={hoy} permisos={permisos} rango={rango} anterior={rangoAnterior(rango)} dia={dia} periodo={periodo} tendencia={tendencia} cuotas={cuotas} />;
}
