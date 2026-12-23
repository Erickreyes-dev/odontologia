import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { PaginaSitio } from "../dashboard-admin/components/PaginaSitio";
import { getPaquetes } from "./actions";
import { Paquetes } from "./components/Paquetes";

export default async function PaquetesPage() {
  if (!(await tienePermiso("ver_paquetes"))) return <NoAcceso />;
  const [paquetes, puedeGestionar] = await Promise.all([getPaquetes(), tienePermiso("gestionar_paquetes")]);
  return (
    <PaginaSitio>
      <Paquetes paquetes={paquetes} puedeGestionar={puedeGestionar} />
    </PaginaSitio>
  );
}
