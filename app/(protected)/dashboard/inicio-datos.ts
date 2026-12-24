import "server-only";

import { aCentavos } from "@/lib/cobros";
import { diaEnZona, diasEntre, horaEnZona, rangoDeDias, sumarDias, sumarMeses } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { solicitudSinResponder } from "@/lib/solicitudes";
import { tenantWhere } from "@/lib/tenant-query";
import { getCitasEntre } from "../citas/agenda-datos";
import { getCobradoHoy, getPorCobrar } from "../pagos/cobros-datos";
import { EDADES, type Barra, type CuotasPaciente, type Mes, type Rango, type ServicioHecho } from "./inicio-tipos";

const sumar = (montos: unknown[]) => montos.reduce<number>((total, monto) => total + aCentavos(monto), 0) / 100;
const mesDe = (dia: string) => dia.slice(0, 7);

/** Una fecha de nacimiento es un día, no un instante: puede estar guardada a medianoche UTC o de la clínica. */
function edadEn(nacimiento: Date, hoy: string, zona: string) {
  const iso = nacimiento.toISOString();
  const dia = iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : diaEnZona(nacimiento, zona);
  return Number(hoy.slice(0, 4)) - Number(dia.slice(0, 4)) - (hoy.slice(5) < dia.slice(5) ? 1 : 0);
}

function grupoDeEdad(nacimiento: Date | null, hoy: string, zona: string) {
  if (!nacimiento) return -1;
  const edad = edadEn(nacimiento, hoy, zona);
  if (edad < 0) return -1;
  return [17, 30, 45, 60].filter((tope) => edad > tope).length;
}

/** Lo que pasa hoy y lo que espera una respuesta. */
export async function getHoy(hoy: string, zona: string, verCitas: boolean) {
  const [cobrado, porCobrar, citas, solicitudes, sinCerrar, inventario] = await Promise.all([
    getCobradoHoy(hoy, zona),
    getPorCobrar(zona),
    verCitas ? getCitasEntre(hoy, hoy, zona) : [],
    verCitas ? prisma.solicitudCitaPublica.count({ where: await tenantWhere<Prisma.SolicitudCitaPublicaWhereInput>(solicitudSinResponder()) }) : 0,
    verCitas
      ? prisma.cita.count({
          where: await tenantWhere<Prisma.CitaWhereInput>({ estado: "programada", fechaHora: rangoDeDias(sumarDias(hoy, -30), sumarDias(hoy, -1), zona) }),
        })
      : 0,
    prisma.producto.findMany({
      where: await tenantWhere<Prisma.ProductoWhereInput>({ activo: true, stock: { lte: prisma.producto.fields.stockMinimo } }),
      select: { nombre: true },
      orderBy: { stock: "asc" },
    }),
  ]);

  const cuotasVencidas = porCobrar.flatMap((fila) =>
    fila.tipo === "cuotas" ? fila.cuotas.filter((cuota) => cuota.vence < hoy).map((cuota) => ({ pacienteId: fila.pacienteId, monto: cuota.monto })) : [],
  );

  return {
    ahora: horaEnZona(new Date(), zona),
    cobrado,
    porCobrar: sumar(porCobrar.map((fila) => fila.saldo)),
    pacientesQueDeben: new Set(porCobrar.map((fila) => fila.pacienteId)).size,
    citas,
    solicitudes,
    sinCerrar,
    inventario: inventario.map((producto) => producto.nombre),
    vencido: { monto: sumar(cuotasVencidas.map((cuota) => cuota.monto)), pacientes: new Set(cuotasVencidas.map((cuota) => cuota.pacienteId)).size },
  };
}

/** Una consulta puede no tener fecha propia: ahí vale el día en que se guardó. */
const consultasEntre = (desde: string, hasta: string, zona: string): Prisma.ConsultaWhereInput => ({
  OR: [{ fechaConsulta: rangoDeDias(desde, hasta, zona) }, { fechaConsulta: null, createAt: rangoDeDias(desde, hasta, zona) }],
});

const pagosEntre = (desde: string, hasta: string, zona: string): Prisma.PagoWhereInput => ({
  estado: { not: "REVERTIDO" },
  fechaPago: rangoDeDias(desde, hasta, zona),
});

