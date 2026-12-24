import "server-only";

import { randomUUID } from "crypto";
import { diaEnZona, textoDia } from "@/lib/fecha-clinica";
import type { Prisma } from "@/lib/generated/prisma";
import { aplicarPago } from "@/lib/onboarding-payment";
import { abrirCobro, consultarCobro, pagaditoActivo, type EstadoPagadito } from "@/lib/pagadito";
import { prismaSinBitacora as db } from "@/lib/prisma";
import { cadaTanto } from "@/lib/reloj";
import { vigenteHasta } from "@/lib/renovacion";
import { EmailService } from "@/lib/sendEmail";
import { correoPagoConfirmado } from "@/lib/templates/suscripcion";
import { buildTenantPublicUrl } from "@/lib/tenant-url";
import { zonaHorariaDePais } from "@/lib/zona-horaria";

/** Cómo va una factura cobrada con Pagadito. "iniciada" es un cobro abierto que nadie ha pagado todavía. */
export type EstadoFactura = "iniciada" | "verificando" | "pagada" | "rechazada" | "cancelada" | "expirada" | "en_revision";

const ESTADOS: Record<EstadoPagadito, EstadoFactura> = {
  REGISTERED: "iniciada",
  VERIFYING: "verificando",
  COMPLETED: "pagada",
  REVOKED: "rechazada",
  FAILED: "rechazada",
  CANCELED: "cancelada",
  EXPIRED: "expirada",
};

type DatosFactura = Omit<Prisma.TenantInvoiceUncheckedCreateInput, "id" | "pasarela" | "estado" | "moneda" | "pagaditoToken"> & { monto: number; descripcion: string };

/** Guarda la factura y abre su cobro en Pagadito. Cada intento es una factura nueva: Pagadito no acepta repetir número. */
export async function abrirPagoPagadito(datos: DatosFactura, sitio: string): Promise<{ enlace: string; factura: string }> {
  const factura = randomUUID();
  // La factura se guarda antes: si el aviso de Pagadito llega de inmediato, ya existe.
  await db.tenantInvoice.create({ data: { ...datos, id: factura, moneda: "USD", estado: "iniciada", pasarela: "pagadito" } });
  try {
    const { enlace, token } = await abrirCobro({ ern: factura, monto: datos.monto, descripcion: datos.descripcion, url: sitio });
    if (token) await db.tenantInvoice.update({ where: { id: factura }, data: { pagaditoToken: token } });
    return { enlace, factura };
  } catch (error) {
    await db.tenantInvoice.update({ where: { id: factura }, data: { estado: "cancelada" } });
    throw error;
  }
}

/** Pregunta a Pagadito cómo terminó el cobro de una factura y, si se completó, activa el plan. */
export async function revisarPagoPagadito(factura: string, tenantId?: string): Promise<EstadoFactura | null> {
  const invoice = await db.tenantInvoice.findFirst({ where: { id: factura, pasarela: "pagadito", ...(tenantId ? { tenantId } : {}) } });
  if (!invoice) return null;
  const actual = invoice.estado as EstadoFactura;
  // El token solo se guarda si lo entregó Pagadito al abrir el cobro o en un aviso firmado, nunca desde el navegador:
  // con el de otro cobro más barato se podría activar esta factura.
  if (actual === "pagada" || actual === "en_revision" || !invoice.pagaditoToken) return actual;

  const { estado, referencia } = await consultarCobro(invoice.pagaditoToken);
  const nuevo = ESTADOS[estado];
  if (!nuevo) {
    console.error("Pagadito respondió un estado desconocido:", estado);
    return actual;
  }
  if (nuevo === "pagada") {
    const pago = await aplicarPago(invoice, { pagaditoReferencia: referencia ?? invoice.pagaditoToken.slice(0, 60) });
    if (pago.aplicado) await avisarPagoConfirmado(invoice.tenantId, invoice.facturarCorreo);
    return "pagada";
  }
  if (nuevo !== actual) await db.tenantInvoice.updateMany({ where: { id: invoice.id, estado: { not: "pagada" } }, data: { estado: nuevo } });
  return nuevo;
}

