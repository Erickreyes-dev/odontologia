import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { getAccesosDelSitio } from "../../tenants/clinicas-datos";
import { Accesos } from "../components/Accesos";
import { PaginaSitio } from "../components/PaginaSitio";

export default async function AccesosPage() {
  if (!(await tienePermiso("gestionar_tenants"))) return <NoAcceso />;
  return (
    <PaginaSitio>
      <Accesos accesos={await getAccesosDelSitio()} />
    </PaginaSitio>
  );
}