/** El período con el que se compara: los mismos días del mes pasado, o los días justo antes. */
export function rangoAnterior({ desde, hasta }: Rango): Rango {
  if (desde.endsWith("-01") && mesDe(desde) === mesDe(hasta)) return { desde: sumarMeses(desde, -1), hasta: sumarMeses(hasta, -1) };
  const dias = diasEntre(desde, hasta) + 1;
  return { desde: sumarDias(desde, -dias), hasta: sumarDias(desde, -1) };
}

async function getCifras({ desde, hasta }: Rango, zona: string) {
  const [pagos, consultas, servicios, nuevos] = await Promise.all([
    prisma.pago.aggregate({ where: await tenantWhere<Prisma.PagoWhereInput>(pagosEntre(desde, hasta, zona)), _sum: { monto: true } }),
    prisma.consulta.count({ where: await tenantWhere<Prisma.ConsultaWhereInput>(consultasEntre(desde, hasta, zona)) }),
    prisma.consultaServicio.aggregate({ where: { consulta: await tenantWhere<Prisma.ConsultaWhereInput>(consultasEntre(desde, hasta, zona)) }, _sum: { cantidad: true } }),
    prisma.paciente.count({ where: await tenantWhere<Prisma.PacienteWhereInput>({ createAt: rangoDeDias(desde, hasta, zona) }) }),
  ]);
  const cobrado = Number(pagos._sum.monto ?? 0);
  const hechos = servicios._sum.cantidad ?? 0;
  return { cobrado, consultas, servicios: hechos, promedio: hechos > 0 ? cobrado / hechos : 0, nuevos };
}

const contar = (nombres: string[]): Barra[] => {
  const cuenta = new Map<string, number>();
  for (const nombre of nombres) cuenta.set(nombre, (cuenta.get(nombre) ?? 0) + 1);
  return Array.from(cuenta, ([nombre, cantidad]) => ({ nombre, cantidad })).sort((a, b) => b.cantidad - a.cantidad);
};

/** "REDES_SOCIALES", "redes sociales" y "Redes Sociales" son lo mismo. */
const origenLegible = (origen: string | null | undefined) => {
  const limpio = origen?.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s_]+/g, " ").toLocaleLowerCase("es") ?? "";
  return limpio ? limpio.charAt(0).toLocaleUpperCase("es") + limpio.slice(1) : "Sin anotar";
};

export async function getPeriodo(rango: Rango, hoy: string, zona: string) {
  const [actual, anterior, detalles, pacientes] = await Promise.all([
    getCifras(rango, zona),
    getCifras(rangoAnterior(rango), zona),
    prisma.consultaServicio.findMany({
      where: { consulta: await tenantWhere<Prisma.ConsultaWhereInput>(consultasEntre(rango.desde, rango.hasta, zona)) },
      select: {
        cantidad: true,
        servicio: { select: { nombre: true } },
        consulta: { select: { cita: { select: { paciente: { select: { fechaNacimiento: true } } } } } },
      },
    }),
    prisma.paciente.findMany({
      where: await tenantWhere<Prisma.PacienteWhereInput>({ createAt: rangoDeDias(rango.desde, rango.hasta, zona) }),
      select: { conocioClinica: true, conocioClinicaCatalogo: { select: { nombre: true } } },
    }),
  ]);

  const servicios = new Map<string, ServicioHecho>();
  for (const { cantidad, servicio, consulta } of detalles) {
    const fila = servicios.get(servicio.nombre) ?? { nombre: servicio.nombre, total: 0, porEdad: EDADES.map(() => 0) };
    fila.total += cantidad;
    const grupo = grupoDeEdad(consulta.cita.paciente.fechaNacimiento, hoy, zona);
    if (grupo >= 0) fila.porEdad[grupo] += cantidad;
    servicios.set(servicio.nombre, fila);
  }

  return {
    actual,
    anterior,
    servicios: Array.from(servicios.values()),
    origenes: contar(pacientes.map((paciente) => origenLegible(paciente.conocioClinicaCatalogo?.nombre ?? paciente.conocioClinica))),
  };
}

