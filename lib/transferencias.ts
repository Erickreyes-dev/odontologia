import "server-only";

import { randomUUID } from "crypto";
import { montoEnCuenta, textoMonto, TIPOS_DE_CUENTA, type CuentaParaPagar, type DatosTransferencia, type TipoDeCuenta } from "@/lib/bancos";
import { guardarComprobante } from "@/lib/comprobantes";
import { conMayuscula, diaEnZona, hora12, horaEnZona, textoDia } from "@/lib/fecha-clinica";
import type { CuentaBancaria, Prisma } from "@/lib/generated/prisma";
import { prismaSinBitacora as db } from "@/lib/prisma";
import { deleteTenantFileFromS3 } from "@/lib/s3";
import { EmailService } from "@/lib/sendEmail";
import type { CorreoArmado } from "@/lib/templates/marco";
import { correoTransferenciaNueva, correoTransferenciaRecibida } from "@/lib/templates/suscripcion";
import { buildTenantPublicUrl } from "@/lib/tenant-url";
import { zonaHorariaDePais } from "@/lib/zona-horaria";

/** Un pago que ya se envió y todavía no tiene respuesta. Mientras exista, no se acepta otro. */
const EN_CURSO = ["verificando", "por_revisar"];

export const paraPagar = (cuenta: CuentaBancaria): CuentaParaPagar => ({
  id: cuenta.id,
  banco: cuenta.banco,
  titular: cuenta.titular,
  numero: cuenta.numero,
  tipo: cuenta.tipo as TipoDeCuenta,
  moneda: cuenta.moneda === "USD" ? "USD" : "HNL",
  tasa: cuenta.tasa ? Number(cuenta.tasa) : null,
});

export async function cuentasParaPagar(): Promise<CuentaParaPagar[]> {
  return (await db.cuentaBancaria.findMany({ where: { activa: true }, orderBy: [{ banco: "asc" }, { createAt: "asc" }] })).map(paraPagar);
}

export const hayTransferencia = async () => (await db.cuentaBancaria.count({ where: { activa: true } })) > 0;

export const hayPagoEnCurso = async (tenantId: string) => (await db.tenantInvoice.count({ where: { tenantId, estado: { in: EN_CURSO } } })) > 0;

type DatosFactura = Omit<Prisma.TenantInvoiceUncheckedCreateInput, "id" | "pasarela" | "estado" | "moneda"> & { monto: number };

/**
 * Guarda la transferencia que declaró una clínica. No activa nada: falta confirmar que el dinero llegó al banco.
 * `usuario` es quien la envió, para el aviso a quien administra el sitio.
 */
export async function registrarTransferencia(factura: DatosFactura, entrada: DatosTransferencia, usuario: string): Promise<{ success: true } | { success: false; error: string }> {
  const referencia = String(entrada?.referencia ?? "").replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9-]{4,30}$/.test(referencia)) return { success: false, error: "Escribe el número de referencia de la transferencia, como aparece en tu comprobante." };

  const comprobante = await guardarComprobante(factura.tenantId, entrada.comprobante);
  if ("error" in comprobante) return { success: false, error: comprobante.error };
  // Si el pago no se guarda, el archivo tampoco debe quedar suelto.
  const descartar = () => deleteTenantFileFromS3(comprobante.clave).catch(() => console.error("Quedó un comprobante sin pago en S3."));

  const resultado = await db.$transaction(async (tx) => {
    // Aparta la clínica: dos envíos a la vez no deben crear dos pagos.
    await tx.$queryRaw`SELECT id FROM Tenant WHERE id = ${factura.tenantId} FOR UPDATE`;
    if (await tx.tenantInvoice.count({ where: { tenantId: factura.tenantId, estado: { in: EN_CURSO } } })) return "Ya tienes un pago en revisión. Te avisaremos por correo cuando se confirme.";
    const cuenta = await tx.cuentaBancaria.findFirst({ where: { id: String(entrada.cuentaId), activa: true } });
    if (!cuenta) return "Esa cuenta ya no está disponible. Actualiza la página y elige otra.";
    const repetida = await tx.tenantInvoice.count({ where: { transferenciaBanco: cuenta.banco, transferenciaReferencia: referencia, estado: { in: ["por_revisar", "pagada"] } } });
    if (repetida) return "Esa referencia ya se usó en otro pago. Revisa el número de tu comprobante.";
    const datos = paraPagar(cuenta);
    const nueva = await tx.tenantInvoice.create({
      data: {
        ...factura,
        id: randomUUID(),
        moneda: "USD",
        estado: "por_revisar",
        pasarela: "transferencia",
        transferenciaBanco: cuenta.banco,
        transferenciaReferencia: referencia,
        transferenciaMonto: montoEnCuenta(factura.monto, datos),
        transferenciaMoneda: datos.moneda,
        transferenciaComprobante: comprobante.clave,
      },
      include: { tenant: { select: { nombre: true, slug: true, contactoCorreo: true } }, paquete: { select: { nombre: true } } },
    });
    return { factura: nueva, cuenta: datos };
  }).catch(async (error) => {
    await descartar();
    throw error;
  });
  if (typeof resultado === "string") {
    await descartar();
    return { success: false, error: resultado };
  }
  const { factura: guardada, cuenta } = resultado;

  // Los correos no hacen esperar a quien paga ni cambian el resultado si fallan.
  const resumen = {
    clinica: guardada.tenant.nombre,
    plan: guardada.paquete.nombre,
    banco: guardada.transferenciaBanco!,
    referencia,
    monto: textoMonto(Number(guardada.transferenciaMonto), guardada.transferenciaMoneda!),
  };
  const para = guardada.facturarCorreo ?? guardada.tenant.contactoCorreo;
  if (para) enviar(para, "Recibimos los datos de tu transferencia", correoTransferenciaRecibida(resumen));
  // El pago ya quedó guardado: si preparar el aviso falla, a quien paga no se le dice que hubo un error.
  await avisarAlAdministrador({ ...guardada, dolares: factura.monto }, cuenta, resumen, usuario).catch((error) =>
    console.error("No se pudo avisar de la transferencia:", (error as { code?: string })?.code ?? "error"),
  );
  return { success: true };
}

