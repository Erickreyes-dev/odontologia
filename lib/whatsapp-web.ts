import "server-only";

import { randomUUID } from "crypto";
import { formatInTimeZone } from "date-fns-tz";
import { requirePermission } from "@/lib/authz";
import { resolveTenantCurrency } from "@/lib/country-currency";
import { formatMoneyAmount } from "@/lib/currency-format";
import { prisma } from "@/lib/prisma";
import { getTenantContext } from "@/lib/tenant";
import { toInternationalWhatsappPhone } from "@/lib/tenant-whatsapp";
import { zonaHorariaDePais } from "@/lib/zona-horaria";

/** Chats de WhatsApp Web que cada clínica puede abrir por día. */
const LIMITE_DIARIO = 20;
const MAX_SERVICIOS = 8;

const PERMISO_POR_TIPO = {
  recordatorio_cita: "ver_citas",
  cita: "ver_citas",
  cotizacion: "ver_cotizaciones",
  plan: "ver_planes_tratamiento",
  pago: "ver_pagos",
  orden_cobro: "ver_pagos",
  paciente: "ver_pacientes",
  control: "ver_pacientes",
} as const;

export type TipoMensajeWhatsapp = keyof typeof PERMISO_POR_TIPO;
export type UsoWhatsappWeb = { usados: number; limite: number };

/** Error cuyo texto se puede mostrar al usuario. */
export class MensajeWhatsappError extends Error {}

const METODOS_PAGO: Record<string, string> = {
  EFECTIVO: "Efectivo",
  TARJETA: "Tarjeta",
  TRANSFERENCIA: "Transferencia",
  SEGURO: "Seguro",
  OTRO: "Otro",
};

const seleccionPaciente = { select: { id: true, nombre: true, apellido: true, telefono: true } } as const;
type PacienteMensaje = { id: string; nombre: string; apellido: string; telefono: string | null };
type Lineas = (string | null | false | undefined)[];
type Contexto = Awaited<ReturnType<typeof cargarContexto>>;

async function cargarContexto() {
  const { tenantId } = await getTenantContext();
  const tenant = await prisma.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { nombre: true, paisCodigo: true, monedaCodigo: true },
  });
  const zona = zonaHorariaDePais(tenant.paisCodigo);
  const moneda = resolveTenantCurrency(tenant);

  return {
    tenantId,
    clinica: tenant.nombre,
    paisCodigo: tenant.paisCodigo,
    hoy: formatInTimeZone(new Date(), zona, "yyyy-MM-dd"),
    dinero: (monto: unknown) => formatMoneyAmount(Number(monto), moneda),
    fechaHora: (fecha: Date) =>
      new Intl.DateTimeFormat("es-HN", { dateStyle: "full", timeStyle: "short", timeZone: zona }).format(fecha),
    // Las fechas sin hora se guardan a medianoche UTC: convertirlas de zona las movería al día anterior.
    fecha: (fecha: Date) =>
      new Intl.DateTimeFormat("es-HN", { dateStyle: "long", timeZone: fecha.getTime() % 86_400_000 === 0 ? "UTC" : zona }).format(fecha),
  };
}

function listaServicios(servicios: { nombre: string; cantidad: number }[]): string[] {
  const restantes = servicios.length - MAX_SERVICIOS;
  return [
    ...servicios.slice(0, MAX_SERVICIOS).map(({ nombre, cantidad }) => `• ${nombre} x${cantidad}`),
    ...(restantes > 0 ? [`• Y ${restantes} servicio(s) más`] : []),
  ];
}

