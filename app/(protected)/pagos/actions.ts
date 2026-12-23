"use server";

import { requirePermission } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { addMonths } from "date-fns";
import {
  CreateFinanciamientoSchema,
  CreatePagoSchema,
  UpdatePagoFechaSchema,
  type CreateFinanciamientoInput,
  type CreatePagoInput,
  PagoWithRelations,
  FinanciamientoDetalle,
  Recibo,
} from "./schema";
import { MetodoPago, PagoEstado, FinanciamientoEstado, ReciboTipoConcepto } from "@/lib/generated/prisma";
import { tenantWhere, withTenantData } from "@/lib/tenant-query";
import { Prisma } from "@/lib/generated/prisma";
import { getSession, getSessionPermisos } from "@/auth";
import { EmailService } from "@/lib/sendEmail";
import { buildDoctorFromAddress, resolveDoctorSenderName } from "@/lib/doctor-mailer";
import { generatePagoEmailHtml } from "@/lib/templates/clinical-notifications";
import { getTenantEmailBranding } from "@/lib/tenant-branding";
import { formatWhatsappDate, sendTenantWhatsappTextMessage } from "@/lib/tenant-whatsapp";
import { syncIngresoFromPago } from "@/lib/accounting/sync";
import { getTenantContext } from "@/lib/tenant";
import { formatMoneyAmount } from "@/lib/currency-format";
import { getTenantCurrency } from "@/lib/tenant-currency";

const CENTRAL_AMERICA_OFFSET_MS = 6 * 60 * 60 * 1000;

const toCentralAmericaTime = (date?: Date | null) =>
  date ? new Date(date.getTime() - CENTRAL_AMERICA_OFFSET_MS) : date;

const getMetodoPagoLabel = (metodo: MetodoPago) => {
  switch (metodo) {
    case MetodoPago.EFECTIVO:
      return "Efectivo";
    case MetodoPago.TARJETA:
      return "Tarjeta";
    case MetodoPago.TRANSFERENCIA:
      return "Transferencia";
    case MetodoPago.SEGURO:
      return "Seguro";
    case MetodoPago.OTRO:
      return "Otro";
    default:
      return metodo;
  }
};

async function calcularMontoPendientePlan(planTratamientoId: string): Promise<number> {
  const plan = await prisma.planTratamiento.findFirst({
    where: await tenantWhere<Prisma.PlanTratamientoWhereInput>({ id: planTratamientoId }),
    include: {
      etapas: {
        include: { servicios: { include: { servicio: true } } },
      },
      ordenesCobro: {
        where: {
          estado: "PAGADA",
          financiamientoId: null,
        },
        select: { monto: true },
      },
    },
  });

  if (!plan) return 0;

  const totalPlan = plan.etapas.reduce((acc, etapa) => {
    const subtotal = etapa.servicios.reduce((sum, servicio) => {
      const precio = Number(servicio.precioAplicado ?? servicio.servicio.precioBase);
      return sum + precio * servicio.cantidad;
    }, 0);
    return acc + subtotal;
  }, 0);

  const totalPagadoSinFinanciamiento = plan.ordenesCobro.reduce(
    (acc, orden) => acc + Number(orden.monto),
    0
  );

  return Math.max(totalPlan - totalPagadoSinFinanciamiento, 0);
}

async function generarNumeroRecibo(tx: Prisma.TransactionClient): Promise<string> {
  const actualYear = new Date().getFullYear();
  const conteo = await tx.recibo.count({
    where: await tenantWhere<Prisma.ReciboWhereInput>({
      fechaEmision: {
        gte: new Date(actualYear, 0, 1),
        lte: new Date(actualYear, 11, 31, 23, 59, 59, 999),
      },
    }),
  });

  return `REC-${actualYear}-${String(conteo + 1).padStart(6, "0")}`;
}

async function recalcularSaldoFinanciamiento(
  tx: Prisma.TransactionClient,
  financiamientoId: string
): Promise<void> {
  const cuotasPendientes = await tx.cuotaFinanciamiento.findMany({
    where: await tenantWhere<Prisma.CuotaFinanciamientoWhereInput>({
      financiamientoId,
      pagada: false,
    }),
    select: { monto: true },
  });

  const nuevoSaldo = cuotasPendientes.reduce((acc, cuota) => acc + Number(cuota.monto), 0);

  await tx.financiamiento.update({
    where: { id: financiamientoId },
    data: {
      saldo: nuevoSaldo,
      estado: nuevoSaldo <= 0 ? FinanciamientoEstado.PAGADO : FinanciamientoEstado.ACTIVO,
    },
  });
}

async function eliminarIngresoDePagoRevertido(tx: Prisma.TransactionClient, pagoId: string): Promise<void> {
  const ingreso = await tx.ingreso.findUnique({
    where: { pagoId },
    include: { honorarios: { select: { id: true } } },
  });

  if (!ingreso) return;

  const honorarioIds = ingreso.honorarios.map((honorario) => honorario.id);
  if (honorarioIds.length > 0) {
    await tx.egreso.deleteMany({
      where: await tenantWhere<Prisma.EgresoWhereInput>({
        referenciaTipo: "HONORARIO",
        referenciaId: { in: honorarioIds },
      }),
    });
  }

  await tx.ingreso.delete({ where: { id: ingreso.id } });
}