type FacturaGuardada = Pick<Prisma.TenantInvoiceGetPayload<object>, "numeroFactura" | "periodoPlan" | "facturarNombre" | "facturarCorreo" | "facturarTelefono" | "facturarTaxId" | "facturarCiudad" | "facturarPais" | "createAt"> & {
  tenant: { slug: string; contactoCorreo: string | null };
  dolares: number;
};

async function avisarAlAdministrador(factura: FacturaGuardada, cuenta: CuentaParaPagar, resumen: { clinica: string; plan: string; banco: string; referencia: string; monto: string }, usuario: string) {
  const sitio = await sitioAdministrador();
  const para = process.env.ROOT_NOTIFICATION_EMAIL?.trim() || process.env.ROOT_EMAIL?.trim() || sitio?.contactoCorreo;
  if (!para) return console.error("Hay una transferencia por revisar, pero falta ROOT_NOTIFICATION_EMAIL para avisar.");
  const zona = zonaHorariaDePais(sitio?.paisCodigo);
  const cuando = `${conMayuscula(textoDia(diaEnZona(factura.createAt, zona), "EEEE d 'de' MMMM yyyy"))}, ${hora12(horaEnZona(factura.createAt, zona))}`;

  enviar(
    para,
    `Transferencia por revisar: ${resumen.monto} de ${resumen.clinica}`,
    correoTransferenciaNueva({
      clinica: resumen.clinica,
      monto: resumen.monto,
      banco: resumen.banco,
      enlace: sitio ? `${buildTenantPublicUrl(sitio.slug)}/dashboard-admin/transferencias` : null,
      grupos: [
        {
          titulo: "El depósito",
          filas: [
            ["Monto", resumen.monto],
            ["Precio del plan", cuenta.moneda === "HNL" ? `${textoMonto(factura.dolares, "USD")}, a L ${(cuenta.tasa ?? 0).toFixed(2)} por dólar` : null],
            // Un correo se reenvía y se guarda en muchos lados: el número completo solo se ve en el sistema.
            ["Cuenta", `${resumen.banco}, ${TIPOS_DE_CUENTA[cuenta.tipo].toLowerCase()} terminada en ${cuenta.numero.replace(/\D/g, "").slice(-4)}`],
            ["A nombre de", cuenta.titular],
            ["Referencia", resumen.referencia],
            ["Comprobante", "Ábrelo en Revisar la transferencia"],
            ["Avisó el", cuando],
          ],
        },
        {
          titulo: "Quién pagó",
          filas: [
            ["Clínica", resumen.clinica],
            ["Motivo", factura.numeroFactura?.startsWith("PRE-") ? "Clínica nueva, espera tu confirmación para entrar" : "Pago o cambio de plan de una clínica que ya es cliente"],
            ["Plan", `${resumen.plan} (${factura.periodoPlan})`],
            ["Usuario", usuario],
            ["Nombre", factura.facturarNombre],
            ["Correo", factura.facturarCorreo ?? factura.tenant.contactoCorreo],
            ["Teléfono", factura.facturarTelefono],
            ["RTN", factura.facturarTaxId],
            ["Lugar", [factura.facturarCiudad, factura.facturarPais].filter(Boolean).join(", ")],
            ["Dirección web", buildTenantPublicUrl(factura.tenant.slug).replace(/^https?:\/\//, "")],
          ],
        },
      ],
    }),
  );
}

/** La clínica que administra el sitio: ahí está la pantalla de revisión. */
async function sitioAdministrador() {
  const campos = { slug: true, contactoCorreo: true, paisCodigo: true } as const;
  const slug = process.env.PLATFORM_TENANT_SLUG?.trim().toLowerCase();
  if (slug) return db.tenant.findUnique({ where: { slug }, select: campos });
  return (await db.rol.findFirst({ where: { nombre: "OwnerPlatform", activo: true, tenant: { activo: true } }, select: { tenant: { select: campos } } }))?.tenant ?? null;
}

export function enviar(para: string, asunto: string, correo: CorreoArmado) {
  new EmailService()
    .sendMail({ to: para, from: '"MediSoftCore" <sistema@medisoftcore.com>', subject: asunto, ...correo, maxIntentos: 2 })
    .catch((error) => console.error(`No salió el correo "${asunto.split(":")[0]}":`, (error as { code?: string })?.code ?? "error de correo"));
}
