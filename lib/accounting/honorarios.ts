import { createHash, randomUUID } from "crypto";
import { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";

const money = (value: unknown) => Number(value ?? 0);
const redondear = (monto: number) => Math.round(monto * 100) / 100;

export const HONORARIO_REVERTIDO = "HONORARIO_REVERTIDO";

/** Identifica el honorario de un doctor por un servicio de una consulta, aunque el pago del paciente se registre otra vez. */
export function claveHonorario(consultaId: string, medicoId: string, servicioId: string) {
  return createHash("sha256").update([consultaId, medicoId, servicioId].join("|")).digest("hex").slice(0, 36);
}

export const calcularComision = (totalServicio: unknown, porcentaje: unknown) => redondear((money(totalServicio) * money(porcentaje)) / 100);

const datosConsulta = {
  id: true, tenantId: true, total: true, descuento: true, financiamientoId: true, fechaConsulta: true, createAt: true,
  cita: { select: { medicoId: true, pacienteId: true } },
  detalles: { select: { servicioId: true, precioAplicado: true, cantidad: true, servicio: { select: { medicosServicios: { select: { medicoId: true, porcentajeHonorario: true } } } } } },
  productos: { select: { cantidad: true, precioUnitarioAplicado: true } },
  egresos: { where: { servicioId: { not: null } }, select: { servicioId: true, monto: true } },
  ordenesCobro: { where: { financiamientoId: { not: null } }, select: { financiamientoId: true }, take: 1 },
} satisfies Prisma.ConsultaSelect;

const datosIngreso = {
  id: true, monto: true, fecha: true, createAt: true, consultaId: true,
  honorarios: { select: { id: true, medicoId: true, servicioId: true, consultaId: true, estado: true, totalServicio: true, porcentaje: true, comision: true } },
  pago: { select: { ordenCobro: { select: { financiamientoId: true, esAnticipo: true, financiamiento: { select: { interes: true } } } } } },
} satisfies Prisma.IngresoSelect;

type ConsultaHonorario = Prisma.ConsultaGetPayload<{ select: typeof datosConsulta }>;
type IngresoHonorario = Prisma.IngresoGetPayload<{ select: typeof datosIngreso }>;
/** Lo que se cobra junto: una consulta con sus pagos, o un financiamiento con todas sus consultas y cuotas. */
type Grupo = { consultas: ConsultaHonorario[]; ingresos: IngresoHonorario[] };
type Fila = { ingresoId: string; medicoId: string; servicioId: string; consultaId: string; totalServicio: number };

const financiamientoDe = (consulta: Pick<ConsultaHonorario, "financiamientoId" | "ordenesCobro">) => consulta.financiamientoId ?? consulta.ordenesCobro[0]?.financiamientoId ?? null;
const clave = (medicoId: string, servicioId: string | null) => `${medicoId}|${servicioId}`;

/** Lo que vale cada servicio para el honorario: su parte de lo que paga el paciente, ya con descuento o promoción, menos su laboratorio. */
function valorDeServicios({ total, descuento, detalles, productos, egresos }: ConsultaHonorario) {
  const brutos = new Map<string, number>();
  for (const { servicioId, precioAplicado, cantidad } of detalles) brutos.set(servicioId, (brutos.get(servicioId) ?? 0) + money(precioAplicado) * cantidad);
  const bruto = [...brutos.values()].reduce((suma, monto) => suma + monto, 0);
  const deProductos = productos.reduce((suma, p) => suma + money(p.precioUnitarioAplicado) * p.cantidad, 0) * (1 - money(descuento) / 100);
  const neto = Math.max(money(total) - deProductos, 0);
  return [...brutos].map(([servicioId, monto]) => {
    const laboratorio = egresos.filter((e) => e.servicioId === servicioId).reduce((suma, e) => suma + money(e.monto), 0);
    return { servicioId, valor: bruto > 0 ? Math.max((monto / bruto) * neto - laboratorio, 0) : 0 };
  });
}

/**
 * Honorarios que corresponden a lo cobrado. Cada pago cubre primero su consulta; en un financiamiento, lo que sobra cubre las
 * demás consultas en orden. El interés no genera honorario. Lo que ya se liquidó no cambia, y se descuenta de lo que falta.
 */
export function repartirHonorarios({ consultas, ingresos }: Grupo): Fila[] {
  const partes = consultas
    .map((consulta) => ({ consulta, porCubrir: money(consulta.total), servicios: valorDeServicios(consulta) }))
    .filter((parte) => parte.porCubrir > 0)
    .sort((a, b) => (a.consulta.fechaConsulta ?? a.consulta.createAt).getTime() - (b.consulta.fechaConsulta ?? b.consulta.createAt).getTime());
  const cobros = [...ingresos]
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime() || a.createAt.getTime() - b.createAt.getTime() || a.id.localeCompare(b.id))
    .map((ingreso) => {
      const orden = ingreso.pago?.ordenCobro;
      const interes = orden?.financiamientoId && !orden.esAnticipo ? money(orden.financiamiento?.interes) : 0;
      return { ingreso, enFinanciamiento: Boolean(orden?.financiamientoId), disponible: money(ingreso.monto) / (1 + interes / 100), ganado: new Map<string, { valor: number; consultaId: string }>() };
    });

  const cubrir = (cobro: (typeof cobros)[number], parte: (typeof partes)[number]) => {
    const monto = Math.min(cobro.disponible, parte.porCubrir);
    if (monto <= 0) return;
    cobro.disponible -= monto;
    parte.porCubrir -= monto;
    const { medicoId } = parte.consulta.cita;
    for (const { servicioId, valor } of parte.servicios) {
      const llave = clave(medicoId, servicioId);
      const antes = cobro.ganado.get(llave);
      cobro.ganado.set(llave, { valor: (antes?.valor ?? 0) + (valor * monto) / money(parte.consulta.total), consultaId: antes?.consultaId ?? parte.consulta.id });
    }
  };
  for (const cobro of cobros) for (const parte of partes) if (parte.consulta.id === cobro.ingreso.consultaId) cubrir(cobro, parte);
  for (const cobro of cobros) if (cobro.enFinanciamiento) for (const parte of partes) cubrir(cobro, parte);

  const liquidado = (cobro: (typeof cobros)[number], llave: string) => cobro.ingreso.honorarios.find((h) => h.estado === "LIQUIDADO" && clave(h.medicoId, h.servicioId) === llave);
  const filas: Fila[] = [];
  for (const llave of new Set(cobros.flatMap((cobro) => [...cobro.ganado.keys()]))) {
    // Se compara lo acumulado, para que los centavos cuadren y lo liquidado de más se compense con lo que falta.
    let ganado = 0;
    let asignado = 0;
    for (const cobro of cobros) {
      const pagado = liquidado(cobro, llave);
      if (!pagado) continue;
      ganado += cobro.ganado.get(llave)?.valor ?? 0;
      asignado += money(pagado.totalServicio);
    }
    for (const cobro of cobros) {
      const parte = cobro.ganado.get(llave);
      if (!parte || liquidado(cobro, llave)) continue;
      ganado += parte.valor;
      const totalServicio = redondear(redondear(ganado) - asignado);
      if (totalServicio <= 0) continue;
      asignado += totalServicio;
      const [medicoId, servicioId] = llave.split("|");
      filas.push({ ingresoId: cobro.ingreso.id, medicoId, servicioId, consultaId: parte.consultaId, totalServicio });
    }
  }
  return filas;
}

