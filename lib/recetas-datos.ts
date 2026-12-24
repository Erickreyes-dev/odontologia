import "server-only";

import { diaEnZona } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { medicamentoSchema, type RecetaGuardada } from "@/lib/recetas";
import { mediaUrl } from "@/lib/s3";
import { getSession } from "@/auth";
import { tenantWhere } from "@/lib/tenant-query";
import { getTenantContext } from "@/lib/tenant";

/** Quien llama comprueba el permiso. Devuelve las recetas del paciente en esta clínica, la más reciente primero. */
export async function getRecetas(pacienteId: string, zona: string): Promise<(RecetaGuardada & { citaId: string | null })[]> {
  const recetas = await prisma.receta.findMany({
    where: await tenantWhere<Prisma.RecetaWhereInput>({ pacienteId }),
    include: { medico: { select: { numeroColegiado: true, profesion: { select: { nombre: true } }, empleado: { select: { nombre: true, apellido: true } } } } },
    orderBy: { fecha: "desc" },
  });
  return recetas.map((receta) => ({
    id: receta.id,
    citaId: receta.citaId,
    dia: diaEnZona(receta.fecha, zona),
    medico: `${receta.medico.empleado.nombre} ${receta.medico.empleado.apellido}`.trim(),
    profesion: receta.medico.profesion.nombre,
    colegiado: receta.medico.numeroColegiado,
    medicamentos: medicamentoSchema.array().catch([]).parse(receta.medicamentos),
    indicaciones: receta.indicaciones,
    anulada: receta.anulada,
  }));
}

/** Lo que encabeza un documento impreso de la clínica. */
/** Solo los médicos hacen y anulan recetas: recepción también edita citas, y con ese permiso no basta. */
export async function esMedicoActivo() {
  const session = await getSession();
  if (!session?.IdUser) return false;
  // Se busca por la cuenta y no por `session.IdEmpleado`, que tarda unos segundos en enterarse cuando se liga a un médico.
  return (await prisma.medico.count({ where: await tenantWhere<Prisma.MedicoWhereInput>({ activo: true, empleado: { Usuarios: { is: { id: session.IdUser } } } }) })) > 0;
}

export async function getMembrete() {
  const { tenantId } = await getTenantContext();
  const clinica = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { nombre: true, contactoCorreo: true, telefono: true, logoPath: true } });
  return { nombre: clinica?.nombre ?? "Clínica", correo: clinica?.contactoCorreo ?? null, telefono: clinica?.telefono ?? null, logo: mediaUrl(clinica?.logoPath) };
}
export type Membrete = Awaited<ReturnType<typeof getMembrete>>;
