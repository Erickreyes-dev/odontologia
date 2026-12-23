import { getSessionPermisos } from "@/auth";
import NoAcceso from "@/components/noAccess";
import { diaEnZona, esDia, horaEnZona, sumarDias } from "@/lib/fecha-clinica";
import { getZonaClinica } from "@/lib/zona-clinica";
import { getSeguimientoContextoParaCita } from "./actions";
import { getCitaAgenda, getCitasEntre, getDiasConCitas, getDoctoresAgenda, getListaCitas, getSolicitudesSinResponder } from "./agenda-datos";
import { VISTAS, type InicioFormulario, type Vista } from "./agenda-tipos";
import { AgendaClient } from "./components/AgendaClient";
import { rejillaMes } from "./rejilla-mes";
import { ESTADOS_CITA } from "./schema";

type Params = Partial<
  Record<"vista" | "fecha" | "desde" | "hasta" | "buscar" | "estado" | "pagina" | "nueva" | "editar" | "pacienteId" | "seguimientoId", string | string[]>
>;

export default async function CitasPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [params, permisos] = await Promise.all([searchParams, getSessionPermisos()]);

  if (!permisos?.includes("ver_citas")) {
    return <NoAcceso />;
  }

  const texto = (clave: keyof Params) => (typeof params[clave] === "string" ? params[clave] : "");
  const zona = await getZonaClinica();
  const ahora = new Date();
  const hoy = diaEnZona(ahora, zona);
  const puede = { crear: permisos.includes("crear_citas"), editar: permisos.includes("editar_citas"), crearPacientes: permisos.includes("crear_pacientes") };

  const citaEditar = puede.editar && texto("editar") ? await getCitaAgenda(texto("editar"), zona) : null;
  const seguimiento = puede.crear && texto("seguimientoId") ? await getSeguimientoContextoParaCita(texto("seguimientoId")) : null;
  const inicio: InicioFormulario | null = citaEditar
    ? { cita: citaEditar }
    : puede.crear && texto("nueva")
      ? { dia: hoy, pacienteId: seguimiento?.pacienteId ?? texto("pacienteId"), motivo: seguimiento?.motivo, seguimientoId: seguimiento?.id }
      : null;

  const vista: Vista = VISTAS.find((opcion) => opcion === texto("vista")) ?? "dia";
  const fecha = citaEditar?.dia ?? (esDia(params.fecha) ? params.fecha : hoy);
  const mes = rejillaMes(fecha);
  const desde = esDia(params.desde) ? params.desde : hoy;
  const hasta = esDia(params.hasta) ? params.hasta : sumarDias(hoy, 6);

  const [citas, lista, medicos, solicitudes, diasConCitas] = await Promise.all([
    vista === "dia" ? getCitasEntre(fecha, fecha, zona) : vista === "mes" ? getCitasEntre(mes[0], mes[mes.length - 1], zona) : [],
    vista === "lista"
      ? getListaCitas(
          {
            desde,
            hasta: hasta < desde ? desde : hasta,
            buscar: texto("buscar").slice(0, 100),
            estado: ESTADOS_CITA.find(({ value }) => value === texto("estado"))?.value ?? "",
            pagina: Math.max(1, Math.trunc(Number(texto("pagina"))) || 1),
          },
          zona,
        )
      : null,
    vista === "dia" ? getDoctoresAgenda() : [],
    vista === "dia" ? getSolicitudesSinResponder() : [],
    vista === "dia" ? getDiasConCitas(mes[0], mes[mes.length - 1], zona) : [],
  ]);

  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-[90rem]">
        <AgendaClient
          // Con otra cita o paciente en la dirección, el formulario empieza de cero.
          key={[texto("nueva"), texto("editar"), texto("pacienteId"), texto("seguimientoId")].join("|")}
          vista={vista}
          fecha={fecha}
          hoy={hoy}
          ahora={horaEnZona(ahora, zona)}
          zona={zona}
          citas={citas}
          lista={lista}
          medicos={medicos}
          solicitudes={solicitudes}
          diasConCitas={diasConCitas}
          permisos={puede}
          inicio={inicio}
        />
      </div>
    </div>
  );
}
