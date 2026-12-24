import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { notFound } from "next/navigation";
import { getSessionPermisos } from "@/auth";
import { getFinanciamientosPorPaciente } from "@/app/(protected)/pagos/actions";
import { diaGuardado, getAlertas } from "@/app/(protected)/pacientes/[id]/perfil/perfil-datos";
import { tieneOdontologia } from "@/lib/especialidad";
import { diaEnZona, edadTexto } from "@/lib/fecha-clinica";
import { esMedicoActivo, getMembrete, getRecetas } from "@/lib/recetas-datos";
import { getZonaClinica } from "@/lib/zona-clinica";
import { getSeguimientosPendientes } from "@/app/(protected)/planes-tratamiento/actions";
import {
  getArchivosConsulta,
  getCitaParaConsulta,
  getConsultaByCitaId,
  getOrdenActivaConsulta,
  getProductosActivos,
  getPromocionesActivas,
  getServiciosActivos,
  getSignosAnteriores,
} from "./actions";
import { ConsultaFormLoader } from "./components/ConsultaFormLoader";

interface ConsultaPageProps {
  params: Promise<{ id: string }>;
}

export default async function ConsultaPage({ params }: ConsultaPageProps) {
  if (!(await tienePermiso("ver_citas"))) return <NoAcceso />;

  const { id } = await params;
  const [cita, consulta, permisos] = await Promise.all([getCitaParaConsulta(id), getConsultaByCitaId(id), getSessionPermisos()]);

  if (!cita) {
    notFound();
  }

  const zona = await getZonaClinica();
  const { paciente } = cita;
  const veExpediente = permisos?.includes("ver_pacientes") ?? false;
  const [servicios, productos, seguimientos, financiamientos, promociones, archivosConsulta, orden, clinicaDental, anteriores, recetas, alertas, clinica, esMedico] = await Promise.all([
    getServiciosActivos(),
    getProductosActivos(),
    cita.paciente?.id ? getSeguimientosPendientes(cita.paciente.id) : [],
    cita.paciente?.id ? getFinanciamientosPorPaciente(cita.paciente.id) : [],
    getPromocionesActivas(consulta?.promocionId),
    consulta?.id ? getArchivosConsulta(consulta.id) : [],
    consulta?.id ? getOrdenActivaConsulta(consulta.id) : null,
    tieneOdontologia(),
    paciente ? getSignosAnteriores(paciente.id, cita.id, cita.fechaHora) : null,
    paciente ? getRecetas(paciente.id, zona) : [],
    paciente && veExpediente ? getAlertas(paciente.id) : null,
    getMembrete(),
    esMedicoActivo(),
  ]);

  const nacimiento = paciente?.fechaNacimiento ? diaGuardado(paciente.fechaNacimiento, zona) : null;
  // Lo ya marcado en un odontograma siempre se ve, aunque después cambie el médico o la clínica.
  const conPiezas = Boolean(consulta?.piezasTratadas?.length || consulta?.odontogramaDetalle?.length);

  return (
    <div className="-mx-2 -mb-2 min-h-[calc(100svh-3.75rem)] bg-slate-100/70 p-4 dark:bg-transparent">
      <div className="mx-auto max-w-[90rem]">
        <ConsultaFormLoader
          cita={cita}
          consulta={consulta}
          servicios={servicios}
          productos={productos}
          seguimientos={seguimientos.map((item) => ({ ...item, id: item.id ?? "" }))}
          financiamientos={financiamientos}
          promociones={promociones}
          archivosConsulta={archivosConsulta}
          orden={orden}
          puedeCobrar={permisos?.includes("ver_pagos") ?? false}
          odontologia={(clinicaDental && (cita.medico?.odontologia ?? true)) || conPiezas}
          edad={nacimiento ? edadTexto(nacimiento, diaEnZona(new Date(), zona)) : null}
          signosAnteriores={anteriores ? { dia: diaEnZona(anteriores.fecha, zona), signos: anteriores.signos } : null}
          recetas={{
            recetas,
            alergias: alertas ? { tieneExpediente: alertas.tieneExpediente, texto: alertas.alergias } : null,
            paciente: { nombre: paciente ? `${paciente.nombre} ${paciente.apellido}` : "", identidad: paciente?.identidad ?? null, nacimiento },
            clinica,
          }}
          puedeRecetar={esMedico && (permisos?.some((permiso) => permiso === "editar_citas" || permiso === "crear_citas") ?? false)}
        />
      </div>
    </div>
  );
}
