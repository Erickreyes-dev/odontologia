import "server-only";

import { getSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { resolveTenantCurrency } from "@/lib/country-currency";
import { crearLibro, diaDe, type Columna, type FormatoLibro, type Hoja, type Resumen } from "@/lib/excel/libro";
import type { UsuarioSesion } from "@/lib/session";
import { resolveSubscriptionStatus } from "@/lib/subscription-status";

const ZONA_POR_PAIS: Record<string, string> = {
  AR: "America/Argentina/Buenos_Aires",
  BO: "America/La_Paz",
  BR: "America/Sao_Paulo",
  CL: "America/Santiago",
  CO: "America/Bogota",
  CR: "America/Costa_Rica",
  DO: "America/Santo_Domingo",
  EC: "America/Guayaquil",
  ES: "Europe/Madrid",
  GT: "America/Guatemala",
  HN: "America/Tegucigalpa",
  MX: "America/Mexico_City",
  NI: "America/Managua",
  PA: "America/Panama",
  PE: "America/Lima",
  PY: "America/Asuncion",
  SV: "America/El_Salvador",
  US: "America/New_York",
  UY: "America/Montevideo",
  VE: "America/Caracas",
};

export type Exportacion = {
  tenantId: string;
  clinica: string;
  moneda: string;
  formato: FormatoLibro;
  ahora: Date;
  impuesto: { activo: boolean; nombre: string; tasa: number };
  puede: (permiso: string) => boolean;
};

type ArchivoExcel = { nombre: string; contenido: Buffer };

const errorJson = (mensaje: string, status: number) => Response.json({ error: mensaje }, { status });

/**
 * Atiende la descarga de un Excel. La clínica y los permisos salen siempre de la sesión: la petición no
 * recibe ningún parámetro que los pueda cambiar.
 */
export async function responderExcel(permiso: string, generar: (exportacion: Exportacion) => Promise<ArchivoExcel>): Promise<Response> {
  const session = await getSession();
  if (!session?.TenantId) return errorJson("Tu sesión expiró. Vuelve a iniciar sesión para descargar el Excel.", 401);
  if (!session.Permiso.includes(permiso)) return errorJson("No tienes permiso para descargar esta información.", 403);

  const suscripcion = resolveSubscriptionStatus({
    tenantActivo: session.TenantActivo,
    trialEndsAt: session.TrialEndsAt,
    fechaExpiracion: session.FechaExpiracion,
    proximoPago: session.ProximoPago,
  });
  if (suscripcion !== "vigente") return errorJson("Se requiere una suscripción activa para descargar el Excel.", 403);

  try {
    const { nombre, contenido } = await generar(await prepararExportacion(session));
    return new Response(new Uint8Array(contenido), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${nombre}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(`Error al generar el Excel (${permiso}):`, error);
    return errorJson("No se pudo generar el Excel. Intenta de nuevo en unos minutos.", 500);
  }
}

async function prepararExportacion(session: UsuarioSesion): Promise<Exportacion> {
  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: session.TenantId },
    select: {
      nombre: true,
      paisCodigo: true,
      monedaCodigo: true,
      estadoResultadosImpuestoActivo: true,
      estadoResultadosImpuestoNombre: true,
      estadoResultadosImpuestoTasa: true,
    },
  });
  const { currency: moneda, symbol: simboloMoneda } = resolveTenantCurrency(tenant);

  return {
    tenantId: session.TenantId,
    clinica: tenant.nombre,
    moneda,
    formato: { simboloMoneda, zonaHoraria: ZONA_POR_PAIS[tenant.paisCodigo.toUpperCase()] ?? ZONA_POR_PAIS.HN },
    ahora: new Date(),
    impuesto: {
      activo: tenant.estadoResultadosImpuestoActivo,
      nombre: tenant.estadoResultadosImpuestoNombre,
      tasa: Number(tenant.estadoResultadosImpuestoTasa),
    },
    puede: (permiso) => session.Permiso.includes(permiso),
  };
}