const pendientesDe = ({ ingresos }: Grupo) => ingresos.flatMap((ingreso) => ingreso.honorarios.filter((h) => h.estado !== "LIQUIDADO").map((h) => ({ ...h, ingresoId: ingreso.id })));
const mismaFila = (h: { ingresoId: string; medicoId: string; servicioId: string | null }, fila: Fila) =>
  h.ingresoId === fila.ingresoId && h.medicoId === fila.medicoId && h.servicioId === fila.servicioId;

/** El grupo de una consulta o de un financiamiento. */
async function leerGrupo(tx: Prisma.TransactionClient, tenantId: string, { consultaId, financiamientoId }: { consultaId?: string | null; financiamientoId?: string | null }): Promise<Grupo> {
  const propia = consultaId ? await tx.consulta.findFirst({ where: { id: consultaId, tenantId }, select: datosConsulta }) : null;
  const financiamiento = financiamientoId ?? (propia ? financiamientoDe(propia) : null);
  const consultas = financiamiento
    ? await tx.consulta.findMany({ where: { tenantId, OR: [{ financiamientoId: financiamiento }, { ordenesCobro: { some: { financiamientoId: financiamiento } } }] }, select: datosConsulta })
    : propia ? [propia] : [];
  const ingresos = await tx.ingreso.findMany({
    where: {
      tenantId,
      OR: [{ consultaId: { in: consultas.map((c) => c.id) } }, ...(financiamiento ? [{ pago: { ordenCobro: { financiamientoId: financiamiento } } }] : [])],
    },
    select: datosIngreso,
  });
  return { consultas, ingresos };
}

