import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { getCotizacionesByPaciente } from "@/app/(protected)/cotizaciones/actions";
import NoAcceso from "@/components/noAccess";
import { getControlesPendientes } from "@/lib/controles-datos";
import { tieneConsultaGeneral, tieneOdontologia } from "@/lib/especialidad";
import { getOrdenesExamen } from "@/lib/examenes-datos";
import { diaEnZona, edadTexto } from "@/lib/fecha-clinica";
import { getMembrete, getRecetas } from "@/lib/recetas-datos";
import { getReferencias } from "@/lib/referencias-datos";
import { getZonaClinica } from "@/lib/zona-clinica";
import { getArchivosPaciente, getConstanciasMedicasByPaciente, getPacienteById } from "../../actions";
import { PerfilPaciente } from "./components/PerfilPaciente";
import { citasClave, diaGuardado, getAlertas, getCitasPerfil, getDineroPerfil, getNombres, getPlanesPerfil, getVacunas } from "./perfil-datos";
import { SECCIONES, type PermisosPerfil } from "./perfil-tipos";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ ver?: string | string[] }> };

export default async function PacientePerfilPage({ params, searchParams }: Props) {
  const [{ id }, { ver }, session] = await Promise.all([params, searchParams, getSession()]);
  const permisos = session?.Permiso ?? [];
  if (!session?.TenantId || !permisos.includes("ver_pacientes")) return <NoAcceso />;

  const zona = await getZonaClinica();
  const hoy = diaEnZona(new Date(), zona);
  const [paciente, historia, planes, dinero, alertas, cotizaciones, constancias, archivos, clinica, nombres, recetas, odontologia, ordenesExamen, consultaGeneral, referencias, vacunas, controles] = await Promise.all([
    getPacienteById(id),
    getCitasPerfil(id, zona),
    getPlanesPerfil(id, zona),
    getDineroPerfil(id, hoy, zona),
    getAlertas(id),
    getCotizacionesByPaciente(id),
    getConstanciasMedicasByPaciente(id),
    getArchivosPaciente(id),
    getMembrete(),
    getNombres(id),
    getRecetas(id, zona),
    tieneOdontologia(),
    getOrdenesExamen({ pacienteId: id }, zona),
    tieneConsultaGeneral(),
    getReferencias({ pacienteId: id }, zona),
    getVacunas(id),
    getControlesPendientes(zona, id),
  ]);
  if (!paciente || !nombres) redirect("/pacientes");

  const puede: PermisosPerfil = {
    editar: permisos.includes("editar_pacientes"),
    constancias: permisos.includes("editar_pacientes") || permisos.includes("crear_pacientes"),
    verCitas: permisos.includes("ver_citas"),
    crearCitas: permisos.includes("ver_citas") && permisos.includes("crear_citas"),
    editarCitas: permisos.includes("ver_citas") && permisos.includes("editar_citas"),
    verPlanes: permisos.includes("ver_planes_tratamiento"),
    crearPlanes: permisos.includes("crear_planes_tratamiento"),
    editarPlanes: permisos.includes("editar_planes_tratamiento"),
    crearCotizaciones: permisos.includes("crear_cotizaciones"),
    editarCotizaciones: permisos.includes("editar_cotizaciones"),
    verCobros: permisos.includes("ver_pagos"),
  };

  const nacimiento = paciente.fechaNacimiento ? diaGuardado(paciente.fechaNacimiento, zona) : null;

  return (
    <PerfilPaciente
      edad={nacimiento ? edadTexto(nacimiento, hoy) : null}
      alertas={alertas}
      debe={dinero.debe}
      vencido={dinero.vencido}
      {...citasClave(historia.citas, hoy, zona)}
      inicial={SECCIONES.find((seccion) => seccion === ver) ?? "resumen"}
      hoy={hoy}
      paciente={{ ...paciente, id }}
      nacimiento={nacimiento}
      nombres={nombres}
      clinica={clinica}
      odontologia={odontologia}
      consultaGeneral={consultaGeneral}
      referencias={referencias}
      vacunas={vacunas}
      control={controles[0]?.dia ?? null}
      recetas={recetas}
      ordenesExamen={ordenesExamen}
      puede={puede}
      citas={historia.citas}
      odontograma={historia.odontograma}
      piezasTratadas={historia.piezasTratadas}
      planes={planes}
      cotizaciones={cotizaciones.map((cotizacion) => ({ ...cotizacion, dia: diaGuardado(cotizacion.fecha, zona) }))}
      pendiente={dinero.pendiente}
      pagos={dinero.pagos}
      financiamientos={dinero.financiamientos}
      constancias={constancias}
      archivos={archivos}
    />
  );
}
