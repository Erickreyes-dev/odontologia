import { getSession, getSessionPermisos } from "@/auth";
import HeaderComponent from "@/components/HeaderComponent";
import NoAcceso from "@/components/noAccess";
import { User } from "lucide-react";
import { redirect } from "next/navigation";
import { getArchivosPaciente, getConstanciasMedicasByPaciente, getConsultasResumenByPaciente, getPacienteById } from "../../actions";
import { getCitasByPaciente } from "@/app/(protected)/citas/actions";
import { getCotizacionesByPaciente } from "@/app/(protected)/cotizaciones/actions";
import { getPlanesByPaciente } from "@/app/(protected)/planes-tratamiento/actions";
import { getFinanciamientosPorPaciente, getPagosByPaciente } from "@/app/(protected)/pagos/actions";
import { PacientePerfil } from "./components/paciente-perfil";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";

export default async function PacientePerfilPage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  const params = await props.params;
  const permisos = await getSessionPermisos();
  const session = await getSession();

  if (!permisos?.includes("ver_pacientes")) {
    return <NoAcceso />;
  }

  const [paciente, citas, cotizaciones, planes, pagos, financiamientos, constancias, archivosPaciente, consultas] = await Promise.all([
    getPacienteById(params.id),
    getCitasByPaciente(params.id),
    getCotizacionesByPaciente(params.id),
    getPlanesByPaciente(params.id),
    getPagosByPaciente(params.id),
    getFinanciamientosPorPaciente(params.id),
    getConstanciasMedicasByPaciente(params.id),
    getArchivosPaciente(params.id),
    getConsultasResumenByPaciente(params.id),
  ]);

  const consultasConOdontograma = await prisma.consulta.findMany({
    where: {
      cita: {
        pacienteId: params.id,
      },
      piezasTratadas: {
        not: null,
      },
    },
    select: {
      id: true,
      piezasTratadas: true,
      odontogramaDetalle: true,
      fechaConsulta: true,
      cita: { select: { fechaHora: true } },
    },
  });

  const fechaDe = (consulta: (typeof consultasConOdontograma)[number]) => consulta.fechaConsulta ?? consulta.cita.fechaHora;

  // Del registro más reciente al más antiguo: el odontograma muestra el último estado de cada cara.
  const odontogramaDetalleHistorico = [...consultasConOdontograma]
    .sort((a, b) => fechaDe(b).getTime() - fechaDe(a).getTime())
    .flatMap((consulta) => {
    if (!consulta.odontogramaDetalle) return [];
    try {
      const parsed = JSON.parse(consulta.odontogramaDetalle);
      const fecha = fechaDe(consulta).toISOString();
      return Array.isArray(parsed) ? parsed.map((entry) => ({ ...entry, fecha })).reverse() : [];
    } catch {
      return [];
    }
  });

  const piezasTratadasHistoricas = Array.from(
    new Set(
      consultasConOdontograma.flatMap((consulta) => {
        if (!consulta.piezasTratadas) return [];
        try {
          const parsed = JSON.parse(consulta.piezasTratadas);
          if (!Array.isArray(parsed)) return [];
          return parsed.filter((piece): piece is number => typeof piece === "number");
        } catch {
          return [];
        }
      })
    )
  ).sort((a, b) => a - b);

  if (!paciente) {
    redirect("/pacientes");
  }

  const seguro = paciente.seguroId 
    ? await prisma.seguro.findFirst({ where: await tenantWhere<Prisma.SeguroWhereInput>({ id: paciente.seguroId }), select: { nombre: true } })
    : null;

  const tenantContactInfo = session?.TenantId
    ? await prisma.tenant.findUnique({
        where: { id: session.TenantId },
        select: { contactoCorreo: true, telefono: true },
      })
    : null;

  const clinicInfo = {
    nombre: session?.TenantNombre ?? "Clinica",
    correo: tenantContactInfo?.contactoCorreo ?? null,
    telefono: tenantContactInfo?.telefono ?? null,
  };

  return (
    <div className="container mx-auto py-2">
      <HeaderComponent
        Icon={User}
        description="Perfil del paciente con su informacion y citas."
        screenName="Perfil del Paciente"
      />
      <PacientePerfil 
        paciente={paciente} 
        citas={citas} 
        cotizaciones={cotizaciones}
        planes={planes}
        pagos={pagos}
        financiamientos={financiamientos}
        seguroNombre={seguro?.nombre}
        clinicInfo={clinicInfo}
        constancias={constancias}
        piezasTratadasHistoricas={piezasTratadasHistoricas}
        odontogramaDetalleHistorico={odontogramaDetalleHistorico}
        archivosPaciente={archivosPaciente}
        consultas={consultas}
      />
    </div>
  );
}
