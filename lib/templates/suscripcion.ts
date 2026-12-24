import { PLAZO_DE_REVISION } from "@/lib/bancos";
import { escaparHtml } from "@/lib/escapar-html";

const tabla = ({ titulo, filas }: { titulo: string; filas: [string, string | null | undefined][] }) => `
      <h3 style="color: #062a38; font-size: 15px; margin: 22px 0 6px;">${titulo}</h3>
      <table role="presentation" style="width: 100%; border-collapse: collapse; font-size: 14px;">
        ${filas
          .filter(([, valor]) => valor?.trim())
          .map(([nombre, valor]) => `<tr>
          <td style="padding: 7px 12px 7px 0; border-top: 1px solid #e2e8f0; color: #475569; width: 38%; vertical-align: top;">${nombre}</td>
          <td style="padding: 7px 0; border-top: 1px solid #e2e8f0; font-weight: 600; word-break: break-word;">${escaparHtml(valor!)}</td>
        </tr>`)
          .join("")}
      </table>`;

const marco = (titulo: string, parrafos: string[], boton: { texto: string; enlace: string } | null, pie: string, extra = "") => `
    <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #062a38;">${titulo}</h2>
      ${parrafos.map((parrafo) => `<p>${parrafo}</p>`).join("")}
      ${extra}
      ${boton ? `<p style="margin: 24px 0;">
        <a href="${boton.enlace}" style="background: #0e7490; color: #ffffff; text-decoration: none; padding: 12px 18px; border-radius: 10px; font-weight: 700;">${boton.texto}</a>
      </p>` : ""}
      <p style="color: #475569; font-size: 13px;">${pie}</p>
    </div>`;

export const correoVencimiento = (datos: { clinica: string; cuando: string; fecha: string; enPrueba: boolean; enlace: string }) =>
  marco(
    datos.enPrueba ? `Tu prueba termina ${datos.cuando}` : `Tu suscripción vence ${datos.cuando}`,
    [
      `${datos.enPrueba ? "Los días de prueba" : "El plan"} de <strong>${escaparHtml(datos.clinica)}</strong> ${datos.enPrueba ? "terminan" : "vence"} el ${datos.fecha}.`,
      "Si pagas hoy no pierdes los días que te quedan: se suman al nuevo período.",
    ],
    { texto: datos.enPrueba ? "Elegir mi plan" : "Renovar mi plan", enlace: datos.enlace },
    "Si no renuevas, tu información se conserva, pero no podrás usar los módulos hasta que pagues.",
  );

export const correoPagoConfirmado = (datos: { clinica: string; plan: string; hasta: string; enlace: string }) =>
  marco(
    "Tu pago quedó confirmado",
    [`El plan ${escaparHtml(datos.plan)} de <strong>${escaparHtml(datos.clinica)}</strong> está activo hasta el ${datos.hasta}.`],
    { texto: "Entrar a mi clínica", enlace: datos.enlace },
    "Guarda este correo como constancia de tu pago.",
  );

type Transferencia = { clinica: string; plan: string; banco: string; referencia: string; monto: string };

const detalle = (datos: Transferencia) => `${datos.monto} a ${escaparHtml(datos.banco)}, referencia <strong>${escaparHtml(datos.referencia)}</strong>.`;

export const correoTransferenciaRecibida = (datos: Transferencia) =>
  marco(
    "Recibimos los datos de tu transferencia",
    [detalle(datos), `La revisamos en ${PLAZO_DE_REVISION} y te escribimos cuando el plan ${escaparHtml(datos.plan)} de <strong>${escaparHtml(datos.clinica)}</strong> esté activo.`],
    null,
    "No hace falta que transfieras de nuevo. Los días hábiles son de lunes a viernes, sin feriados.",
  );

/** Para quien administra el sitio: todo lo necesario para buscar el depósito en el banco y saber quién lo hizo. */
export const correoTransferenciaNueva = (datos: { clinica: string; monto: string; banco: string; grupos: { titulo: string; filas: [string, string | null | undefined][] }[]; enlace: string | null }) =>
  marco(
    "Hay una transferencia por revisar",
    [`<strong>${escaparHtml(datos.clinica)}</strong> avisó que te transfirió <strong>${escaparHtml(datos.monto)}</strong> a ${escaparHtml(datos.banco)}.`],
    datos.enlace ? { texto: "Revisar la transferencia", enlace: datos.enlace } : null,
    "Confírmala solo cuando veas el dinero en tu cuenta. Este aviso sale cuando el cliente envía su referencia, no cuando el banco recibe el depósito.",
    datos.grupos.map(tabla).join(""),
  );

export const correoTransferenciaRechazada = (datos: Transferencia & { motivo: string; enlace: string }) =>
  marco(
    "No pudimos confirmar tu transferencia",
    [detalle(datos), `Motivo: ${escaparHtml(datos.motivo)}`],
    { texto: "Volver a intentarlo", enlace: datos.enlace },
    "Si crees que es un error, escríbenos y ten a mano tu comprobante.",
  );