/** Arma el archivo final con su hoja de resumen. */
export function terminarLibro(
  exportacion: Exportacion,
  { archivo, titulo, alcance, hojas, datos = [], notas, omitidas }: {
    archivo: string;
    titulo: string;
    alcance: string;
    hojas: Hoja[];
    datos?: Resumen["datos"];
    notas: string[];
    /** Información que no se incluyó porque el rol del usuario no la puede ver. */
    omitidas: string[];
  },
): ArchivoExcel {
  const { clinica, moneda, formato, ahora } = exportacion;
  const contenido = crearLibro(
    {
      titulo,
      datos: [
        { etiqueta: "Clínica", valor: clinica },
        { etiqueta: "Generado el", valor: ahora, tipo: "fechaHora" },
        { etiqueta: "Zona horaria de las fechas", valor: formato.zonaHoraria },
        { etiqueta: "Moneda", valor: `${moneda} (${formato.simboloMoneda})` },
        { etiqueta: "Alcance", valor: alcance },
        ...datos,
      ],
      notas: [
        ...(omitidas.length ? [`No se incluyó, porque tu rol no tiene permiso para verlo: ${omitidas.join(", ")}.`] : []),
        ...notas,
        "Los textos que empiezan con =, +, - o @ llevan un apóstrofo delante para que Excel no los ejecute como fórmula.",
      ],
    },
    hojas,
    formato,
  );
  return { nombre: `${archivo}-${diaDe(ahora, formato.zonaHoraria).toISOString().slice(0, 10)}.xlsx`, contenido };
}

const ETIQUETAS: Record<string, string> = {
  MEDIO_COMUNICACION: "Medio de comunicación",
  GASTOS_OPERACION: "Gastos de operación",
  PLAN_TRATAMIENTO: "Plan de tratamiento",
  CUOTA_FINANCIAMIENTO: "Cuota de financiamiento",
  ORDEN_COBRO: "Orden de cobro",
  CONSULTA_SERVICIO: "Servicio de consulta",
};

/** Convierte valores internos como REDES_SOCIALES en texto legible. */
export function legible(valor: string | null | undefined): string | null {
  if (!valor) return null;
  if (ETIQUETAS[valor]) return ETIQUETAS[valor];
  const texto = valor.replace(/_/g, " ").toLowerCase();
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Código corto con el que la aplicación nombra los registros; sirve para cruzar hojas. */
export const codigo = (id: string | null | undefined) => (id ? `#${id.slice(0, 8)}` : null);

const NO_DISPONIBLE = "(no disponible)";
const nombreCompleto = (persona: { nombre: string; apellido: string }) => `${persona.nombre} ${persona.apellido}`.trim();

export type Referencias = Awaited<ReturnType<typeof cargarReferencias>>;

/** Nombres que se repiten en todas las hojas. Se leen una sola vez, siempre de la clínica de la sesión. */
export async function cargarReferencias(tenantId: string) {
  const [pacientes, medicos, servicios, productos] = await Promise.all([
    prisma.paciente.findMany({ where: { tenantId }, select: { id: true, nombre: true, apellido: true, identidad: true } }),
    prisma.medico.findMany({ where: { tenantId }, select: { idEmpleado: true, empleado: { select: { nombre: true, apellido: true } } } }),
    prisma.servicio.findMany({ where: { tenantId }, select: { id: true, nombre: true } }),
    prisma.producto.findMany({ where: { tenantId }, select: { id: true, nombre: true } }),
  ]);
  const porId = new Map(pacientes.map((paciente) => [paciente.id, { nombre: nombreCompleto(paciente), identidad: paciente.identidad }]));
  const medicoPorId = new Map(medicos.map((medico) => [medico.idEmpleado, nombreCompleto(medico.empleado)]));
  const servicioPorId = new Map(servicios.map((servicio) => [servicio.id, servicio.nombre]));
  const productoPorId = new Map(productos.map((producto) => [producto.id, producto.nombre]));
  const buscar = (mapa: Map<string, string>) => (id: string | null | undefined) => (id ? mapa.get(id) ?? NO_DISPONIBLE : null);

  return {
    paciente: (id: string | null | undefined) => (id ? porId.get(id)?.nombre ?? NO_DISPONIBLE : null),
    identidad: (id: string | null | undefined) => (id ? porId.get(id)?.identidad ?? null : null),
    medico: buscar(medicoPorId),
    servicio: buscar(servicioPorId),
    producto: buscar(productoPorId),
  };
}

/** Las dos primeras columnas de toda hoja relacionada con pacientes. */
export function columnasPaciente<T>(refs: Referencias, pacienteId: (fila: T) => string | null | undefined): Columna<T>[] {
  return [
    { titulo: "Paciente", valor: (fila) => refs.paciente(pacienteId(fila)) },
    { titulo: "Identidad", valor: (fila) => refs.identidad(pacienteId(fila)) },
  ];
}


