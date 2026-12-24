import "server-only";

import { type ControlPendiente, DIAS_DE_AVISO } from "@/lib/controles";
import { diaEnZona, instante, sumarDias } from "@/lib/fecha-clinica";
import { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";

/**
 * Un control sigue pendiente mientras el paciente no tenga cita desde hoy ni haya venido en esas fechas (desde 15 días
 * antes). Así deja de salir solo, sin que nadie lo marque. Una visita por otra cosa, meses antes, no lo quita.
 */
const pendientes = (tenantId: string, hoy: string, zona: string) => Prisma.sql`
  FROM Control c
  JOIN Paciente p ON p.id = c.pacienteId
  LEFT JOIN Cita o ON o.id = c.citaId
  WHERE c.tenantId = ${tenantId} AND c.cerradoAt IS NULL AND p.activo = 1
    AND NOT EXISTS (
      SELECT 1 FROM Cita x
      WHERE x.pacienteId = c.pacienteId AND x.tenantId = c.tenantId AND (c.citaId IS NULL OR x.id <> c.citaId)
        AND (
          (x.estado = 'programada' AND x.fechaHora >= ${instante(hoy, "00:00", zona)})
          OR (x.estado = 'atendida' AND x.fechaHora > COALESCE(o.fechaHora, c.createAt) AND x.fechaHora >= DATE_SUB(c.dia, INTERVAL 15 DAY))
        )
    )`;

export const MAXIMO_CONTROLES = 500;

// La consulta se arma entera con `Prisma.sql`: `$queryRaw` por sí solo no une los trozos.
/** Quien llama comprueba el permiso. Del más atrasado al más lejano. */
export async function getControlesPendientes(zona: string, pacienteId?: string): Promise<ControlPendiente[]> {
  const { tenantId } = await getTenantContext();
  const hoy = diaEnZona(new Date(), zona);
  const filas = await prisma.$queryRaw<{ id: string; pacienteId: string; nombre: string; apellido: string; telefono: string | null; medicoId: string; dia: Date }[]>(Prisma.sql`
    SELECT c.id, c.pacienteId, p.nombre, p.apellido, p.telefono, c.medicoId, c.dia
    ${pendientes(tenantId, hoy, zona)} ${pacienteId ? Prisma.sql`AND c.pacienteId = ${pacienteId}` : Prisma.empty}
    ORDER BY c.dia, p.nombre LIMIT ${MAXIMO_CONTROLES}`);
  const medicos = await prisma.medico.findMany({
    where: { tenantId, idEmpleado: { in: [...new Set(filas.map((fila) => fila.medicoId))] } },
    select: { idEmpleado: true, empleado: { select: { nombre: true, apellido: true } } },
  });
  const nombres = new Map(medicos.map(({ idEmpleado, empleado }) => [idEmpleado, `${empleado.nombre} ${empleado.apellido}`.trim()]));
  return filas.map(({ nombre, apellido, medicoId, dia, ...fila }) => ({ ...fila, paciente: `${nombre} ${apellido}`.trim(), medico: nombres.get(medicoId) ?? "", dia: dia.toISOString().slice(0, 10) }));
}

/** Los que ya hay que llamar, para el menú. */
export async function contarControlesPorLlamar(tenantId: string, zona: string) {
  const hoy = diaEnZona(new Date(), zona);
  const [{ total }] = await prisma.$queryRaw<[{ total: bigint }]>(Prisma.sql`SELECT COUNT(*) AS total ${pendientes(tenantId, hoy, zona)} AND c.dia <= ${sumarDias(hoy, DIAS_DE_AVISO)}`);
  return Number(total);
}
