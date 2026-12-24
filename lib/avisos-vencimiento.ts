import { diaEnZona, diasEntre, horaEnZona, textoDia } from "@/lib/fecha-clinica";
import { prismaSinBitacora as db } from "@/lib/prisma";
import { cadaTanto } from "@/lib/reloj";
import { vigenteHasta } from "@/lib/renovacion";
import { EmailService } from "@/lib/sendEmail";
import { correoVencimiento } from "@/lib/templates/suscripcion";
import { buildTenantPublicUrl } from "@/lib/tenant-url";
import { zonaHorariaDePais } from "@/lib/zona-horaria";

const HORA = 3_600_000;
/** Días antes del vencimiento en que se avisa, del más urgente al menos. */
const AVISOS = [1, 3, 7];
const DESDE = 8;
const HASTA = 20;
const MAX_INTENTOS = 3;

const intentos = new Map<string, number>();

/** Avisa por correo a las clínicas cuya prueba o plan está por vencer. Devuelve cuántos avisos salieron. */
export async function avisarVencimientos(ahora = new Date()): Promise<number> {
  const limite = new Date(ahora.getTime() + (AVISOS[AVISOS.length - 1] + 1) * 24 * HORA);
  const porVencer = { gt: ahora, lte: limite };
  const clinicas = await db.tenant.findMany({
    where: {
      activo: true,
      contactoCorreo: { not: null },
      // Ya pagó por transferencia y falta revisarla: no se le pide pagar otra vez.
      tenantInvoices: { none: { estado: "por_revisar" } },
      OR: [{ fechaExpiracion: porVencer }, { trialEndsAt: porVencer }, { fechaExpiracion: null, proximoPago: porVencer }],
    },
    select: {
      id: true, nombre: true, slug: true, contactoCorreo: true, paisCodigo: true, createAt: true,
      trialEndsAt: true, fechaExpiracion: true, proximoPago: true, avisoVencimiento: true, avisoVencimientoDias: true,
    },
  });

  let enviados = 0;
  let correo: EmailService | null = null;
  for (const clinica of clinicas) {
    const vence = vigenteHasta(clinica);
    const para = clinica.contactoCorreo?.trim();
    if (!vence || !para || vence <= ahora || vence > limite) continue;

    const zona = zonaHorariaDePais(clinica.paisCodigo);
    const hora = Number(horaEnZona(ahora, zona).slice(0, 2));
    if (hora < DESDE || hora >= HASTA) continue;

    const dias = diasEntre(diaEnZona(ahora, zona), diaEnZona(vence, zona));
    const aviso = AVISOS.find((limiteDias) => dias <= limiteDias);
    if (!aviso) continue;
    // En una prueba corta, el aviso de 7 días llegaría recién creada la clínica.
    if (vence.getTime() - aviso * 24 * HORA < clinica.createAt.getTime() + 48 * HORA) continue;
    const yaAvisado = clinica.avisoVencimiento?.getTime() === vence.getTime() && (clinica.avisoVencimientoDias ?? Infinity) <= aviso;
    const clave = `${clinica.id}|${vence.getTime()}|${aviso}`;
    if (yaAvisado || (intentos.get(clave) ?? 0) >= MAX_INTENTOS) continue;

    // Se aparta antes de enviar: con dos copias del sitio, solo una lo manda.
    const anterior = { avisoVencimiento: clinica.avisoVencimiento, avisoVencimientoDias: clinica.avisoVencimientoDias };
    const { count } = await db.tenant.updateMany({ where: { id: clinica.id, ...anterior }, data: { avisoVencimiento: vence, avisoVencimientoDias: aviso } });
    if (!count) continue;

    const cuando = dias <= 0 ? "hoy" : dias === 1 ? "mañana" : `en ${dias} días`;
    const enPrueba = clinica.trialEndsAt?.getTime() === vence.getTime();
    try {
      correo ??= new EmailService();
      await correo.sendMail({
        to: para,
        from: '"MediSoftCore" <sistema@medisoftcore.com>',
        subject: enPrueba ? `Tu prueba de MediSoftCore termina ${cuando}` : `Tu suscripción a MediSoftCore vence ${cuando}`,
        html: correoVencimiento({ clinica: clinica.nombre, cuando, fecha: textoDia(diaEnZona(vence, zona), "d 'de' MMMM"), enPrueba, enlace: `${buildTenantPublicUrl(clinica.slug)}/billing` }),
      });
      intentos.delete(clave);
      enviados += 1;
    } catch (error) {
      intentos.set(clave, (intentos.get(clave) ?? 0) + 1);
      await db.tenant.updateMany({ where: { id: clinica.id, avisoVencimiento: vence, avisoVencimientoDias: aviso }, data: anterior });
      console.error(`No salió el aviso de vencimiento de la clínica ${clinica.id}:`, (error as { code?: string })?.code ?? "error de correo");
    }
  }
  return enviados;
}

export const programarAvisosDeVencimiento = () => cadaTanto("Avisos de vencimiento enviados", HORA, avisarVencimientos);