async function crearReciboPago(tx: Prisma.TransactionClient, payload: {
  pagoId: string;
  ordenCobroId: string;
  monto: number;
  tipoConcepto: ReciboTipoConcepto;
  fechaPago: Date;
  notas?: string;
  detalles: Array<{
    descripcion: string;
    cantidad: number;
    precioUnitario: number;
    subtotal: number;
    referenciaTipo?: string;
    referenciaId?: string;
  }>;
}) {
  const session = await getSession();
  const numero = await generarNumeroRecibo(tx);
  const { tenantId } = await getTenantContext();
  const { currency } = await getTenantCurrency(tenantId, tx);

  await tx.recibo.create({
    data: await withTenantData({
      id: randomUUID(),
      pagoId: payload.pagoId,
      numero,
      fechaEmision: payload.fechaPago,
      tipoConcepto: payload.tipoConcepto,
      moneda: currency,
      subtotal: payload.monto,
      descuento: 0,
      impuesto: 0,
      total: payload.monto,
      notas: payload.notas ?? `Recibo generado desde pago #${payload.pagoId.slice(0, 8)}`,
      emitidoPorUsuario: session?.IdUser,
      detalles: {
        create: await Promise.all(
          payload.detalles.map(async (detalle) =>
            withTenantData({
            id: randomUUID(),
              descripcion: detalle.descripcion,
              cantidad: detalle.cantidad,
              precioUnitario: detalle.precioUnitario,
              subtotal: detalle.subtotal,
              referenciaTipo: detalle.referenciaTipo ?? "ORDEN_COBRO",
              referenciaId: detalle.referenciaId ?? payload.ordenCobroId,
            })
          )
        ),
      },
    }),
  });
}

/**
 * Crea un financiamiento y genera las cuotas automáticamente
 */
export async function createFinanciamiento(
  data: CreateFinanciamientoInput
): Promise<
  | { success: true; data: FinanciamientoDetalle }
  | { success: false; error: string }
> {
  try {
  await requirePermission("crear_financiamiento");
    const montoPlan =
      data.planTratamientoId ? await calcularMontoPendientePlan(data.planTratamientoId) : null;
    const validated = CreateFinanciamientoSchema.parse({
      ...data,
      montoTotal: montoPlan && montoPlan > 0 ? montoPlan : data.montoTotal,
    });
    const [paciente, cotizacion, plan] = await Promise.all([
      prisma.paciente.findFirst({
        where: await tenantWhere<Prisma.PacienteWhereInput>({ id: validated.pacienteId, activo: true }),
        select: { id: true },
      }),
      validated.cotizacionId
        ? prisma.cotizacion.findFirst({
            where: await tenantWhere<Prisma.CotizacionWhereInput>({
              id: validated.cotizacionId,
              pacienteId: validated.pacienteId,
            }),
            select: { id: true },
          })
        : null,
      validated.planTratamientoId
        ? prisma.planTratamiento.findFirst({
            where: await tenantWhere<Prisma.PlanTratamientoWhereInput>({
              id: validated.planTratamientoId,
              pacienteId: validated.pacienteId,
            }),
            select: { id: true },
          })
        : null,
    ]);

    if (!paciente) {
      return { success: false, error: "Paciente no válido para este tenant" };
    }

    if (validated.cotizacionId && !cotizacion) {
      return { success: false, error: "Cotización no válida para este tenant" };
    }

    if (validated.planTratamientoId && !plan) {
      return { success: false, error: "Plan de tratamiento no válido para este tenant" };
    }

    const anticipo = Number(validated.anticipo);
    const montoTotal = Number(validated.montoTotal);
    const interes = Number(validated.interes);
    const cuotas = validated.cuotas;
    const saldoInicial = montoTotal - anticipo;

    if (saldoInicial <= 0) {
      return { success: false, error: "El monto total debe ser mayor al anticipo" };
    }

    const montoConInteres = saldoInicial * (1 + interes / 100);
    const montoConInteresCentavos = Math.round(montoConInteres * 100);
    const cuotaBaseCentavos = Math.floor(montoConInteresCentavos / cuotas);
    const cuotasConCentavoExtra = montoConInteresCentavos % cuotas;

    const result = await prisma.$transaction(async (tx) => {
      const financiamiento = await tx.financiamiento.create({
        data: await withTenantData({
          id: randomUUID(),
          pacienteId: validated.pacienteId,
          cotizacionId: validated.cotizacionId || null,
          planTratamientoId: validated.planTratamientoId || null,
          montoTotal,
          anticipo,
          saldo: montoConInteresCentavos / 100,
          cuotas,
          interes,
          fechaInicio: validated.fechaInicio,
          estado: FinanciamientoEstado.ACTIVO,
        }),
        include: { paciente: true },
      });

      const cuotasLista = [];
      for (let i = 1; i <= cuotas; i++) {
        const fechaVenc = addMonths(validated.fechaInicio, i);
        const montoCuotaCentavos =
          cuotaBaseCentavos + (i <= cuotasConCentavoExtra ? 1 : 0);
        const cuota = await tx.cuotaFinanciamiento.create({
          data: await withTenantData({
            id: randomUUID(),
            financiamientoId: financiamiento.id,
            numero: i,
            monto: montoCuotaCentavos / 100,
            fechaVencimiento: fechaVenc,
            pagada: false,
          }),
        });
        cuotasLista.push({
          id: cuota.id,
          financiamientoId: cuota.financiamientoId,
          numero: cuota.numero,
          monto: Number(cuota.monto),
          fechaVencimiento: cuota.fechaVencimiento,
          pagada: cuota.pagada,
          fechaPago: cuota.fechaPago,
          pagoId: cuota.pagoId,
        });
      }

      return {
        ...financiamiento,
        pacienteNombre: `${financiamiento.paciente.nombre} ${financiamiento.paciente.apellido}`,
        cuotasLista,
        totalPagado: anticipo,
      };
    });

    revalidatePath("/pagos");
    revalidatePath(`/pacientes/${validated.pacienteId}/perfil`);

    return {
      success: true,
      data: {
        id: result.id,
        pacienteId: result.pacienteId,
        cotizacionId: result.cotizacionId,
        planTratamientoId: result.planTratamientoId,
        montoTotal: Number(result.montoTotal),
        anticipo: Number(result.anticipo),
        saldo: Number(result.saldo),
        cuotas: result.cuotas,
        interes: Number(result.interes),
        fechaInicio: result.fechaInicio,
        fechaFin: result.fechaFin,
        estado: result.estado,
        pacienteNombre: result.pacienteNombre,
        cuotasLista: result.cuotasLista,
        totalPagado: result.totalPagado,
      },
    };
  } catch (error) {
    console.error("Error al crear financiamiento:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error al crear financiamiento",
    };
  }
}