/**
 * Pone al día los honorarios pendientes de una consulta o de un financiamiento. El porcentaje del catálogo solo se usa la
 * primera vez, porque después pudo ajustarse a mano. Lo liquidado no se toca: ese dinero ya se le pagó al doctor.
 */
export async function recalcularHonorarios(tx: Prisma.TransactionClient, tenantId: string, de: { consultaId?: string | null; financiamientoId?: string | null }): Promise<void> {
  if (!de.consultaId && !de.financiamientoId) return;
  const grupo = await leerGrupo(tx, tenantId, de);
  const filas = repartirHonorarios(grupo);
  const pendientes = pendientesDe(grupo);
  const servicios = new Set(grupo.consultas.flatMap((c) => c.detalles.map((d) => clave(c.cita.medicoId, d.servicioId))));

  for (const pendiente of pendientes) {
    if (filas.some((fila) => mismaFila(pendiente, fila))) continue;
    // Si el servicio sigue en la consulta, se conserva en cero para no perder un porcentaje ajustado a mano.
    if (servicios.has(clave(pendiente.medicoId, pendiente.servicioId))) await tx.honorarioMedico.updateMany({ where: { id: pendiente.id, estado: "PENDIENTE" }, data: { totalServicio: 0, comision: 0 } });
    else await tx.honorarioMedico.deleteMany({ where: { id: pendiente.id, estado: "PENDIENTE" } });
  }

  for (const { ingresoId, medicoId, servicioId, consultaId, totalServicio } of filas) {
    const consulta = grupo.consultas.find((c) => c.id === consultaId)!;
    const { pacienteId } = consulta.cita;
    const existente = pendientes.find((h) => h.ingresoId === ingresoId && h.medicoId === medicoId && h.servicioId === servicioId);
    if (existente) {
      await tx.honorarioMedico.updateMany({
        where: { id: existente.id, estado: { not: "LIQUIDADO" } },
        data: { totalServicio, comision: calcularComision(totalServicio, existente.porcentaje), pacienteId, consultaId },
      });
      continue;
    }

    const hermano = grupo.ingresos.flatMap((i) => i.honorarios).find((h) => h.medicoId === medicoId && h.servicioId === servicioId);
    const catalogo = consulta.detalles.find((d) => d.servicioId === servicioId)?.servicio.medicosServicios.find((ms) => ms.medicoId === medicoId);
    const porcentaje = money(hermano?.porcentaje ?? catalogo?.porcentajeHonorario);
    const comision = calcularComision(totalServicio, porcentaje);
    const datos = { id: randomUUID(), tenantId, ingresoId, medicoId, pacienteId, consultaId, servicioId, totalServicio };

    const yaPagado = await tx.egreso.findFirst({ where: { tenantId, referenciaTipo: HONORARIO_REVERTIDO, referenciaId: claveHonorario(consultaId, medicoId, servicioId) } });
    if (!yaPagado) {
      await tx.honorarioMedico.create({ data: { ...datos, porcentaje, comision, estado: "PENDIENTE" } });
      continue;
    }

    // El doctor ya cobró este honorario antes de que se revirtiera el pago: se respeta lo que se le pagó. Si ahora el paciente
    // paga por partes, se anota todo el valor que cubrió, para no pagárselo otra vez con los demás abonos.
    const pagado = money(yaPagado.monto);
    const valor = redondear(valorDeServicios(consulta).find((s) => s.servicioId === servicioId)?.valor ?? totalServicio);
    const cubierto = porcentaje > 0 ? redondear((pagado * 100) / porcentaje) : valor;
    const base = comision === pagado ? totalServicio : calcularComision(valor, porcentaje) === pagado || cubierto > valor ? valor : cubierto;
    const porcentajePagado = calcularComision(base, porcentaje) === pagado ? porcentaje : Math.min(redondear((pagado / base) * 100), 100);
    await tx.honorarioMedico.create({ data: { ...datos, totalServicio: base, porcentaje: porcentajePagado, comision: pagado, estado: "LIQUIDADO", fechaLiquidado: yaPagado.fecha } });
    await tx.egreso.update({ where: { id: yaPagado.id }, data: { esAutomatico: true, descripcionManual: null, referenciaTipo: "HONORARIO", referenciaId: datos.id } });
    // Lo que falta cambió: se reparte de nuevo con este honorario ya liquidado.
    return recalcularHonorarios(tx, tenantId, de);
  }
}

