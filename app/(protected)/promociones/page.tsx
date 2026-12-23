import { getSessionPermisos } from "@/auth";
import { PaginaCatalogo } from "@/components/catalogo";
import NoAcceso from "@/components/noAccess";
import { PromocionesClient } from "./components/PromocionesClient";
import { getPromociones, getServiciosParaPromocion } from "./datos";

export default async function PromocionesPage({ searchParams }: { searchParams: Promise<{ nuevo?: string; editar?: string }> }) {
  const [permisos, params] = await Promise.all([getSessionPermisos(), searchParams]);
  if (!permisos?.includes("ver_promociones")) return <NoAcceso />;

  const crear = permisos.includes("crear_promociones");
  const editar = permisos.includes("editar_promociones");
  const [promociones, servicios] = await Promise.all([getPromociones(), crear || editar ? getServiciosParaPromocion() : []]);

  return (
    <PaginaCatalogo>
      <PromocionesClient promociones={promociones} servicios={servicios} permisos={{ crear, editar }} pedido={params.nuevo ? "nuevo" : (params.editar ?? null)} />
    </PaginaCatalogo>
  );
}
