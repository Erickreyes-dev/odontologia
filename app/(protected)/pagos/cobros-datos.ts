import "server-only";

import { aCentavos, cuotasSinOrden } from "@/lib/cobros";
import { diaEnZona, rangoDeDias } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import type { FinanciamientoFila, OrdenAnulada, PagoRecibido, PaginaPagos, PorCobrar } from "./cobros-tipos";

const POR_PAGINA = 30;
const nombreDe = (paciente: { nombre: string; apellido: string }) => `${paciente.nombre} ${paciente.apellido}`;
const sumar = (montos: unknown[]) => montos.reduce<number>((total, monto) => total + aCentavos(monto), 0) / 100;

const conConcepto = {
  concepto: true,
  consulta: { select: { detalles: { select: { servicio: { select: { nombre: true } } } } } },
  financiamientoId: true,
} satisfies Prisma.OrdenDeCobroSelect;

type ConConcepto = Prisma.OrdenDeCobroGetPayload<{ select: typeof conConcepto }>;

/** Lo que se hizo, en lugar de "Consulta #1a2b3c4d - Servicios". */
function conceptoLegible({ concepto, consulta, financiamientoId }: ConConcepto) {
  const servicios = Array.from(new Set(consulta?.detalles.map((detalle) => detalle.servicio.nombre) ?? []));
  if (!financiamientoId && servicios.length > 0) {
    return servicios.length > 2 ? `${servicios.slice(0, 2).join(", ")} y ${servicios.length - 2} más` : servicios.join(" y ");
  }
  return concepto.replace(/^Consulta #[0-9a-f]{8} - /i, "");
}

const nombreCuotas = (numeros: number[]) => {
  if (numeros.length === 1) return `Cuota ${numeros[0]}`;
  if (numeros.length === 2) return `Cuotas ${numeros[0]} y ${numeros[1]}`;
  return `Cuotas ${numeros[0]} a ${numeros[numeros.length - 1]}`;
};

/** Todo lo que se le debe a la clínica, o lo que debe un paciente, de lo más antiguo a lo más reciente. */
export async function getPorCobrar(zona: string, pacienteId?: string): Promise<PorCobrar[]> {
  const [ordenes, financiamientos] = await Promise.all([
    prisma.ordenDeCobro.findMany({
      where: await tenantWhere<Prisma.OrdenDeCobroWhereInput>({ estado: "PENDIENTE", ...(pacienteId && { pacienteId }) }),
      select: {
        id: true,
        monto: true,
        fechaEmision: true,
        pacienteId: true,
        ...conConcepto,
        paciente: { select: { nombre: true, apellido: true } },
        pagos: { where: { estado: { not: "REVERTIDO" } }, select: { monto: true } },
      },
    }),
    prisma.financiamiento.findMany({
      where: await tenantWhere<Prisma.FinanciamientoWhereInput>({
        estado: { not: "CANCELADO" },
        cuotasFinanciamiento: { some: { pagada: false } },
        ...(pacienteId && { pacienteId }),
      }),
      select: {
        id: true,
        pacienteId: true,
        paciente: { select: { nombre: true, apellido: true } },
        planTratamiento: { select: { nombre: true } },
        cuotasFinanciamiento: { where: { pagada: false }, select: { id: true, numero: true, monto: true, fechaVencimiento: true } },
        ordenesCobro: { where: { estado: "PENDIENTE", esAnticipo: false }, select: { monto: true } },
      },
    }),
  ]);

  const filas: PorCobrar[] = ordenes.map((orden) => {
    const abonado = sumar(orden.pagos.map((pago) => pago.monto));
    return {
      tipo: "orden",
      clave: `orden:${orden.id}`,
      id: orden.id,
      pacienteId: orden.pacienteId,
      paciente: nombreDe(orden.paciente),
      concepto: conceptoLegible(orden),
      dia: diaEnZona(orden.fechaEmision, zona),
      monto: Number(orden.monto),
      abonado,
      saldo: Math.max(aCentavos(orden.monto) - aCentavos(abonado), 0) / 100,
      financiamientoId: orden.financiamientoId,
    };
  });

  for (const financiamiento of financiamientos) {
    const cuotas = cuotasSinOrden(financiamiento.cuotasFinanciamiento, financiamiento.ordenesCobro).map((cuota) => ({
      id: cuota.id,
      numero: cuota.numero,
      monto: Number(cuota.monto),
      vence: diaEnZona(cuota.fechaVencimiento, zona),
    }));
    if (cuotas.length === 0) continue;
    const plan = financiamiento.planTratamiento?.nombre;
    filas.push({
      tipo: "cuotas",
      clave: `financiamiento:${financiamiento.id}`,
      id: financiamiento.id,
      pacienteId: financiamiento.pacienteId,
      paciente: nombreDe(financiamiento.paciente),
      concepto: `${nombreCuotas(cuotas.map((cuota) => cuota.numero))}, ${plan ?? "financiamiento"}`,
      dia: cuotas[0].vence,
      saldo: sumar(cuotas.map((cuota) => cuota.monto)),
      cuotas,
    });
  }

  return filas.sort((a, b) => a.dia.localeCompare(b.dia) || a.paciente.localeCompare(b.paciente, "es"));
}

export async function getCobradoHoy(hoy: string, zona: string) {
  const { _sum } = await prisma.pago.aggregate({
    where: await tenantWhere<Prisma.PagoWhereInput>({ estado: { not: "REVERTIDO" }, fechaPago: rangoDeDias(hoy, hoy, zona) }),
    _sum: { monto: true },
  });
  return Number(_sum.monto ?? 0);
}

export async function getOrdenesAnuladas(zona: string): Promise<OrdenAnulada[]> {
  const ordenes = await prisma.ordenDeCobro.findMany({
    where: await tenantWhere<Prisma.OrdenDeCobroWhereInput>({ estado: "ANULADA" }),
    select: { id: true, monto: true, fechaEmision: true, ...conConcepto, paciente: { select: { nombre: true, apellido: true } } },
    orderBy: { fechaEmision: "desc" },
    take: 100,
  });
  return ordenes.map((orden) => ({
    id: orden.id,
    paciente: nombreDe(orden.paciente),
    concepto: conceptoLegible(orden),
    dia: diaEnZona(orden.fechaEmision, zona),
    monto: Number(orden.monto),
  }));
}

export async function getPagosRecibidos({ buscar, pacienteId, pagina, todos = false }: { buscar: string; pacienteId: string; pagina: number; todos?: boolean }, zona: string): Promise<PaginaPagos> {
  const palabras = buscar.trim().split(/\s+/).filter(Boolean).slice(0, 6);
  const where = await tenantWhere<Prisma.PagoWhereInput>({
    ...(pacienteId && { ordenCobro: { pacienteId } }),
    AND: palabras.map((palabra) => ({
      OR: [
        { referencia: { contains: palabra } },
        { recibo: { numero: { contains: palabra } } },
        { ordenCobro: { concepto: { contains: palabra } } },
        { ordenCobro: { paciente: { nombre: { contains: palabra } } } },
        { ordenCobro: { paciente: { apellido: { contains: palabra } } } },
      ],
    })),
  });
  const total = await prisma.pago.count({ where });
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const actual = Math.min(pagina, paginas);
  const pagos = await prisma.pago.findMany({
    where,
    select: {
      id: true,
      monto: true,
      metodo: true,
      referencia: true,
      fechaPago: true,
      estado: true,
      esAbono: true,
      recibo: { select: { numero: true } },
      ordenCobro: { select: { ...conConcepto, paciente: { select: { nombre: true, apellido: true } } } },
    },
    orderBy: [{ fechaPago: "desc" }, { createAt: "desc" }],
    ...(todos ? {} : { skip: (actual - 1) * POR_PAGINA, take: POR_PAGINA }),
  });
  return {
    total,
    pagina: actual,
    paginas,
    pagos: pagos.map(
      (pago): PagoRecibido => ({
        id: pago.id,
        paciente: nombreDe(pago.ordenCobro.paciente),
        concepto: conceptoLegible(pago.ordenCobro),
        dia: diaEnZona(pago.fechaPago, zona),
        monto: Number(pago.monto),
        metodo: pago.metodo,
        referencia: pago.referencia,
        recibo: pago.recibo?.numero ?? null,
        estado: pago.estado,
        esAbono: pago.esAbono,
      }),
    ),
  };
}

export async function getFinanciamientosFilas(porCobrar: PorCobrar[], zona: string): Promise<FinanciamientoFila[]> {
  const financiamientos = await prisma.financiamiento.findMany({
    where: await tenantWhere<Prisma.FinanciamientoWhereInput>(),
    select: {
      id: true,
      pacienteId: true,
      estado: true,
      montoTotal: true,
      cuotas: true,
      paciente: { select: { nombre: true, apellido: true } },
      planTratamiento: { select: { nombre: true } },
      cuotasFinanciamiento: { select: { monto: true, pagada: true, fechaVencimiento: true }, orderBy: { numero: "asc" } },
    },
    orderBy: { createAt: "desc" },
  });
  return financiamientos.map((financiamiento) => {
    const pendientes = financiamiento.cuotasFinanciamiento.filter((cuota) => !cuota.pagada);
    return {
      id: financiamiento.id,
      pacienteId: financiamiento.pacienteId,
      paciente: nombreDe(financiamiento.paciente),
      plan: financiamiento.planTratamiento?.nombre ?? null,
      estado: financiamiento.estado,
      montoTotal: Number(financiamiento.montoTotal),
      saldo: sumar(pendientes.map((cuota) => cuota.monto)),
      cuotas: financiamiento.cuotas,
      pagadas: financiamiento.cuotasFinanciamiento.length - pendientes.length,
      proxima: pendientes[0] ? diaEnZona(pendientes[0].fechaVencimiento, zona) : null,
      // Si ya hay una orden por la cuota, se cobra esa antes que la siguiente.
      claveCobro:
        porCobrar.find((fila) => (fila.tipo === "orden" ? fila.financiamientoId === financiamiento.id : false))?.clave ??
        porCobrar.find((fila) => fila.tipo === "cuotas" && fila.id === financiamiento.id)?.clave ??
        null,
    };
  });
}