/** Los últimos 12 meses, contando el actual. */
export async function getTendencia(hoy: string, zona: string) {
  const primero = sumarMeses(`${mesDe(hoy)}-01`, -11);
  const [pagos, consultas, nacimientos] = await Promise.all([
    prisma.pago.findMany({ where: await tenantWhere<Prisma.PagoWhereInput>(pagosEntre(primero, hoy, zona)), select: { fechaPago: true, monto: true } }),
    prisma.consulta.findMany({
      where: await tenantWhere<Prisma.ConsultaWhereInput>(consultasEntre(primero, hoy, zona)),
      select: { fechaConsulta: true, createAt: true, cita: { select: { pacienteId: true } } },
    }),
    prisma.paciente.findMany({ where: await tenantWhere<Prisma.PacienteWhereInput>({ activo: true }), select: { fechaNacimiento: true } }),
  ]);

  const meses = Array.from({ length: 12 }, (_, i) => mesDe(sumarMeses(primero, i)));
  const centavos = new Map(meses.map((mes) => [mes, 0]));
  for (const pago of pagos) {
    const mes = mesDe(diaEnZona(pago.fechaPago, zona));
    centavos.set(mes, (centavos.get(mes) ?? 0) + aCentavos(pago.monto));
  }
  const atendidos = new Map(meses.map((mes) => [mes, new Set<string>()]));
  for (const consulta of consultas) atendidos.get(mesDe(diaEnZona(consulta.fechaConsulta ?? consulta.createAt, zona)))?.add(consulta.cita.pacienteId);

  const cobrado: Mes[] = meses.map((mes) => ({ mes, valor: (centavos.get(mes) ?? 0) / 100 }));
  const grupos = nacimientos.map((paciente) => grupoDeEdad(paciente.fechaNacimiento, hoy, zona));

  return {
    cobrado,
    atendidos: meses.map((mes): Mes => ({ mes, valor: atendidos.get(mes)?.size ?? 0 })),
    meta: metaDelMes(cobrado),
    edades: EDADES.map((nombre, i): Barra => ({ nombre, cantidad: grupos.filter((grupo) => grupo === i).length })),
    sinEdad: grupos.filter((grupo) => grupo < 0).length,
    pacientesActivos: nacimientos.length,
  };
}

/**
 * Meta sugerida: 12 % más que el promedio de los últimos tres meses completos. El mes en curso no cuenta: si contara,
 * la meta subiría con cada cobro y nunca se alcanzaría. Tampoco cuentan los meses anteriores al primer cobro.
 */
function metaDelMes(cobrado: Mes[]) {
  const completos = cobrado.slice(0, -1);
  const primero = completos.findIndex((mes) => mes.valor > 0);
  if (primero < 0) return null;
  const base = completos.slice(primero).slice(-3);
  const promedio = sumar(base.map((mes) => mes.valor)) / base.length;
  return promedio > 0 ? { promedio, meta: Math.round(promedio * 1.12), meses: base.length } : null;
}

/** Cuotas que faltan por pagar, por paciente. Primero quien tiene más atraso. */
export async function getCuotasPendientes(hoy: string, zona: string): Promise<CuotasPaciente[]> {
  const cuotas = await prisma.cuotaFinanciamiento.findMany({
    where: { pagada: false, financiamiento: await tenantWhere<Prisma.FinanciamientoWhereInput>({ estado: { not: "CANCELADO" } }) },
    select: { monto: true, fechaVencimiento: true, financiamiento: { select: { pacienteId: true, paciente: { select: { nombre: true, apellido: true } } } } },
    orderBy: { fechaVencimiento: "asc" },
  });
  const filas = new Map<string, CuotasPaciente & { montos: unknown[] }>();
  for (const { monto, fechaVencimiento, financiamiento } of cuotas) {
    const vence = diaEnZona(fechaVencimiento, zona);
    const { pacienteId, paciente } = financiamiento;
    const fila = filas.get(pacienteId) ?? { pacienteId, paciente: `${paciente.nombre} ${paciente.apellido}`, cuotas: 0, vencidas: 0, monto: 0, proxima: vence, montos: [] };
    fila.cuotas += 1;
    if (vence < hoy) fila.vencidas += 1;
    fila.montos.push(monto);
    filas.set(pacienteId, fila);
  }
  return Array.from(filas.values(), ({ montos, ...fila }) => ({ ...fila, monto: sumar(montos) }));
}
