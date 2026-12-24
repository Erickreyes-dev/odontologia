"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import { createOrdenCobro } from "@/app/(protected)/ordenes-cobro/actions";
import { requirePermission } from "@/lib/authz";
import { aCentavos, cuotasSinOrden } from "@/lib/cobros";
import { textoDia } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { prisma } from "@/lib/prisma";
import { tenantWhere } from "@/lib/tenant-query";
import { getZonaClinica } from "@/lib/zona-clinica";
import { createPago, getCotizacionesAceptadas, getPlanesActivos } from "./actions";
import { getFinanciamientosFilas, getPagosRecibidos, getPorCobrar } from "./cobros-datos";
import type { Pestana } from "./cobros-tipos";
import { ESTADOS_FINANCIAMIENTO, METODOS_PAGO } from "./schema";

type Resultado = { success: true; pagoId: string } | { success: false; error: string };

const CobrarCuotasSchema = z.object({
  financiamientoId: z.string().min(1),
  /** Cuántas cuotas paga, empezando por la más antigua. */
  cantidad: z.number().int().min(1),
  /** Total que la persona vio en pantalla. Si ya no coincide, no se cobra. */
  total: z.number().positive(),
  metodo: z.enum(["EFECTIVO", "TARJETA", "TRANSFERENCIA", "SEGURO", "OTRO"]),
  referencia: z.string().max(100).nullable(),
  comentario: z.string().max(255).nullable(),
});

/** Cobra cuotas en un paso: genera la orden y registra el pago. Si el pago falla, la orden no queda pendiente. */
export async function cobrarCuotas(input: z.input<typeof CobrarCuotasSchema>): Promise<Resultado> {
  try {
    await requirePermission("crear_pagos");
    const datos = CobrarCuotasSchema.parse(input);
    const financiamiento = await prisma.financiamiento.findFirst({
      where: await tenantWhere<Prisma.FinanciamientoWhereInput>({ id: datos.financiamientoId, estado: { not: "CANCELADO" } }),
      select: {
        id: true,
        pacienteId: true,
        planTratamientoId: true,
        cuotasFinanciamiento: { where: { pagada: false }, select: { numero: true, monto: true } },
        ordenesCobro: { where: { estado: "PENDIENTE", esAnticipo: false }, select: { monto: true } },
      },
    });
    if (!financiamiento) return { success: false, error: "No se encontró el financiamiento." };

    const cuotas = cuotasSinOrden(financiamiento.cuotasFinanciamiento, financiamiento.ordenesCobro).slice(0, datos.cantidad);
    const centavos = cuotas.reduce((suma, cuota) => suma + aCentavos(cuota.monto), 0);
    if (cuotas.length !== datos.cantidad || centavos !== aCentavos(datos.total)) {
      return { success: false, error: "Las cuotas cambiaron mientras cobrabas. Actualiza la página y revisa el monto." };
    }

    const numeros = cuotas.map((cuota) => cuota.numero);
    const orden = await createOrdenCobro({
      pacienteId: financiamiento.pacienteId,
      planTratamientoId: financiamiento.planTratamientoId,
      financiamientoId: financiamiento.id,
      monto: centavos / 100,
      concepto: numeros.length === 1 ? `Cuota ${numeros[0]} de financiamiento` : `Cuotas ${numeros[0]} a ${numeros[numeros.length - 1]} de financiamiento`,
    });
    if (!orden.success) return orden;

    const pago = await createPago({
      ordenCobroId: orden.data.id,
      monto: centavos / 100,
      metodo: datos.metodo,
      referencia: datos.referencia,
      comentario: datos.comentario,
      esAbono: false,
    });
    if (!pago.success) {
      // Solo se borra la orden recién creada, y solo si de verdad quedó sin pagos.
      await prisma.ordenDeCobro.deleteMany({
        where: await tenantWhere<Prisma.OrdenDeCobroWhereInput>({ id: orden.data.id, estado: "PENDIENTE", pagos: { none: {} } }),
      });
      return pago;
    }

    revalidatePath("/pagos");
    return { success: true, pagoId: pago.data.id };
  } catch (error) {
    console.error("Error al cobrar cuotas:", error);
    return { success: false, error: error instanceof Error && error.name === "PermissionError" ? error.message : "No se pudo registrar el pago. Intenta de nuevo." };
  }
}

const etiqueta = (opciones: readonly { value: string; label: string }[], valor: string) => opciones.find((opcion) => opcion.value === valor)?.label ?? valor;

