import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import { getCotizacionesByPaciente } from "@/app/(protected)/cotizaciones/actions";
import NoAcceso from "@/components/noAccess";
import { diaEnZona } from "@/lib/fecha-clinica";
import { prisma } from "@/lib/prisma";
import { getZonaClinica } from "@/lib/zona-clinica";
import { getArchivosPaciente, getConstanciasMedicasByPaciente, getPacienteById } from "../../actions";
import { PerfilPaciente } from "./components/PerfilPaciente";
import { citasClave, diaGuardado, edadEn, getAlertas, getCitasPerfil, getDineroPerfil, getNombres, getPlanesPerfil } from "./perfil-datos";
import { SECCIONES, type PermisosPerfil } from "./perfil-tipos";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ ver?: string | string[] }> };

export default async function PacientePerfilPage({ params, searchParams }: Props) {
  const [{ id }, { ver }, session] = await Promise.all([params, searchParams, getSession()]);
  const permisos = session?.Permiso ?? [];
  if (!session?.TenantId || !permisos.includes("ver_pacientes")) return <NoAcceso />;

  const zona = await getZonaClinica();
  const hoy = diaEnZona(new Date(), zona);
  const [paciente, historia, planes, dinero, alertas, cotizaciones, constancias, archivos, clinica, nombres] = await Promise.all([
    getPacienteById(id),
    getCitasPerfil(id, zona),
    getPlanesPerfil(id, zona),
    getDineroPerfil(id, hoy, zona),
    getAlertas(id),
    getCotizacionesByPaciente(id),
    getConstanciasMedicasByPaciente(id),
    getArchivosPaciente(id),
    prisma.tenant.findUnique({ where: { id: session.TenantId }, select: { contactoCorreo: true, telefono: true } }),
    getNombres(id),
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
      edad={nacimiento ? edadEn(nacimiento, hoy) : null}
      alertas={alertas}
      debe={dinero.debe}
      vencido={dinero.vencido}
      {...citasClave(historia.citas, hoy, zona)}
      inicial={SECCIONES.find((seccion) => seccion === ver) ?? "resumen"}
      hoy={hoy}
      paciente={{ ...paciente, id }}
      nacimiento={nacimiento}
      nombres={nombres}
      clinica={{ nombre: session.TenantNombre ?? "Clínica", correo: clinica?.contactoCorreo ?? null, telefono: clinica?.telefono ?? null }}
      puede={puede}
      citas={historia.citas}
      odontograma={historia.odontograma}
      piezasTratadas={historia.piezasTratadas}
      planes={planes}
      cotizaciones={cotizaciones.map((cotizacion) => ({ ...cotizacion, dia: diaGuardado(cotizacion.fecha, zona) }))}
      pendiente={dinero.pendiente}
      pagos={dinero.pagos}
      financiamientos={dinero.financiamientos}
      constancias={constancias.map((constancia) => ({ id: constancia.id, dia: diaEnZona(constancia.fechaGeneracion, zona), motivo: constancia.motivo, diasReposo: constancia.diasReposo, medico: constancia.medicoNombre }))}
      archivos={archivos}
    />
  );
}
