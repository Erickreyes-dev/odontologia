import NoAcceso from "@/components/noAccess";
import { tienePermiso } from "@/lib/authz";
import { notFound } from "next/navigation";
import { getSessionPermisos } from "@/auth";
import { getFinanciamientosPorPaciente } from "@/app/(protected)/pagos/actions";
import { getSeguimientosPendientes } from "@/app/(protected)/planes-tratamiento/actions";
import {
  getArchivosConsulta,
  getCitaParaConsulta,
  getConsultaByCitaId,
  getOrdenActivaConsulta,
  getProductosActivos,
  getPromocionesActivas,
  getServiciosActivos,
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

  const [servicios, productos, seguimientos, financiamientos, promociones, archivosConsulta, orden] = await Promise.all([
    getServiciosActivos(),
    getProductosActivos(),
    cita.paciente?.id ? getSeguimientosPendientes(cita.paciente.id) : [],
    cita.paciente?.id ? getFinanciamientosPorPaciente(cita.paciente.id) : [],
    getPromocionesActivas(consulta?.promocionId),
    consulta?.id ? getArchivosConsulta(consulta.id) : [],
    consulta?.id ? getOrdenActivaConsulta(consulta.id) : null,
  ]);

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
        />
      </div>
    </div>
  );
}
