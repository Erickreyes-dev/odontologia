"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { textoMonto } from "@/lib/bancos";
import { requirePermission } from "@/lib/authz";
import { falloAlGuardar, type Resultado } from "@/lib/errores-accion";
import { diaEnZona } from "@/lib/fecha-clinica";
import { aplicarPago } from "@/lib/onboarding-payment";
import { avisarPagoConfirmado } from "@/lib/pagos-pagadito";
import { prisma } from "@/lib/prisma";
import { correoTransferenciaRechazada } from "@/lib/templates/suscripcion";
import { buildTenantPublicUrl, origenConfiable } from "@/lib/tenant-url";
import { enviar, paraPagar } from "@/lib/transferencias";
import { zonaHorariaDePais } from "@/lib/zona-horaria";
import { cuentaSchema, motivoSchema, type CuentaInput } from "./schema";

const RUTA = "/dashboard-admin/transferencias";
const YA_REVISADA = "Esa transferencia ya se revisó. Actualiza la página.";

export async function getTransferencias() {
  const session = await requirePermission("gestionar_tenants");
  const [facturas, cuentas, sitio] = await Promise.all([
    prisma.tenantInvoice.findMany({
      where: { pasarela: "transferencia", estado: "por_revisar" },
      include: { tenant: { select: { id: true, nombre: true } }, paquete: { select: { nombre: true } } },
      orderBy: { createAt: "asc" },
    }),
    prisma.cuentaBancaria.findMany({ orderBy: [{ activa: "desc" }, { banco: "asc" }, { createAt: "asc" }] }),
    prisma.tenant.findUnique({ where: { id: session.TenantId }, select: { paisCodigo: true } }),
  ]);
  const zona = zonaHorariaDePais(sitio?.paisCodigo ?? "HN");
  return {
    pendientes: facturas.map((factura) => ({
      id: factura.id,
      clinicaId: factura.tenant.id,
      clinica: factura.tenant.nombre,
      esNueva: factura.numeroFactura?.startsWith("PRE-") ?? false,
      plan: `${factura.paquete.nombre} (${factura.periodoPlan})`,
      dolares: Number(factura.total ?? factura.monto),
      monto: textoMonto(Number(factura.transferenciaMonto), factura.transferenciaMoneda ?? "HNL"),
      banco: factura.transferenciaBanco ?? "",
      referencia: factura.transferenciaReferencia ?? "",
      nombre: factura.facturarNombre ?? "",
      correo: factura.facturarCorreo ?? "",
      conComprobante: Boolean(factura.transferenciaComprobante),
      dia: diaEnZona(factura.createAt, zona),
    })),
    cuentas: cuentas.map((cuenta) => ({ ...paraPagar(cuenta), activa: cuenta.activa })),
  };
}

export type TransferenciaPendiente = Awaited<ReturnType<typeof getTransferencias>>["pendientes"][number];
export type CuentaGuardada = Awaited<ReturnType<typeof getTransferencias>>["cuentas"][number];

function actualizarPantallas() {
  revalidatePath(RUTA);
  revalidatePath("/dashboard-admin");
  revalidatePath("/tenants");
}

export async function confirmarTransferencia(id: string): Promise<Resultado> {
  try {
    await requirePermission("gestionar_tenants");
    const factura = await prisma.tenantInvoice.findFirst({ where: { id: String(id), pasarela: "transferencia", estado: "por_revisar" } });
    if (!factura) return { success: false, error: YA_REVISADA };
    const pago = await aplicarPago(factura, { motivoRechazo: null });
    if (!pago.aplicado) return { success: false, error: YA_REVISADA };
    void avisarPagoConfirmado(factura.tenantId, factura.facturarCorreo);
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: YA_REVISADA, general: "No se pudo confirmar la transferencia. Intenta de nuevo." });
  }
}

export async function rechazarTransferencia(id: string, motivo: string): Promise<Resultado> {
  try {
    await requirePermission("gestionar_tenants");
    const motivoRechazo = motivoSchema.parse(motivo);
    const { count } = await prisma.tenantInvoice.updateMany({ where: { id: String(id), pasarela: "transferencia", estado: "por_revisar" }, data: { estado: "rechazada", motivoRechazo } });
    if (!count) return { success: false, error: YA_REVISADA };

    const factura = await prisma.tenantInvoice.findUniqueOrThrow({
      where: { id: String(id) },
      include: { tenant: { select: { nombre: true, slug: true, contactoCorreo: true } }, paquete: { select: { nombre: true } } },
    });
    const para = factura.facturarCorreo ?? factura.tenant.contactoCorreo;
    if (para) {
      enviar(para, "No pudimos confirmar tu transferencia", correoTransferenciaRechazada({
        clinica: factura.tenant.nombre,
        plan: factura.paquete.nombre,
        banco: factura.transferenciaBanco ?? "",
        referencia: factura.transferenciaReferencia ?? "",
        monto: textoMonto(Number(factura.transferenciaMonto), factura.transferenciaMoneda ?? "HNL"),
        motivo: motivoRechazo,
        // Quien se estaba registrando todavía no tiene una cuenta con la que entrar.
        enlace: factura.numeroFactura?.startsWith("PRE-") ? `${origenConfiable(null)}/registro-clinica` : `${buildTenantPublicUrl(factura.tenant.slug)}/billing`,
      }));
    }
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: YA_REVISADA, general: "No se pudo rechazar la transferencia. Intenta de nuevo." });
  }
}

export async function guardarCuenta(id: string | null, entrada: CuentaInput): Promise<Resultado> {
  try {
    await requirePermission("gestionar_tenants");
    const { tasa, ...cuenta } = cuentaSchema.parse(entrada);
    const data = { ...cuenta, tasa: cuenta.moneda === "HNL" ? tasa : null };
    if (id) await prisma.cuentaBancaria.update({ where: { id: String(id) }, data });
    else await prisma.cuentaBancaria.create({ data: { ...data, id: randomUUID() } });
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: "Esa cuenta ya existe.", general: "No se pudo guardar la cuenta. Intenta de nuevo." });
  }
}

export async function cambiarEstadoCuenta(id: string, activa: boolean): Promise<Resultado> {
  try {
    await requirePermission("gestionar_tenants");
    await prisma.cuentaBancaria.update({ where: { id: String(id) }, data: { activa: activa === true } });
    actualizarPantallas();
    return { success: true };
  } catch (error) {
    return falloAlGuardar(error, { repetido: "Esa cuenta ya existe.", general: "No se pudo cambiar la cuenta. Intenta de nuevo." });
  }
}
