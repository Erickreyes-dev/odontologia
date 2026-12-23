import { getSessionPermisos } from "@/auth";
import { PaginaCatalogo } from "@/components/catalogo";
import NoAcceso from "@/components/noAccess";
import { SegurosClient } from "./components/SegurosClient";
import { getSeguros } from "./datos";

export default async function SegurosPage({ searchParams }: { searchParams: Promise<{ nuevo?: string; editar?: string }> }) {
  const [permisos, params] = await Promise.all([getSessionPermisos(), searchParams]);
  if (!permisos?.includes("ver_seguros")) return <NoAcceso />;

  return (
    <PaginaCatalogo>
      <SegurosClient
        seguros={await getSeguros()}
        permisos={{ crear: permisos.includes("crear_seguros"), editar: permisos.includes("editar_seguros") }}
        pedido={params.nuevo ? "nuevo" : (params.editar ?? null)}
      />
    </PaginaCatalogo>
  );
}
