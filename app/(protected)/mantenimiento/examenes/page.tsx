import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { getListaExamenes } from "@/lib/examenes-datos";
import { ListaExamenes } from "./components/ListaExamenes";

export default async function ListaExamenesPage() {
  if (!(await tienePermiso("crear_pacientes"))) return <NoAcceso />;
  return (
    <div className="mx-auto max-w-5xl px-2 py-6 sm:px-4">
      <h1 className="font-[family-name:var(--font-landing)] text-3xl font-semibold tracking-tight">Lista de exámenes</h1>
      <p className="mt-1 max-w-2xl text-muted-foreground">Lo que el médico ve al hacer una orden. Desmarca lo que no usan. Las órdenes ya hechas no cambian.</p>
      <ListaExamenes inicial={await getListaExamenes()} />
    </div>
  );
}
