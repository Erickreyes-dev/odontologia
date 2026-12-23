import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { SUPPORTED_COUNTRIES } from "@/lib/country-currency";
import { buildTenantPublicUrl } from "@/lib/tenant-url";
import { PaginaSitio } from "../dashboard-admin/components/PaginaSitio";
import { getClinicas, getPaquetesParaElegir } from "./clinicas-datos";
import { FILTROS } from "./clinicas-tipos";
import { ClinicasLista } from "./components/ClinicasLista";
import { NuevaClinica } from "./components/NuevaClinica";

export default async function ClinicasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await tienePermiso("ver_tenants"))) return <NoAcceso />;

  const params = await searchParams;
  const texto = (clave: string) => (typeof params[clave] === "string" ? params[clave] : "");
  const buscar = texto("buscar").trim().slice(0, 100);
  const estado = FILTROS.find((filtro) => filtro.value === texto("estado"))?.value ?? "todas";
  const puedeGestionar = await tienePermiso("gestionar_tenants");

  const [datos, paquetes] = await Promise.all([
    getClinicas({ buscar, estado, pagina: Math.trunc(Number(texto("pagina"))) || 1 }),
    puedeGestionar ? getPaquetesParaElegir() : [],
  ]);

  return (
    <PaginaSitio>
      <ClinicasLista
        datos={datos}
        buscar={buscar}
        estado={estado}
        accion={puedeGestionar ? <NuevaClinica paquetes={paquetes} paises={SUPPORTED_COUNTRIES} dominio={buildTenantPublicUrl("x").replace(/^https?:\/\/x\./, "")} /> : null}
      />
    </PaginaSitio>
  );
}
