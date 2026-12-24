import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { PaginaSitio } from "../components/PaginaSitio";
import { getTransferencias } from "./actions";
import { Transferencias } from "./Transferencias";

export default async function TransferenciasPage() {
  if (!(await tienePermiso("gestionar_tenants"))) return <NoAcceso />;
  return (
    <PaginaSitio>
      <Transferencias {...(await getTransferencias())} />
    </PaginaSitio>
  );
}
