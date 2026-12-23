import { getSessionPermisos } from "@/auth";
import { PaginaCatalogo } from "@/components/catalogo";
import NoAcceso from "@/components/noAccess";
import { ServiciosClient } from "./components/ServiciosClient";
import { getProfesionales, getServicios } from "./datos";

export default async function ServiciosPage({ searchParams }: { searchParams: Promise<{ nuevo?: string; editar?: string }> }) {
  const [permisos, params] = await Promise.all([getSessionPermisos(), searchParams]);
  if (!permisos?.includes("ver_servicios")) return <NoAcceso />;

  const crear = permisos.includes("crear_servicios");
  const editar = permisos.includes("editar_servicios");
  const [servicios, profesionales] = await Promise.all([getServicios(), crear || editar ? getProfesionales() : []]);

  return (
    <PaginaCatalogo>
      <ServiciosClient servicios={servicios} profesionales={profesionales} permisos={{ crear, editar }} pedido={params.nuevo ? "nuevo" : (params.editar ?? null)} />
    </PaginaCatalogo>
  );
}