async function redactar(tipo: TipoMensajeWhatsapp, id: string, ctx: Contexto): Promise<{ paciente: PacienteMensaje; lineas: Lineas }> {
  const where = { id, tenantId: ctx.tenantId };

  switch (tipo) {
    case "recordatorio_cita":
    case "cita": {
      const cita = await prisma.cita.findFirst({
        where,
        include: {
          paciente: seleccionPaciente,
          medico: { select: { empleado: { select: { nombre: true, apellido: true } } } },
          consultorio: { select: { nombre: true } },
        },
      });
      if (!cita) throw new MensajeWhatsappError("No se encontró la cita.");

      const detalle = [
        `Fecha y hora: ${ctx.fechaHora(cita.fechaHora)}`,
        `Doctor(a): ${cita.medico.empleado.nombre} ${cita.medico.empleado.apellido}`,
        `Consultorio: ${cita.consultorio.nombre}`,
      ];
      if (tipo === "cita") {
        return { paciente: cita.paciente, lineas: ["Te compartimos la información de tu cita:", ...detalle, cita.motivo && `Motivo: ${cita.motivo}`] };
      }
      if (cita.estado !== "programada" || cita.fechaHora < new Date()) {
        throw new MensajeWhatsappError("Solo se puede enviar recordatorio de citas programadas que aún no han pasado.");
      }
      return {
        paciente: cita.paciente,
        lineas: ["Te recordamos tu próxima cita:", ...detalle, "", "Por favor confirma tu asistencia respondiendo a este mensaje."],
      };
    }

    case "cotizacion": {
      const cotizacion = await prisma.cotizacion.findFirst({
        where,
        include: { paciente: seleccionPaciente, detalles: { select: { cantidad: true, servicio: { select: { nombre: true } } } } },
      });
      if (!cotizacion) throw new MensajeWhatsappError("No se encontró la cotización.");
      return {
        paciente: cotizacion.paciente,
        lineas: [
          `Te compartimos tu cotización del ${ctx.fecha(cotizacion.fecha)}:`,
          ...listaServicios(cotizacion.detalles.map((d) => ({ nombre: d.servicio.nombre, cantidad: d.cantidad }))),
          `Total: ${ctx.dinero(cotizacion.total)}`,
          cotizacion.observacion && `Observación: ${cotizacion.observacion}`,
        ],
      };
    }

    case "plan": {
      const plan = await prisma.planTratamiento.findFirst({
        where,
        include: {
          paciente: seleccionPaciente,
          etapas: {
            orderBy: { orden: "asc" },
            select: {
              nombre: true,
              seguimientos: {
                where: { estado: "PENDIENTE", fechaProgramada: { gte: new Date() } },
                orderBy: { fechaProgramada: "asc" },
                take: 1,
                select: { fechaProgramada: true },
              },
            },
          },
        },
      });
      if (!plan) throw new MensajeWhatsappError("No se encontró el plan de tratamiento.");

      const [proximo] = plan.etapas
        .flatMap((etapa) => etapa.seguimientos.map((s) => ({ etapa: etapa.nombre, fecha: s.fechaProgramada })))
        .sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
      return {
        paciente: plan.paciente,
        lineas: [
          `Te compartimos tu plan de tratamiento: ${plan.nombre}`,
          plan.descripcion,
          `Inicio: ${ctx.fecha(plan.fechaInicio)}`,
          plan.etapas.length > 0 && "Etapas:",
          ...plan.etapas.map((etapa, indice) => `${indice + 1}. ${etapa.nombre}`),
          proximo && `Próximo seguimiento: ${proximo.etapa}, ${ctx.fecha(proximo.fecha)}`,
        ],
      };
    }

    case "pago": {
      const pago = await prisma.pago.findFirst({
        where,
        include: { recibo: { select: { numero: true } }, ordenCobro: { select: { concepto: true, paciente: seleccionPaciente } } },
      });
      if (!pago) throw new MensajeWhatsappError("No se encontró el pago.");
      if (pago.estado === "REVERTIDO") throw new MensajeWhatsappError("Este pago fue revertido, así que no se puede confirmar al paciente.");
      return {
        paciente: pago.ordenCobro.paciente,
        lineas: [
          "Te confirmamos el registro de tu pago:",
          `Fecha: ${ctx.fecha(pago.fechaPago)}`,
          `Monto: ${ctx.dinero(pago.monto)}`,
          `Método: ${METODOS_PAGO[pago.metodo] ?? pago.metodo}`,
          pago.referencia && `Referencia: ${pago.referencia}`,
          pago.recibo && `Recibo: ${pago.recibo.numero}`,
          `Concepto: ${pago.ordenCobro.concepto}`,
        ],
      };
    }

    case "orden_cobro": {
      const orden = await prisma.ordenDeCobro.findFirst({
        where,
        include: { paciente: seleccionPaciente, pagos: { where: { esAbono: true, estado: { not: "REVERTIDO" } }, select: { monto: true } } },
      });
      if (!orden) throw new MensajeWhatsappError("No se encontró la orden de cobro.");
      if (orden.estado !== "PENDIENTE") throw new MensajeWhatsappError("Esta orden de cobro ya no está pendiente.");

      const abonado = orden.pagos.reduce((total, pago) => total + Number(pago.monto), 0);
      return {
        paciente: orden.paciente,
        lineas: [
          "Te recordamos que tienes un pago pendiente:",
          `Concepto: ${orden.concepto}`,
          abonado > 0 && `Monto: ${ctx.dinero(orden.monto)}`,
          abonado > 0 && `Abonado: ${ctx.dinero(abonado)}`,
          `Saldo pendiente: ${ctx.dinero(Math.max(Number(orden.monto) - abonado, 0))}`,
          "",
          "Si ya realizaste el pago, ignora este mensaje.",
        ],
      };
    }

    case "control": {
      const control = await prisma.control.findFirst({ where, include: { paciente: seleccionPaciente } });
      if (!control || control.cerradoAt) throw new MensajeWhatsappError("Este control ya no está pendiente.");
      // El motivo no se escribe: el mensaje lo puede leer otra persona.
      const paso = control.dia.toISOString().slice(0, 10) < ctx.hoy;
      return {
        paciente: control.paciente,
        lineas: [`Te recordamos tu próximo control. ${paso ? "Estaba previsto" : "Está previsto"} para el ${ctx.fecha(control.dia)}.`, "", "Responde a este mensaje para agendar tu cita."],
      };
    }

    case "paciente": {
      const paciente = await prisma.paciente.findFirst({ where, ...seleccionPaciente });
      if (!paciente) throw new MensajeWhatsappError("No se encontró el paciente.");
      return { paciente, lineas: [] };
    }
  }
}

