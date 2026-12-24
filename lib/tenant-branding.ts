import { getLogoCorreo } from "@/lib/logo-correo";
import { prismaSinBitacora as db } from "@/lib/prisma";
import { mediaUrl } from "@/lib/s3";
import type { MailPayload } from "@/lib/sendEmail";
import type { Marca } from "@/lib/templates/marco";
import { getTenantContext } from "@/lib/tenant";
import { zonaHorariaDePais } from "@/lib/zona-horaria";

/** Dirección del logo para las pantallas del sistema. En un correo no sirve: ahí va con `getMarcaClinica`. */
export async function getTenantLogoUrl(): Promise<string | null> {
  const { tenantId } = await getTenantContext();
  const clinica = await db.tenant.findUnique({ where: { id: tenantId }, select: { logoPath: true } });
  return mediaUrl(clinica?.logoPath);
}

export type MarcaClinica = {
  /** Lo que se ve en el correo: logo, nombre y contacto. */
  marca: Marca;
  /** Quién lo envía, a quién le llega la respuesta y el logo adjunto. */
  envio: Pick<MailPayload, "from" | "replyTo" | "attachments">;
  zona: string;
};

const LOGO = "logo-clinica";

export async function getMarcaClinica(tenantId: string): Promise<MarcaClinica> {
  const clinica = await db.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { nombre: true, telefono: true, contactoCorreo: true, logoPath: true, paisCodigo: true },
  });
  const nombre = clinica.nombre.replace(/\s+/g, " ").trim();
  const correo = clinica.contactoCorreo?.trim() || null;
  const logo = await getLogoCorreo(clinica.logoPath);

  return {
    marca: { nombre, telefono: clinica.telefono?.trim() || null, correo, logo: logo && { cid: LOGO, ancho: logo.ancho, alto: logo.alto } },
    envio: {
      from: `"${nombre.replace(/["\\]/g, "")}" <sistema@medisoftcore.com>`,
      replyTo: correo ?? undefined,
      // Va dentro del mensaje: Gmail bloquea las imágenes escritas en el HTML y muchos correos no cargan las de internet.
      attachments: logo ? [{ filename: "logo.png", content: logo.datos, contentType: "image/png", cid: LOGO, contentDisposition: "inline" }] : undefined,
    },
    zona: zonaHorariaDePais(clinica.paisCodigo),
  };
}
