import { getSession } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function resolveDoctorSenderName(): Promise<string> {
  const session = await getSession();

  if (session?.IdEmpleado) {
    const empleado = await prisma.empleados.findUnique({
      where: { id: session.IdEmpleado },
      select: { nombre: true, apellido: true },
    });

    if (empleado) {
      return `${empleado.nombre} ${empleado.apellido}`.trim();
    }
  }

  return "Doctor";
}

export function buildDoctorFromAddress(doctorName: string): string {
  // Entre comillas: sin ellas, el "(a)" se toma como un comentario del correo y se pierde.
  return `"Dr(a). ${doctorName.replace(/["\\\r\n]/g, "")}" <sistema@medisoftcore.com>`;
}
