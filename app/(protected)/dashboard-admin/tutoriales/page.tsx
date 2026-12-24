import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { getTutoriales } from "@/lib/tutoriales-datos";
import { PaginaSitio } from "../components/PaginaSitio";
import { AdministrarTutoriales } from "./AdministrarTutoriales";

export default async function TutorialesDelSitioPage() {
  if (!(await tienePermiso("gestionar_tenants"))) return <NoAcceso />;
  return (
    <PaginaSitio>
      <AdministrarTutoriales tutoriales={await getTutoriales({ ocultos: true })} />
    </PaginaSitio>
  );
}