/**
 * Crea un pago. Si está vinculado a financiamiento/cuota, marca la cuota como pagada y actualiza el saldo.
 */
export async function createPago(
 data: CreatePagoInput
): Promise<{ success: true; data: PagoWithRelations } | { success: false; error: string }> {
  try {
  await requirePermission("crear_pagos");
    const validated = CreatePagoSchema.parse(data);
    const monto = validated.monto;

    const pago = await prisma.$transaction(async (tx) => {
      const orden = await tx.ordenDeCobro.findFirst({
        where: await tenantWhere<Prisma.OrdenDeCobroWhereInput>({ id: validated.ordenCobroId }),
        include: {
          financiamiento: true,
          paciente: true,
          consulta: {
            include: {
              detalles: {
                include: {
                  servicio: true,
                },
              },
            },
          },
        },
      });

      if (!orden) {
        throw new Error("Orden de cobro no encontrada");
      }

      if (orden.estado !== "PENDIENTE") {
        throw new Error("La orden de cobro no está pendiente de pago");
      }

      const pagoExistente = await tx.pago.findFirst({
        where: await tenantWhere<Prisma.PagoWhereInput>({
          ordenCobroId: validated.ordenCobroId,
          estado: { not: PagoEstado.REVERTIDO },
        }),
      });

      if (pagoExistente && !pagoExistente.esAbono) {
        throw new Error("La orden de cobro ya tiene un pago registrado");
      }

      const montoPrevio = pagoExistente?.esAbono ? Number(pagoExistente.monto) : 0;
      const totalPagado = montoPrevio + monto;
      const saldoOrden = Math.max(Number(orden.monto) - montoPrevio, 0);
      const esAbono = totalPagado < Number(orden.monto);

      if (monto > saldoOrden && saldoOrden > 0) {
        throw new Error(`El monto excede el saldo pendiente de la orden (${saldoOrden.toFixed(2)})`);
      }

      const pagoCreado = pagoExistente
        ? await tx.pago.update({
            where: { id: pagoExistente.id },
            data: {
              monto: totalPagado,
              metodo: validated.metodo as MetodoPago,
              referencia: validated.referencia || pagoExistente.referencia,
              comentario: validated.comentario || pagoExistente.comentario,
              esAbono,
              fechaPago: esAbono ? pagoExistente.fechaPago : new Date(),
              estado: PagoEstado.REGISTRADO,
            },
          })
        : await tx.pago.create({
            data: await withTenantData({
              id: randomUUID(),
              ordenCobroId: validated.ordenCobroId,
              monto,
              metodo: validated.metodo as MetodoPago,
              referencia: validated.referencia || null,
              comentario: validated.comentario || null,
              estado: PagoEstado.REGISTRADO,
              esAbono,
            }),
          });

      let estadoFinal = PagoEstado.REGISTRADO;
      let tipoConcepto: ReciboTipoConcepto = ReciboTipoConcepto.OTRO;
      const cuotasAplicadas: number[] = [];
      let notasRecibo: string | undefined;
      let detalleRecibo: Array<{
        descripcion: string;
        cantidad: number;
        precioUnitario: number;
        subtotal: number;
        referenciaTipo?: string;
        referenciaId?: string;
      }> = [];

      if (orden.financiamientoId && validated.cuotaId) {
        tipoConcepto = ReciboTipoConcepto.CUOTA_FINANCIAMIENTO;
        const cuota = await tx.cuotaFinanciamiento.findFirst({
          where: await tenantWhere<Prisma.CuotaFinanciamientoWhereInput>({
            id: validated.cuotaId,
            financiamientoId: orden.financiamientoId,
            pagada: false,
          }),
          include: { financiamiento: true },
        });

        if (cuota && Number(cuota.monto) <= monto) {
          const montoCuota = Number(cuota.monto);
          cuotasAplicadas.push(cuota.numero);
          await tx.cuotaFinanciamiento.update({
            where: { id: cuota.id },
            data: {
              pagada: true,
              fechaPago: new Date(),
              pagoId: pagoCreado.id,
            },
          });

          await recalcularSaldoFinanciamiento(tx, cuota.financiamientoId);

          await tx.pago.update({
            where: { id: pagoCreado.id },
            data: { estado: PagoEstado.REGISTRADO },
          });
          estadoFinal = PagoEstado.REGISTRADO;
        }
      } else if (orden.financiamientoId && !validated.cuotaId) {
        tipoConcepto = ReciboTipoConcepto.CUOTA_FINANCIAMIENTO;
        const cuotasPendientes = await tx.cuotaFinanciamiento.findMany({
          where: await tenantWhere<Prisma.CuotaFinanciamientoWhereInput>({
            financiamientoId: orden.financiamientoId,
            pagada: false,
          }),
          orderBy: { numero: "asc" },
          include: { financiamiento: true },
        });

        let montoRestante = monto;
        for (const cuota of cuotasPendientes) {
          if (montoRestante <= 0) break;
          const montoCuota = Number(cuota.monto);
          if (montoRestante >= montoCuota) {
            cuotasAplicadas.push(cuota.numero);
            await tx.cuotaFinanciamiento.update({
              where: { id: cuota.id },
              data: {
                pagada: true,
                fechaPago: new Date(),
                pagoId: pagoCreado.id,
              },
            });
            montoRestante -= montoCuota;

            await recalcularSaldoFinanciamiento(tx, cuota.financiamientoId);
          }
        }
        if (montoRestante < monto) {
          await tx.pago.update({
            where: { id: pagoCreado.id },
            // Ajusta el update para reflejar correctamente el estado "APLICADO" si hubo aplicación parcial del pago
            // Ajusta el update para reflejar correctamente el estado "REGISTRADO" si hubo aplicación parcial del pago
            data: { estado: PagoEstado.REGISTRADO },
          });
          estadoFinal = PagoEstado.REGISTRADO;
        }
      } else if (orden.planTratamientoId) {
        tipoConcepto = ReciboTipoConcepto.PLAN_TRATAMIENTO;
      } else if (orden.consultaId) {
        tipoConcepto = ReciboTipoConcepto.CONSULTA;
      }

      if (orden.consultaId && orden.consulta?.detalles?.length) {
        detalleRecibo = orden.consulta.detalles.map((detalle) => {
          const precioUnitario = Number(detalle.precioAplicado);
          const cantidad = detalle.cantidad;
          return {
            descripcion: detalle.servicio.nombre,
            cantidad,
            precioUnitario,
            subtotal: precioUnitario * cantidad,
            referenciaTipo: "CONSULTA_SERVICIO",
            referenciaId: detalle.id,
          };
        });
      }

      if (orden.financiamientoId) {
        const cuotasFinanciamiento = await tx.cuotaFinanciamiento.findMany({
          where: await tenantWhere<Prisma.CuotaFinanciamientoWhereInput>({
            financiamientoId: orden.financiamientoId,
          }),
          orderBy: { numero: "asc" },
        });

        if (cuotasAplicadas.length > 0) {
          detalleRecibo = cuotasFinanciamiento
            .filter((cuota) => cuotasAplicadas.includes(cuota.numero))
            .map((cuota) => {
              const montoCuota = Number(cuota.monto);
              return {
                descripcion: `Pago cuota #${cuota.numero}`,
                cantidad: 1,
                precioUnitario: montoCuota,
                subtotal: montoCuota,
                referenciaTipo: "CUOTA_FINANCIAMIENTO",
                referenciaId: cuota.id,
              };
            });
        }

        const cuotasPagadas = cuotasFinanciamiento
          .filter((cuota) => cuota.pagada)
          .map((cuota) => `#${cuota.numero}`)
          .join(", ");
        const cuotasPendientes = cuotasFinanciamiento
          .filter((cuota) => !cuota.pagada)
          .map((cuota) => `#${cuota.numero}`)
          .join(", ");

        notasRecibo = [
          `Cuotas abonadas en este pago: ${
            cuotasAplicadas.length ? cuotasAplicadas.map((numero) => `#${numero}`).join(", ") : "Ninguna"
          }`,
          `Cuotas pagadas: ${cuotasPagadas || "Ninguna"}`,
          `Cuotas restantes: ${cuotasPendientes || "Ninguna"}`,
        ].join("\n");
      }

      if (detalleRecibo.length === 0) {
        detalleRecibo = [
          {
            descripcion: orden.concepto,
            cantidad: 1,
            precioUnitario: monto,
            subtotal: monto,
            referenciaTipo: "ORDEN_COBRO",
            referenciaId: orden.id,
          },
        ];
      }

      if (esAbono) {
        detalleRecibo = [{
          descripcion: `Abono a ${orden.concepto}`,
          cantidad: 1,
          precioUnitario: monto,
          subtotal: monto,
          referenciaTipo: "ORDEN_COBRO",
          referenciaId: orden.id,
        }];
      }

      await tx.ordenDeCobro.update({
        where: { id: orden.id },
        data: esAbono ? { estado: "PENDIENTE", fechaPago: null } : { estado: "PAGADA", fechaPago: new Date() },
      });

      if (pagoExistente) {
        await tx.recibo.updateMany({
          where: await tenantWhere<Prisma.ReciboWhereInput>({ pagoId: pagoCreado.id }),
          data: {
            subtotal: totalPagado,
            total: totalPagado,
            notas: esAbono
              ? `Abono acumulado. Saldo pendiente: ${Math.max(Number(orden.monto) - totalPagado, 0).toFixed(2)}`
              : "Pago completado con abono previo.",
          },
        });
      } else {
        await crearReciboPago(tx, {
          pagoId: pagoCreado.id,
          ordenCobroId: orden.id,
          monto,
          tipoConcepto: esAbono ? ReciboTipoConcepto.ANTICIPO : tipoConcepto,
          fechaPago: pagoCreado.fechaPago,
          notas: esAbono
            ? `Abono registrado. Saldo pendiente: ${Math.max(Number(orden.monto) - totalPagado, 0).toFixed(2)}`
            : notasRecibo,
          detalles: detalleRecibo,
        });
      }

      if (!esAbono) {
        await syncIngresoFromPago(pagoCreado.id, tx);
      }

      return { ...pagoCreado, estado: estadoFinal, ordenPacienteId: orden.pacienteId };
    });

    const pagoCompleto = await getPagoById(pago.id);
    if (pagoCompleto) {
      revalidatePath("/pagos");
      revalidatePath("/ordenes-cobro");
      revalidatePath("/contabilidad/ingresos");
      revalidatePath("/contabilidad/honorarios");
      if (pago.ordenPacienteId) {
        revalidatePath(`/pacientes/${pago.ordenPacienteId}/perfil`);
      }
      return { success: true, data: pagoCompleto };
    }

    return {
      success: false,
      error: "Error al obtener el pago creado",
    };
  } catch (error) {
    console.error("Error al crear pago:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error al crear pago",
    };
  }
}

/**
 * Obtiene todos los pagos de un paciente con relaciones
 */
export async function getPagosByPaciente(
  pacienteId: string
): Promise<PagoWithRelations[]> {
  try {
    const records = await prisma.pago.findMany({
      where: await tenantWhere<Prisma.PagoWhereInput>({ ordenCobro: { pacienteId } }),
      include: {
        ordenCobro: {
          include: {
            paciente: true,
            financiamiento: true,
          },
        },
        recibo: true,
      },
      orderBy: { fechaPago: "desc" },
    });

    return records.map((r) => mapPagoToWithRelations(r));
  } catch (error) {
    console.error("Error al obtener pagos del paciente:", error);
    return [];
  }
}

/**
 * Obtiene todos los pagos
 */
export async function getPagos(): Promise<PagoWithRelations[]> {
  try {
    const records = await prisma.pago.findMany({
      where: await tenantWhere<Prisma.PagoWhereInput>(),
      include: {
        ordenCobro: {
          include: {
            paciente: true,
            financiamiento: true,
          },
        },
        recibo: true,
      },
      orderBy: { fechaPago: "desc" },
    });

    return records.map((r) => mapPagoToWithRelations(r));
  } catch (error) {
    console.error("Error al obtener pagos:", error);
    return [];
  }
}

/**
 * Obtiene un pago por ID
 */
export async function getPagoById(id: string): Promise<PagoWithRelations | null> {
  try {
    const r = await prisma.pago.findFirst({
      where: await tenantWhere<Prisma.PagoWhereInput>({ id }),
      include: {
        ordenCobro: {
          include: {
            paciente: true,
            financiamiento: true,
          },
        },
        recibo: true,
      },
    });
    return r ? mapPagoToWithRelations(r) : null;
  } catch (error) {
    console.error("Error al obtener pago:", error);
    return null;
  }
}

function mapPagoToWithRelations(r: {
  id: string;
  monto: unknown;
  metodo: string;
  referencia: string | null;
  fechaPago: Date;
  estado: string;
  esAbono?: boolean;
  comentario: string | null;
  ordenCobroId: string;
  ordenCobro?: {
    paciente?: { nombre: string; apellido: string } | null;
    financiamiento?: { id: string } | null;
  } | null;
  recibo?: {
    id: string;
    numero: string;
  } | null;
}): PagoWithRelations {
  return {
    id: r.id,
    monto: Number(r.monto),
    metodo: r.metodo,
    referencia: r.referencia,
    fechaPago: toCentralAmericaTime(r.fechaPago) ?? r.fechaPago,
    estado: r.estado,
    esAbono: Boolean(r.esAbono),
    comentario: r.comentario,
    ordenCobroId: r.ordenCobroId,
    pacienteNombre: r.ordenCobro?.paciente
      ? `${r.ordenCobro.paciente.nombre} ${r.ordenCobro.paciente.apellido}`
      : undefined,
    financiamientoRef: r.ordenCobro?.financiamiento
      ? `Fin. #${r.ordenCobro.financiamiento.id.slice(0, 8)}`
      : undefined,
    ordenRef: `Orden #${r.ordenCobroId.slice(0, 8)}`,
    reciboId: r.recibo?.id,
    reciboNumero: r.recibo?.numero,
  };
}

export async function getReciboByPagoId(pagoId: string): Promise<Recibo | null> {
  try {
    const recibo = await prisma.recibo.findFirst({
      where: await tenantWhere<Prisma.ReciboWhereInput>({ pagoId }),
      include: {
        detalles: true,
        pago: {
          include: {
            ordenCobro: {
              include: {
                paciente: true,
              },
            },
          },
        },
      },
    });

    if (!recibo) return null;

    const pacienteNombre = `${recibo.pago.ordenCobro.paciente.nombre} ${recibo.pago.ordenCobro.paciente.apellido}`;

    return {
      id: recibo.id,
      numero: recibo.numero,
      fechaEmision: recibo.fechaEmision,
      tipoConcepto: recibo.tipoConcepto,
      moneda: recibo.moneda,
      subtotal: Number(recibo.subtotal),
      descuento: Number(recibo.descuento),
      impuesto: Number(recibo.impuesto),
      total: Number(recibo.total),
      saldoAnterior: recibo.saldoAnterior !== null ? Number(recibo.saldoAnterior) : null,
      saldoPosterior: recibo.saldoPosterior !== null ? Number(recibo.saldoPosterior) : null,
      notas: recibo.notas,
      metodoPago: recibo.pago.metodo,
      referenciaPago: recibo.pago.referencia,
      fechaPago: toCentralAmericaTime(recibo.pago.fechaPago) ?? recibo.pago.fechaPago,
      pacienteNombre,
      pacienteIdentidad: recibo.pago.ordenCobro.paciente.identidad,
      pacienteTelefono: recibo.pago.ordenCobro.paciente.telefono,
      ordenConcepto: recibo.pago.ordenCobro.concepto,
      detalles: recibo.detalles.map((detalle) => ({
        id: detalle.id,
        descripcion: detalle.descripcion,
        cantidad: Number(detalle.cantidad),
        precioUnitario: Number(detalle.precioUnitario),
        subtotal: Number(detalle.subtotal),
      })),
    };
  } catch (error) {
    console.error("Error al obtener recibo por pago:", error);
    return null;
  }
}

/**
 * Obtiene el detalle de un financiamiento con cuotas y pagos
 */
export async function getFinanciamientoDetalle(
  financiamientoId: string
): Promise<FinanciamientoDetalle | null> {
  try {
    const r = await prisma.financiamiento.findFirst({
      where: await tenantWhere<Prisma.FinanciamientoWhereInput>({ id: financiamientoId }),
      include: {
        paciente: true,
        cuotasFinanciamiento: { orderBy: { numero: "asc" } },
      },
    });

    if (!r) return null;

    const cuotasPagadas = r.cuotasFinanciamiento.filter((c) => c.pagada);
    const totalPagado =
      Number(r.anticipo) +
      cuotasPagadas.reduce((acc, c) => acc + Number(c.monto), 0);

    return {
      id: r.id,
      pacienteId: r.pacienteId,
      cotizacionId: r.cotizacionId,
      planTratamientoId: r.planTratamientoId,
      montoTotal: Number(r.montoTotal),
      anticipo: Number(r.anticipo),
      saldo: Number(r.saldo),
      cuotas: r.cuotas,
      interes: Number(r.interes),
      fechaInicio: r.fechaInicio,
      fechaFin: r.fechaFin,
      estado: r.estado,
      pacienteNombre: `${r.paciente.nombre} ${r.paciente.apellido}`,
      cuotasLista: r.cuotasFinanciamiento.map((c) => ({
        id: c.id,
        financiamientoId: c.financiamientoId,
        numero: c.numero,
        monto: Number(c.monto),
        fechaVencimiento: c.fechaVencimiento,
        pagada: c.pagada,
        fechaPago: toCentralAmericaTime(c.fechaPago),
        pagoId: c.pagoId,
      })),
      totalPagado,
    };
  } catch (error) {
    console.error("Error al obtener detalle de financiamiento:", error);
    return null;
  }
}

/**
 * Obtiene todos los financiamientos (activos)
 */
export async function getFinanciamientos(): Promise<FinanciamientoDetalle[]> {
  try {
    const records = await prisma.financiamiento.findMany({
      where: await tenantWhere<Prisma.FinanciamientoWhereInput>(),
      include: {
        paciente: true,
        cuotasFinanciamiento: { orderBy: { numero: "asc" } },
      },
      orderBy: { createAt: "desc" },
    });

    return records.map((r) => {
      const cuotasPagadas = r.cuotasFinanciamiento.filter((c) => c.pagada);
      const totalPagado =
        Number(r.anticipo) +
        cuotasPagadas.reduce((acc, c) => acc + Number(c.monto), 0);
      return {
        id: r.id,
        pacienteId: r.pacienteId,
        cotizacionId: r.cotizacionId,
        planTratamientoId: r.planTratamientoId,
        montoTotal: Number(r.montoTotal),
        anticipo: Number(r.anticipo),
        saldo: Number(r.saldo),
        cuotas: r.cuotas,
        interes: Number(r.interes),
        fechaInicio: r.fechaInicio,
        fechaFin: r.fechaFin,
        estado: r.estado,
        pacienteNombre: `${r.paciente.nombre} ${r.paciente.apellido}`,
        cuotasLista: r.cuotasFinanciamiento.map((c) => ({
          id: c.id,
          financiamientoId: c.financiamientoId,
          numero: c.numero,
          monto: Number(c.monto),
          fechaVencimiento: c.fechaVencimiento,
          pagada: c.pagada,
          fechaPago: toCentralAmericaTime(c.fechaPago),
          pagoId: c.pagoId,
        })),
        totalPagado,
      };
    });
  } catch (error) {
    console.error("Error al obtener financiamientos:", error);
    return [];
  }
}
export async function getFinanciamientosPorPaciente( pacienteId: string): Promise<FinanciamientoDetalle[]> {
  try {
    const records = await prisma.financiamiento.findMany({
      where: await tenantWhere<Prisma.FinanciamientoWhereInput>({ pacienteId: pacienteId }),
      include: {
        paciente: true,
        cuotasFinanciamiento: { orderBy: { numero: "asc" } },
      },
      orderBy: { createAt: "desc" },
    });

    return records.map((r) => {
      const cuotasPagadas = r.cuotasFinanciamiento.filter((c) => c.pagada);
      const totalPagado =
        Number(r.anticipo) +
        cuotasPagadas.reduce((acc, c) => acc + Number(c.monto), 0);
      return {
        id: r.id,
        pacienteId: r.pacienteId,
        cotizacionId: r.cotizacionId,
        planTratamientoId: r.planTratamientoId,
        montoTotal: Number(r.montoTotal),
        anticipo: Number(r.anticipo),
        saldo: Number(r.saldo),
        cuotas: r.cuotas,
        interes: Number(r.interes),
        fechaInicio: r.fechaInicio,
        fechaFin: r.fechaFin,
        estado: r.estado,
        pacienteNombre: `${r.paciente.nombre} ${r.paciente.apellido}`,
        cuotasLista: r.cuotasFinanciamiento.map((c) => ({
          id: c.id,
          financiamientoId: c.financiamientoId,
          numero: c.numero,
          monto: Number(c.monto),
          fechaVencimiento: c.fechaVencimiento,
          pagada: c.pagada,
          fechaPago: toCentralAmericaTime(c.fechaPago),
          pagoId: c.pagoId,
        })),
        totalPagado,
      };
    });
  } catch (error) {
    console.error("Error al obtener financiamientos:", error);
    return [];
  }
}

/**
 * Actualiza la fecha de un pago y las fechas operativas vinculadas a este.
 */
export async function updatePagoFecha(
  input: { pagoId: string; fechaPago: Date }
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
    const permisos = await getSessionPermisos();
    if (!permisos?.includes("editar_pago")) {
      return { success: false, error: "No tienes permiso para editar pagos." };
    }

    const { pagoId, fechaPago } = UpdatePagoFechaSchema.parse(input);
    const pago = await prisma.pago.findFirst({
      where: await tenantWhere<Prisma.PagoWhereInput>({ id: pagoId }),
      select: { id: true, ordenCobroId: true, ordenCobro: { select: { pacienteId: true } } },
    });

    if (!pago) return { success: false, error: "Pago no encontrado en la clínica." };

    await prisma.$transaction(async (tx) => {
      await tx.pago.update({ where: { id: pago.id }, data: { fechaPago } });
      await tx.ordenDeCobro.update({ where: { id: pago.ordenCobroId }, data: { fechaPago } });
      await tx.cuotaFinanciamiento.updateMany({
        where: await tenantWhere<Prisma.CuotaFinanciamientoWhereInput>({ pagoId: pago.id }),
        data: { fechaPago },
      });
      await tx.recibo.updateMany({
        where: await tenantWhere<Prisma.ReciboWhereInput>({ pagoId: pago.id }),
        data: { fechaEmision: fechaPago },
      });
    });

    revalidatePath("/pagos");
    revalidatePath("/dashboard");
    revalidatePath("/ordenes-cobro");
    if (pago.ordenCobro.pacienteId) revalidatePath(`/pacientes/${pago.ordenCobro.pacienteId}/perfil`);
    return { success: true };
  } catch (error) {
    console.error("Error al actualizar fecha de pago:", error);
    return { success: false, error: error instanceof Error ? error.message : "No se pudo actualizar la fecha del pago." };
  }
}

/**
 * Revierte un pago (marca REVERTIDO y ajusta cuotas/saldo)
 */
export async function revertPago(
  pagoId: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("editar_pago");
    const pago = await prisma.pago.findFirst({
      where: await tenantWhere<Prisma.PagoWhereInput>({ id: pagoId }),
      include: { cuotas: true, ordenCobro: true },
    });

    if (!pago) return { success: false, error: "Pago no encontrado" };
    if (pago.estado === PagoEstado.REVERTIDO) {
      return { success: false, error: "El pago ya está revertido" };
    }

    await prisma.$transaction(async (tx) => {
      if (pago.cuotas && pago.cuotas.length > 0 && pago.ordenCobro?.financiamientoId) {
        for (const cuota of pago.cuotas) {
          await tx.cuotaFinanciamiento.update({
            where: { id: cuota.id },
            data: { pagada: false, fechaPago: null, pagoId: null },
          });
        }

        await recalcularSaldoFinanciamiento(tx, pago.ordenCobro.financiamientoId);
      }

      await tx.ordenDeCobro.update({
        where: { id: pago.ordenCobroId },
        data: { estado: "PENDIENTE", fechaPago: null },
      });

      await tx.pago.update({
        where: { id: pagoId },
        data: { estado: PagoEstado.REVERTIDO },
      });

      await eliminarIngresoDePagoRevertido(tx, pagoId);
    });

    revalidatePath("/pagos");
    revalidatePath("/ordenes-cobro");
    revalidatePath("/dashboard");
    revalidatePath("/contabilidad/ingresos");
    revalidatePath("/contabilidad/honorarios");
    revalidatePath("/contabilidad/egresos");
    revalidatePath("/contabilidad/estado-resultados");
    if (pago.ordenCobro?.pacienteId) {
      revalidatePath(`/pacientes/${pago.ordenCobro.pacienteId}/perfil`);
    }
    return { success: true };
  } catch (error) {
    console.error("Error al revertir pago:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Error al revertir pago",
    };
  }
}

/**
 * Envía por correo el detalle de un pago existente
 */
export async function sendPagoEmail(
  id: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("ver_pagos");
    if (!id) return { success: false, error: "ID del pago es requerido" };

    const pago = await prisma.pago.findFirst({
      where: await tenantWhere<Prisma.PagoWhereInput>({ id }),
      include: {
        ordenCobro: {
          include: {
            paciente: { select: { nombre: true, apellido: true, correo: true } },
          },
        },
      },
    });

    if (!pago) return { success: false, error: "Pago no encontrado en la clínica" };
    const paciente = pago.ordenCobro?.paciente;
    if (!paciente?.correo) {
      return { success: false, error: "El paciente no tiene correo registrado para enviar el pago." };
    }

    const doctorName = await resolveDoctorSenderName();
    const { clinicLogoBase64, tenantName } = await getTenantEmailBranding();
    const emailService = new EmailService();

    await emailService.sendMail({
      to: paciente.correo,
      from: buildDoctorFromAddress(doctorName),
      subject: `Confirmación de pago - Dr(a). ${doctorName}`,
      html: generatePagoEmailHtml({
        pacienteNombre: `${paciente.nombre} ${paciente.apellido}`,
        medicoNombre: doctorName,
        fechaPago: pago.fechaPago,
        monto: Number(pago.monto),
        currency: await getTenantCurrency(pago.tenantId),
        metodo: getMetodoPagoLabel(pago.metodo),
        referencia: pago.referencia,
        clinicLogoBase64,
        tenantName,
      }),
    });

    return { success: true };
  } catch (error) {
    console.error(`Error al enviar pago por email ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}


/**
 * Envía por WhatsApp el detalle de un pago existente
 */
export async function sendPagoWhatsapp(
  id: string
): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  try {
  await requirePermission("ver_pagos");
    if (!id) return { success: false, error: "ID del pago es requerido" };

    const pago = await prisma.pago.findFirst({
      where: await tenantWhere<Prisma.PagoWhereInput>({ id }),
      include: {
        recibo: { select: { numero: true } },
        ordenCobro: {
          include: {
            paciente: { select: { nombre: true, apellido: true, telefono: true } },
          },
        },
      },
    });

    if (!pago) return { success: false, error: "Pago no encontrado en la clínica" };
    const paciente = pago.ordenCobro?.paciente;
    if (!paciente?.telefono) {
      return { success: false, error: "El paciente no tiene teléfono registrado para WhatsApp." };
    }

    const currency = await getTenantCurrency(pago.tenantId);

    return sendTenantWhatsappTextMessage({
      to: paciente.telefono,
      recipientName: `${paciente.nombre} ${paciente.apellido}`,
      body: [
        "Te confirmamos el registro de tu pago:",
        `Fecha: ${formatWhatsappDate(new Date(pago.fechaPago))}`,
        `Monto: ${formatMoneyAmount(Number(pago.monto), currency)}`,
        `Método: ${getMetodoPagoLabel(pago.metodo)}`,
        pago.referencia ? `Referencia: ${pago.referencia}` : null,
        pago.recibo?.numero ? `Recibo: ${pago.recibo.numero}` : null,
        pago.ordenCobro?.concepto ? `Concepto: ${pago.ordenCobro.concepto}` : null,
        pago.comentario ? `Comentario: ${pago.comentario}` : null,
      ].filter(Boolean).join("\n"),
    });
  } catch (error) {
    console.error(`Error al enviar pago por WhatsApp ${id}:`, error);
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" };
  }
}

/**
 * Obtiene pacientes activos para selects
 */
export async function getPacientesActivos(): Promise<
  { id: string; nombre: string; apellido: string }[]
> {
  try {
    const pacientes = await prisma.paciente.findMany({
      where: await tenantWhere<Prisma.PacienteWhereInput>({ activo: true }),
      select: { id: true, nombre: true, apellido: true },
      orderBy: { nombre: "asc" },
    });
    return pacientes;
  } catch (error) {
    console.error("Error al obtener pacientes:", error);
    return [];
  }
}

/**
 * Obtiene cotizaciones aceptadas para select
 */
export async function getCotizacionesAceptadas(): Promise<
  { id: string; total: number; pacienteNombre: string }[]
> {
  try {
    const cotizaciones = await prisma.cotizacion.findMany({
      where: await tenantWhere<Prisma.CotizacionWhereInput>({ estado: "aceptada" }),
      include: { paciente: { select: { nombre: true, apellido: true } } },
    });
    return cotizaciones.map((c) => ({
      id: c.id,
      total: Number(c.total),
      pacienteId: c.pacienteId,
      pacienteNombre: `${c.paciente.nombre} ${c.paciente.apellido}`,
    }));
  } catch (error) {
    console.error("Error al obtener cotizaciones:", error);
    return [];
  }
}

/**
 * Obtiene planes de tratamiento activos para select
 */
export async function getPlanesActivos(): Promise<
  { id: string; nombre: string; pacienteNombre: string; pacienteId: string; montoTotal: number }[]
> {
  try {
    const planes = await prisma.planTratamiento.findMany({
      where: await tenantWhere<Prisma.PlanTratamientoWhereInput>({ estado: "ACTIVO" }),
      select: {
        id: true,
        nombre: true,
        paciente: { select: { nombre: true, apellido: true, id: true } },
        etapas: {
          select: {
            servicios: {
              select: { precioAplicado: true, cantidad: true, servicio: { select: { precioBase: true } } },
            },
          },
        },
        ordenesCobro: {
          where: {
            estado: "PAGADA",
            financiamientoId: null,
          },
          select: { monto: true },
        },
      },
      orderBy: { nombre: "asc" },
    });
    return planes.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      pacienteId: p.paciente.id,
      pacienteNombre: `${p.paciente.nombre} ${p.paciente.apellido}`,
      montoTotal: Math.max(
        p.etapas.reduce((acc, etapa) => {
          const subtotal = etapa.servicios.reduce((sum, servicio) => {
            const precio = Number(servicio.precioAplicado ?? servicio.servicio.precioBase);
            return sum + precio * servicio.cantidad;
          }, 0);
          return acc + subtotal;
        }, 0) -
          p.ordenesCobro.reduce((acc, orden) => acc + Number(orden.monto), 0),
        0
      ),
    }));
  } catch (error) {
    console.error("Error al obtener planes:", error);
    return [];
  }
}


export async function getCuotasPendientesResumen(): Promise<{
  pacienteId: string;
  pacienteNombre: string;
  financiamientoId: string;
  cuotasPendientes: {
    id: string;
    numero: number;
    monto: number;
    fechaVencimiento: Date;
  }[];
  totalPendiente: number;
}[]> {
  try {
    const cuotas = await prisma.cuotaFinanciamiento.findMany({
      where: await tenantWhere<Prisma.CuotaFinanciamientoWhereInput>({ pagada: false }),
      include: {
        financiamiento: {
          include: {
            paciente: {
              select: { id: true, nombre: true, apellido: true },
            },
          },
        },
      },
      orderBy: [{ fechaVencimiento: "asc" }],
    });

    const grouped = new Map<string, {
      pacienteId: string;
      pacienteNombre: string;
      financiamientoId: string;
      cuotasPendientes: { id: string; numero: number; monto: number; fechaVencimiento: Date }[];
      totalPendiente: number;
    }>();

    cuotas.forEach((cuota) => {
      const key = cuota.financiamientoId;
      if (!grouped.has(key)) {
        grouped.set(key, {
          pacienteId: cuota.financiamiento.paciente.id,
          pacienteNombre: `${cuota.financiamiento.paciente.nombre} ${cuota.financiamiento.paciente.apellido}`,
          financiamientoId: cuota.financiamientoId,
          cuotasPendientes: [],
          totalPendiente: 0,
        });
      }

      const item = grouped.get(key)!;
      item.cuotasPendientes.push({
        id: cuota.id,
        numero: cuota.numero,
        monto: Number(cuota.monto),
        fechaVencimiento: cuota.fechaVencimiento,
      });
      item.totalPendiente += Number(cuota.monto);
    });

    return Array.from(grouped.values());
  } catch (error) {
    console.error("Error al obtener cuotas pendientes:", error);
    return [];
  }
}