/** Consultas y financiamientos cuyos honorarios pendientes no coinciden con lo cobrado, por ejemplo los de antes de este cálculo. */
export async function getHonorariosDesfasados(tenantId: string) {
  const [consultas, ingresos] = await Promise.all([
    prisma.consulta.findMany({
      where: { tenantId, OR: [{ ingresos: { some: {} } }, { financiamientoId: { not: null } }, { ordenesCobro: { some: { financiamientoId: { not: null } } } }] },
      select: datosConsulta,
    }),
    prisma.ingreso.findMany({ where: { tenantId, OR: [{ consultaId: { not: null } }, { pago: { ordenCobro: { financiamientoId: { not: null } } } }] }, select: datosIngreso }),
  ]);
  const grupos = new Map<string, Grupo & { de: { consultaId?: string; financiamientoId?: string } }>();
  const llaveDe = new Map<string, string>();
  for (const consulta of consultas) {
    const financiamientoId = financiamientoDe(consulta);
    const llave = financiamientoId ?? consulta.id;
    llaveDe.set(consulta.id, llave);
    const grupo = grupos.get(llave) ?? { consultas: [], ingresos: [], de: financiamientoId ? { financiamientoId } : { consultaId: consulta.id } };
    grupo.consultas.push(consulta);
    grupos.set(llave, grupo);
  }
  for (const ingreso of ingresos) grupos.get(ingreso.pago?.ordenCobro.financiamientoId ?? llaveDe.get(ingreso.consultaId ?? "") ?? "")?.ingresos.push(ingreso);

  return [...grupos.values()].filter((grupo) => {
    const filas = repartirHonorarios(grupo);
    const pendientes = pendientesDe(grupo);
    return (
      filas.some((fila) => {
        const actual = pendientes.find((h) => mismaFila(h, fila));
        return !actual || money(actual.totalServicio) !== fila.totalServicio || money(actual.comision) !== calcularComision(fila.totalServicio, actual.porcentaje);
      }) || pendientes.some((h) => money(h.totalServicio) !== 0 && !filas.some((fila) => mismaFila(h, fila)))
    );
  }).map((grupo) => grupo.de);
}
