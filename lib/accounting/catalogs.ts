import { prisma } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma";
import { MATERIALES, NOMBRES_MATERIALES } from "./materiales";

export const TIPOS_INGRESO_INICIALES = ["Servicio", "Producto", "Alquiler", "Otro"];

export const TIPOS_EGRESO_INICIALES = [
  { nombre: MATERIALES.odontologia as string, categoriaEstadoResultados: "COSTOS" },
  { nombre: "Laboratorio", categoriaEstadoResultados: "COSTOS" },
  { nombre: "Equipos e Instrumentos", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Mantenimiento y Reparaciones", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Nómina", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Servicios Públicos", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Arrendamiento", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Publicidad y Marketing", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Software y Tecnología", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Papelería y Oficina", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Limpieza", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Transporte", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Capacitación", categoriaEstadoResultados: "GASTOS_OPERACION" },
  { nombre: "Impuestos", categoriaEstadoResultados: "IMPUESTOS" },
  { nombre: "Gastos Bancarios", categoriaEstadoResultados: "GASTOS_FINANCIEROS" },
];

export async function ensureAccountingCatalogs(tenantId: string, tx: Prisma.TransactionClient = prisma) {
  const tiposIngreso = await Promise.all(
    TIPOS_INGRESO_INICIALES.map((nombre) =>
      tx.tipoIngreso.upsert({
        where: { tenantId_nombre: { tenantId, nombre } },
        update: { activo: true },
        create: { tenantId, nombre, sistema: true, activo: true },
      })
    )
  );

  // Los materiales se llaman distinto en un consultorio general. Si ya existe con uno de los nombres, se respeta.
  const [clinica, existente] = await Promise.all([
    tx.tenant.findUnique({ where: { id: tenantId }, select: { odontologia: true } }),
    tx.tipoEgreso.findFirst({ where: { tenantId, nombre: { in: NOMBRES_MATERIALES } }, select: { nombre: true }, orderBy: { createAt: "asc" } }),
  ]);
  const materiales = existente?.nombre ?? (clinica?.odontologia === false ? MATERIALES.general : MATERIALES.odontologia);

  const tiposEgreso = await Promise.all(
    TIPOS_EGRESO_INICIALES.map((tipo) => (tipo.nombre === MATERIALES.odontologia ? { ...tipo, nombre: materiales } : tipo)).map((tipo) =>
      tx.tipoEgreso.upsert({
        where: { tenantId_nombre: { tenantId, nombre: tipo.nombre } },
        update: { activo: true, categoriaEstadoResultados: tipo.categoriaEstadoResultados },
        create: { tenantId, nombre: tipo.nombre, categoriaEstadoResultados: tipo.categoriaEstadoResultados, sistema: true, activo: true },
      })
    )
  );

  return { tiposIngreso, tiposEgreso };
}