/** El correo es una cortesía: si no sale, el pago igual quedó aplicado. */
export async function avisarPagoConfirmado(tenantId: string, correoFactura: string | null) {
  try {
    const clinica = await db.tenant.findUniqueOrThrow({ where: { id: tenantId } });
    const para = correoFactura ?? clinica.contactoCorreo;
    const hasta = vigenteHasta(clinica);
    if (!para || !hasta) return;
    await new EmailService().sendMail({
      to: para,
      from: '"MediSoftCore" <sistema@medisoftcore.com>',
      subject: "Tu pago quedó confirmado",
      maxIntentos: 1,
      html: correoPagoConfirmado({
        clinica: clinica.nombre,
        plan: clinica.plan,
        hasta: textoDia(diaEnZona(hasta, zonaHorariaDePais(clinica.paisCodigo)), "d 'de' MMMM 'de' yyyy"),
        enlace: buildTenantPublicUrl(clinica.slug),
      }),
    });
  } catch (error) {
    console.error("No salió el correo de pago confirmado:", (error as { code?: string })?.code ?? "error de correo");
  }
}

type AvisoPagadito = { token?: unknown; ern?: unknown; amount?: { total?: unknown; currency?: unknown } };

/** Atiende un aviso cuya firma ya se comprobó. El resultado del pago se confirma consultando, no se toma del aviso. */
export async function atenderAvisoPagadito(aviso: AvisoPagadito): Promise<EstadoFactura | null> {
  if (typeof aviso.ern !== "string" || typeof aviso.token !== "string" || !aviso.token) return null;
  const invoice = await db.tenantInvoice.findFirst({ where: { id: aviso.ern, pasarela: "pagadito" } });
  if (!invoice) return null;

  const mismoMonto = Math.round(Number(aviso.amount?.total) * 100) === Math.round(Number(invoice.total ?? invoice.monto) * 100);
  const ajeno = Boolean(invoice.pagaditoToken) && invoice.pagaditoToken !== aviso.token;
  if (ajeno || (aviso.amount?.currency === invoice.moneda && !mismoMonto)) {
    console.error("Pagadito: el aviso no coincide con la factura", { factura: invoice.id });
    await db.tenantInvoice.updateMany({ where: { id: invoice.id, estado: { not: "pagada" } }, data: { estado: "en_revision" } });
    return "en_revision";
  }
  if (!invoice.pagaditoToken) await db.tenantInvoice.update({ where: { id: invoice.id }, data: { pagaditoToken: aviso.token } });
  return revisarPagoPagadito(invoice.id);
}

const DIA = 86_400_000;

/** Por si un aviso no llega: revisa los cobros recientes sin terminar y los que Pagadito todavía está verificando. */
export async function revisarPagosPendientes(ahora = Date.now()): Promise<number> {
  if (!pagaditoActivo()) return 0;
  const pendientes = await db.tenantInvoice.findMany({
    where: {
      pasarela: "pagadito",
      pagaditoToken: { not: null },
      OR: [
        { estado: "iniciada", createAt: { gte: new Date(ahora - DIA) } },
        { estado: "verificando", createAt: { gte: new Date(ahora - 45 * DIA) } },
      ],
    },
    select: { id: true },
    orderBy: { createAt: "asc" },
    take: 100,
  });
  let activados = 0;
  for (const { id } of pendientes) {
    try {
      if ((await revisarPagoPagadito(id)) === "pagada") activados += 1;
    } catch (error) {
      console.error(`No se pudo revisar el pago ${id}:`, error instanceof Error ? error.message : error);
    }
  }
  return activados;
}

export const programarRevisionDePagos = () => cadaTanto("Pagos de Pagadito activados", 5 * 60_000, revisarPagosPendientes);
