"use server";

import { format } from "date-fns";
import { requirePermission } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma";
import { tenantWhere } from "@/lib/tenant-query";

export type ReservacionCita = {
  id: string;
  /** Día que pidió el paciente. */
  dia: string;
  nombrePaciente: string;
  correoPaciente: string;
  telefonoPaciente: string;
  motivo: string;
  createAt: Date;
  estado: "Agendada" | "Respondida" | "Sin responder";
};

export async function getReservacionesCitas(): Promise<ReservacionCita[]> {
  await requirePermission("ver_citas");
  const solicitudes = await prisma.solicitudCitaPublica.findMany({
    where: await tenantWhere<Prisma.SolicitudCitaPublicaWhereInput>(),
    orderBy: [{ createAt: "desc" }, { fechaSolicitada: "asc" }],
  });

  return solicitudes.map((solicitud) => ({
    id: solicitud.id,
    // La página pública guarda el día a medianoche del servidor, así que se lee en esa misma zona.
    dia: format(solicitud.fechaSolicitada, "yyyy-MM-dd"),
    nombrePaciente: solicitud.nombrePaciente,
    correoPaciente: solicitud.correoPaciente,
    telefonoPaciente: solicitud.telefonoPaciente,
    motivo: solicitud.motivo,
    createAt: solicitud.createAt,
    estado: solicitud.citaId ? "Agendada" : solicitud.atendidaAt ? "Respondida" : "Sin responder",
  }));
}