async function prepararMensaje(tipo: TipoMensajeWhatsapp, id: string) {
  // Los argumentos llegan del navegador: no confiar en que cumplan los tipos.
  if (typeof id !== "string" || !id || !Object.hasOwn(PERMISO_POR_TIPO, tipo)) throw new MensajeWhatsappError("Solicitud no válida.");
  const session = await requirePermission(PERMISO_POR_TIPO[tipo]);

  const ctx = await cargarContexto();
  const { paciente, lineas } = await redactar(tipo, id, ctx);
  const nombre = `${paciente.nombre} ${paciente.apellido}`.trim();

  if (!paciente.telefono?.trim()) throw new MensajeWhatsappError(`${nombre} no tiene teléfono registrado. Agrégalo en su ficha.`);
  const telefono = toInternationalWhatsappPhone(paciente.telefono, ctx.paisCodigo);
  if (!/^[1-9]\d{7,14}$/.test(telefono)) {
    throw new MensajeWhatsappError(`El teléfono de ${nombre} (${paciente.telefono}) no es válido. Corrígelo en su ficha.`);
  }

  const texto = [`Hola ${nombre}, te escribimos de ${ctx.clinica}.`, ...lineas].filter((linea) => typeof linea === "string").join("\n");
  return { ctx, usuarioId: session.IdUser || null, pacienteId: paciente.id, nombre, telefono, texto };
}

async function contarEnvios({ tenantId, hoy }: Contexto): Promise<UsoWhatsappWeb> {
  return { usados: await prisma.whatsappWebEnvio.count({ where: { tenantId, dia: hoy } }), limite: LIMITE_DIARIO };
}

export async function obtenerUsoWhatsappWeb() {
  return contarEnvios(await cargarContexto());
}

export async function obtenerMensajeWhatsapp(tipo: TipoMensajeWhatsapp, id: string) {
  const { ctx, nombre, telefono, texto } = await prepararMensaje(tipo, id);
  return { nombre, telefono, texto, uso: await contarEnvios(ctx) };
}

/** Descuenta un mensaje del límite del día. Si no quedan, falla y el chat no se abre. */
export async function reservarEnvioWhatsapp(tipo: TipoMensajeWhatsapp, id: string) {
  const { ctx, usuarioId, pacienteId, telefono } = await prepararMensaje(tipo, id);

  for (;;) {
    const { usados } = await contarEnvios(ctx);
    if (usados >= LIMITE_DIARIO) {
      throw new MensajeWhatsappError(`La clínica ya usó los ${LIMITE_DIARIO} mensajes de hoy. Podrás enviar más mañana.`);
    }
    try {
      const numero = usados + 1;
      await prisma.whatsappWebEnvio.create({
        data: { id: randomUUID(), tenantId: ctx.tenantId, usuarioId, pacienteId, tipo, referenciaId: id, telefono, dia: ctx.hoy, numero },
      });
      return { telefono, uso: { usados: numero, limite: LIMITE_DIARIO } };
    } catch (error) {
      // Otra persona tomó ese número al mismo tiempo: se vuelve a contar.
      if ((error as { code?: unknown }).code !== "P2002") throw error;
    }
  }
}
