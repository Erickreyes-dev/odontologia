import { getSession } from "@/auth";
import NoAcceso from "@/components/noAccess";
import { diaEnZona } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { PacientesClient } from "./components/PacientesClient";
import { getPaginaPacientes, getResumenPacientes } from "./lista-datos";
import { GENEROS, ORDENES, VISTAS, type FiltrosPacientes } from "./lista-tipos";

type Params = Partial<Record<"ver" | "buscar" | "genero" | "orden" | "pagina", string | string[]>>;

export default async function PacientesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [params, session] = await Promise.all([searchParams, getSession()]);
  const permisos = session?.Permiso ?? [];
  if (!session?.TenantId || !permisos.includes("ver_pacientes")) return <NoAcceso />;

  const texto = (clave: keyof Params) => (typeof params[clave] === "string" ? params[clave] : "");
  const filtros: FiltrosPacientes = {
    vista: VISTAS.find((vista) => vista === texto("ver")) ?? "todos",
    buscar: texto("buscar").trim().slice(0, 100),
    genero: GENEROS.find((genero) => genero === texto("genero")) ?? "",
    orden: ORDENES.find(({ valor }) => valor === texto("orden"))?.valor ?? "nombre",
    pagina: Math.max(1, Math.trunc(Number(texto("pagina"))) || 1),
  };
  const zona = await getZonaClinica();
  const hoy = diaEnZona(new Date(), zona);
  const [datos, resumen] = await Promise.all([getPaginaPacientes(filtros, zona), getResumenPacientes(hoy, zona)]);

  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-[90rem]">
        <PacientesClient
          datos={datos}
          resumen={resumen}
          filtros={filtros}
          hoy={hoy}
          puede={{
            crear: permisos.includes("crear_pacientes"),
            editar: permisos.includes("editar_pacientes"),
            agendar: permisos.includes("ver_citas") && permisos.includes("crear_citas"),
          }}
        />
      </div>
    </div>
  );
}
