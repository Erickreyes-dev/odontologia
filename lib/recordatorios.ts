import { conMayuscula, diaEnZona, hora12, horaEnZona, textoDia } from "@/lib/fecha-clinica";
import { prismaSinBitacora as db } from "@/lib/prisma";
import { EmailService } from "@/lib/sendEmail";
import { generateAppointmentReminderEmailHtml } from "@/lib/templates/clinical-notifications";
import { resolveSubscriptionStatus } from "@/lib/subscription-status";
import { zonaHorariaDePais } from "@/lib/zona-horaria";

const HORA = 3_600_000;
const CADA = 10 * 60_000;
/** Se avisa cuando falta un día o menos, y no si la cita ya está por empezar. */
const ANTES = 24 * HORA;
const MUY_TARDE = 2 * HORA;
/** Quien acaba de agendar no necesita un recordatorio ese mismo rato. */
const RECIEN_AGENDADA = 12 * HORA;
/** Horas de la clínica en las que se puede escribir a un paciente. */
const DESDE = 8;
const HASTA = 20;
const MAX_INTENTOS = 3;

const intentos = new Map<string, number>();

/** Envía por correo los recordatorios que ya tocan, de las clínicas que los activaron. Devuelve cuántos salieron. */
export async function enviarRecordatorios(ahora = new Date()): Promise<number> {
  const citas = await db.cita.findMany({
    where: {
      estado: "programada",
      recordatorioEnviadoAt: null,
      fechaHora: { gt: new Date(ahora.getTime() + MUY_TARDE), lte: new Date(ahora.getTime() + ANTES) },
      createAt: { lte: new Date(ahora.getTime() - RECIEN_AGENDADA) },
      paciente: { activo: true, correo: { not: null } },
      tenant: { activo: true, recordatoriosCorreo: true },
    },
    select: {
      id: true,
      fechaHora: true,
      paciente: { select: { nombre: true, apellido: true, correo: true } },
      medico: { select: { empleado: { select: { nombre: true, apellido: true } } } },
      consultorio: { select: { nombre: true } },
      tenant: {
        select: { nombre: true, telefono: true, contactoCorreo: true, paisCodigo: true, activo: true, trialEndsAt: true, fechaExpiracion: true, proximoPago: true },
      },
    },
    orderBy: { fechaHora: "asc" },
    take: 200,
  });

  let enviados = 0;
  let correo: EmailService | null = null;
  for (const cita of citas) {
    const para = cita.paciente.correo?.trim();
    if (!cita.tenant || !para || (intentos.get(cita.id) ?? 0) >= MAX_INTENTOS) continue;
    if (resolveSubscriptionStatus({ ...cita.tenant, tenantActivo: cita.tenant.activo, now: ahora }) !== "vigente") continue;
    const zona = zonaHorariaDePais(cita.tenant.paisCodigo);
    const horaLocal = Number(horaEnZona(ahora, zona).slice(0, 2));
    if (horaLocal < DESDE || horaLocal >= HASTA) continue;

    // Se aparta antes de enviar: si hay dos copias del sitio corriendo, solo una lo envía. También descarta la cita
    // que se movió o canceló mientras salían los correos anteriores.
    const { count } = await db.cita.updateMany({
      where: { id: cita.id, recordatorioEnviadoAt: null, estado: "programada", fechaHora: cita.fechaHora },
      data: { recordatorioEnviadoAt: new Date() },
    });
    if (count === 0) continue;

    const clinica = cita.tenant.nombre.trim();
    const { empleado } = cita.medico;
    const dia = conMayuscula(textoDia(diaEnZona(cita.fechaHora, zona), "EEEE d 'de' MMMM"));
    try {
      correo ??= new EmailService();
      await correo.sendMail({
        to: para,
        from: `"${clinica.replace(/["\\\r\n]/g, "")}" <sistema@medisoftcore.com>`,
        replyTo: cita.tenant.contactoCorreo ?? undefined,
        subject: `Recordatorio de tu cita en ${clinica.replace(/[\r\n]+/g, " ")}`,
        html: generateAppointmentReminderEmailHtml({
          tenantName: clinica,
          telefono: cita.tenant.telefono,
          pacienteNombre: `${cita.paciente.nombre} ${cita.paciente.apellido}`,
          medicoNombre: `${empleado.nombre} ${empleado.apellido}`,
          consultorioNombre: cita.consultorio.nombre,
          fecha: `${dia}, ${hora12(horaEnZona(cita.fechaHora, zona))}`,
        }),
      });
      intentos.delete(cita.id);
      enviados += 1;
    } catch (error) {
      // Se libera para intentarlo en la próxima vuelta. Sin el correo del paciente, para no dejarlo en el registro.
      intentos.set(cita.id, (intentos.get(cita.id) ?? 0) + 1);
      await db.cita.updateMany({ where: { id: cita.id, fechaHora: cita.fechaHora }, data: { recordatorioEnviadoAt: null } });
      console.error(`No salió el recordatorio de la cita ${cita.id}:`, (error as { code?: string })?.code ?? "error de correo");
    }
  }
  return enviados;
}

const globalConReloj = globalThis as typeof globalThis & { relojRecordatorios?: NodeJS.Timeout };

/** Revisa cada pocos minutos si hay recordatorios por enviar. Lo llama `instrumentation.ts` al arrancar el sitio. */
export function programarRecordatorios() {
  if (globalConReloj.relojRecordatorios) return;
  let trabajando = false;
  const revisar = async () => {
    if (trabajando) return;
    trabajando = true;
    try {
      const enviados = await enviarRecordatorios();
      if (enviados > 0) console.info(`Recordatorios de cita enviados: ${enviados}`);
    } catch (error) {
      console.error("No se pudieron revisar los recordatorios de citas:", error);
    } finally {
      trabajando = false;
    }
  };
  globalConReloj.relojRecordatorios = setInterval(revisar, CADA);
  setTimeout(revisar, 15_000);
}
