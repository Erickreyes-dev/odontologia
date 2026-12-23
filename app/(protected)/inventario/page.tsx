import { getSessionPermisos } from "@/auth";
import { PaginaCatalogo } from "@/components/catalogo";
import NoAcceso from "@/components/noAccess";
import { diaEnZona, esDia } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { InventarioClient } from "./components/InventarioClient";
import { getProductos, getUso } from "./datos";

type Params = Partial<Record<"ver" | "desde" | "hasta" | "nuevo" | "editar", string>>;

export default async function InventarioPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [permisos, params] = await Promise.all([getSessionPermisos(), searchParams]);
  if (!permisos?.includes("ver_inventario")) return <NoAcceso />;

  const zona = await getZonaClinica();
  const hoy = diaEnZona(new Date(), zona);
  const desde = esDia(params.desde) ? params.desde : `${hoy.slice(0, 8)}01`;
  const hasta = esDia(params.hasta) ? params.hasta : hoy;
  const verUso = params.ver === "uso" || Boolean(params.desde || params.hasta);
  const [productos, uso] = await Promise.all([getProductos(), verUso ? getUso(desde, hasta, zona) : null]);

  return (
    <PaginaCatalogo>
      <InventarioClient
        productos={productos}
        uso={uso}
        desde={desde}
        hasta={hasta}
        hoy={hoy}
        permisos={{ crear: permisos.includes("crear_inventario"), editar: permisos.includes("editar_inventario"), gastos: permisos.includes("ver_contabilidad") }}
        pedido={params.nuevo ? "nuevo" : (params.editar ?? null)}
      />
    </PaginaCatalogo>
  );
}