/** Filas del Excel de la pestaña abierta, con todos los resultados. */
export async function getFilasExcelCobros(pestana: Pestana, filtros: { buscar: string; pacienteId: string }): Promise<Record<string, unknown>[]> {
  await requirePermission("ver_pagos");
  const zona = await getZonaClinica();
  const fecha = (dia: string) => textoDia(dia, "dd/MM/yyyy");

  if (pestana === "pagos") {
    const { pagos } = await getPagosRecibidos({ ...filtros, pagina: 1, todos: true }, zona);
    return pagos.map((pago) => ({
      Fecha: fecha(pago.dia),
      Paciente: pago.paciente,
      Concepto: pago.concepto,
      Monto: pago.monto,
      Método: etiqueta(METODOS_PAGO, pago.metodo),
      Referencia: pago.referencia ?? "",
      Recibo: pago.recibo ?? "",
      Estado: pago.estado === "REVERTIDO" ? "Revertido" : pago.esAbono ? "Abono" : "Pagado",
    }));
  }

  const normal = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const incluye = (fila: { paciente: string; pacienteId: string }) =>
    normal(fila.paciente).includes(normal(filtros.buscar.trim())) && (!filtros.pacienteId || fila.pacienteId === filtros.pacienteId);

  const porCobrar = await getPorCobrar(zona);
  if (pestana === "financiamientos") {
    return (await getFinanciamientosFilas(porCobrar, zona)).filter(incluye).map((fila) => ({
      Paciente: fila.paciente,
      Plan: fila.plan ?? "",
      "Monto total": fila.montoTotal,
      "Cuotas pagadas": `${fila.pagadas} de ${fila.cuotas}`,
      "Próxima cuota": fila.proxima ? fecha(fila.proxima) : "",
      Saldo: fila.saldo,
      Estado: etiqueta(ESTADOS_FINANCIAMIENTO, fila.estado),
    }));
  }
  return porCobrar.filter(incluye).map((fila) => ({
    Paciente: fila.paciente,
    Concepto: fila.concepto,
    Fecha: fecha(fila.dia),
    Monto: fila.tipo === "orden" ? fila.monto : fila.saldo,
    Abonado: fila.tipo === "orden" ? fila.abonado : 0,
    Saldo: fila.saldo,
  }));
}

/** Datos para elegir en "Nueva orden" y "Nuevo financiamiento". */
export async function getDatosNuevoCobro() {
  await requirePermission("crear_pagos", "crear_financiamiento");
  const [pacientes, planes, planesActivos, cotizaciones, financiamientos] = await Promise.all([
    prisma.paciente.findMany({
      where: await tenantWhere<Prisma.PacienteWhereInput>({ activo: true }),
      select: { id: true, nombre: true, apellido: true, identidad: true },
      orderBy: [{ nombre: "asc" }, { apellido: "asc" }],
    }),
    prisma.planTratamiento.findMany({
      where: await tenantWhere<Prisma.PlanTratamientoWhereInput>(),
      select: { id: true, nombre: true, pacienteId: true },
      orderBy: { nombre: "asc" },
    }),
    getPlanesActivos(),
    getCotizacionesAceptadas(),
    prisma.financiamiento.findMany({
      where: await tenantWhere<Prisma.FinanciamientoWhereInput>({ estado: { not: "CANCELADO" }, cuotasFinanciamiento: { some: { pagada: false } } }),
      select: {
        id: true,
        pacienteId: true,
        planTratamiento: { select: { nombre: true } },
        cuotasFinanciamiento: { where: { pagada: false }, select: { numero: true, monto: true } },
        ordenesCobro: { where: { estado: "PENDIENTE", esAnticipo: false }, select: { monto: true } },
      },
    }),
  ]);
  return {
    pacientes: pacientes.map((paciente) => ({ id: paciente.id, nombre: `${paciente.nombre} ${paciente.apellido}`, identidad: paciente.identidad })),
    planes,
    planesActivos: planesActivos.map(({ id, nombre, pacienteId, montoTotal, disponible }) => ({ id, nombre, pacienteId, montoTotal, disponible })),
    cotizaciones: cotizaciones.map(({ id, total, pacienteId, disponible }) => ({ id, total, pacienteId, disponible })),
    // Solo la próxima cuota que aún no tiene orden, para no cobrar la misma dos veces.
    financiamientos: financiamientos.flatMap((financiamiento) => {
      const [cuota] = cuotasSinOrden(financiamiento.cuotasFinanciamiento, financiamiento.ordenesCobro);
      return cuota
        ? [{ id: financiamiento.id, pacienteId: financiamiento.pacienteId, nombre: financiamiento.planTratamiento?.nombre ?? "financiamiento", numero: cuota.numero, monto: Number(cuota.monto) }]
        : [];
    }),
  };
}
