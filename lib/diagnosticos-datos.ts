import "server-only";

import { categoriaDe, nombreDeCodigo } from "@/lib/cie10";
import { diaEnZona } from "@/lib/fecha-clinica";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";

/** Infecciones de transmisión sexual, hepatitis y VIH: fuera de la lista general, igual que en las alertas del perfil. */
const RESERVADOS = /^(A5\d|A6[0-4]|B1[5-9]|B2[0-4]|Z21|R75)/;

export const MAXIMO_PACIENTES = 500;

export type GrupoDiagnostico = { categoria: string; nombre: string; codigos: string[]; nombres: string[]; pacientes: number };

/** Quien llama comprueba el permiso. Los diagnósticos de los pacientes activos, del más común al menos común. */
export async function getResumenDiagnosticos(conReservados: boolean): Promise<GrupoDiagnostico[]> {
  const { tenantId } = await getTenantContext();
  const [totales, codigos] = await Promise.all([
    prisma.$queryRaw<{ categoria: string; pacientes: bigint }[]>`
      SELECT LEFT(d.codigo, 3) AS categoria, COUNT(DISTINCT p.id) AS pacientes
      FROM ConsultaDiagnostico d JOIN Consulta c ON c.id = d.consultaId JOIN Cita ci ON ci.id = c.citaId JOIN Paciente p ON p.id = ci.pacienteId
      WHERE d.tenantId = ${tenantId} AND p.activo = 1 GROUP BY categoria`,
    prisma.consultaDiagnostico.groupBy({ by: ["codigo", "nombre"], where: { tenantId, consulta: { cita: { paciente: { activo: true } } } }, _count: true, orderBy: { codigo: "asc" } }),
  ]);
  return totales
    .filter(({ categoria }) => conReservados || !RESERVADOS.test(categoria))
    .map(({ categoria, pacientes }) => {
      const suyos = codigos.filter(({ codigo }) => categoriaDe(codigo) === categoria);
      const masUsado = suyos.reduce((mejor, fila) => (fila._count > mejor._count ? fila : mejor), suyos[0]);
      return {
        categoria,
        nombre: nombreDeCodigo(categoria) ?? masUsado?.nombre ?? categoria,
        codigos: [...new Set(suyos.map(({ codigo }) => codigo))],
        nombres: suyos.map(({ nombre }) => nombre),
        pacientes: Number(pacientes),
      };
    })
    .sort((a, b) => b.pacientes - a.pacientes || a.nombre.localeCompare(b.nombre, "es"));
}

/** Los pacientes activos con ese diagnóstico, y la última vez que se anotó. */
export async function getPacientesConDiagnostico(categoria: string, zona: string) {
  const { tenantId } = await getTenantContext();
  const filas = await prisma.$queryRaw<{ id: string; nombre: string; apellido: string; telefono: string | null; ultima: Date }[]>`
    SELECT p.id, p.nombre, p.apellido, p.telefono, MAX(ci.fechaHora) AS ultima
    FROM ConsultaDiagnostico d JOIN Consulta c ON c.id = d.consultaId JOIN Cita ci ON ci.id = c.citaId JOIN Paciente p ON p.id = ci.pacienteId
    WHERE d.tenantId = ${tenantId} AND LEFT(d.codigo, 3) = ${categoria} AND p.activo = 1
    GROUP BY p.id, p.nombre, p.apellido, p.telefono ORDER BY ultima DESC LIMIT ${MAXIMO_PACIENTES}`;
  return filas.map(({ id, nombre, apellido, telefono, ultima }) => ({ id, nombre: `${nombre} ${apellido}`.trim(), telefono, dia: diaEnZona(ultima, zona) }));
}
