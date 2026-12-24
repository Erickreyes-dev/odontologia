import { PLAZO_DE_REVISION } from "@/lib/bancos";
import { armarCorreo } from "@/lib/templates/marco";

/* Correos de MediSoftCore a las clínicas y a quien administra el sitio. */

export const correoVencimiento = (datos: { clinica: string; cuando: string; fecha: string; enPrueba: boolean; enlace: string }) =>
  armarCorreo({
    previa: "Si pagas hoy no pierdes los días que te quedan.",
    titulo: datos.enPrueba ? `Tu prueba termina ${datos.cuando}` : `Tu suscripción vence ${datos.cuando}`,
    parrafos: [
      `${datos.enPrueba ? "Los días de prueba" : "El plan"} de ${datos.clinica} ${datos.enPrueba ? "terminan" : "vence"} el ${datos.fecha}.`,
      "Si pagas hoy no pierdes los días que te quedan: se suman al nuevo período.",
    ],
    boton: { texto: datos.enPrueba ? "Elegir mi plan" : "Renovar mi plan", enlace: datos.enlace },
    cierre: ["Si no renuevas, tu información se conserva, pero no podrás usar los módulos hasta que pagues."],
  });

export const correoPagoConfirmado = (datos: { clinica: string; plan: string; hasta: string; enlace: string }) =>
  armarCorreo({
    previa: `Tu plan está activo hasta el ${datos.hasta}.`,
    titulo: "Tu pago quedó confirmado",
    datos: [["Clínica", datos.clinica], ["Plan", datos.plan], ["Activo hasta", datos.hasta]],
    boton: { texto: "Entrar a mi clínica", enlace: datos.enlace },
    cierre: ["Guarda este correo como constancia de tu pago."],
  });

type Transferencia = { clinica: string; plan: string; banco: string; referencia: string; monto: string };

const detalle = (datos: Transferencia): [string, string][] => [["Monto", datos.monto], ["Banco", datos.banco], ["Referencia", datos.referencia], ["Plan", datos.plan], ["Clínica", datos.clinica]];

export const correoTransferenciaRecibida = (datos: Transferencia) =>
  armarCorreo({
    previa: `La revisamos en ${PLAZO_DE_REVISION}.`,
    titulo: "Recibimos los datos de tu transferencia",
    parrafos: [`La revisamos en ${PLAZO_DE_REVISION} y te escribimos cuando tu plan esté activo.`],
    datos: detalle(datos),
    cierre: ["No hace falta que transfieras de nuevo. Los días hábiles son de lunes a viernes, sin feriados."],
  });

/** Para quien administra el sitio: todo lo necesario para buscar el depósito en el banco y saber quién lo hizo. */
export const correoTransferenciaNueva = (datos: { clinica: string; monto: string; banco: string; grupos: { titulo: string; filas: [string, string | null | undefined][] }[]; enlace: string | null }) =>
  armarCorreo({
    previa: `${datos.clinica} avisó que te transfirió ${datos.monto}.`,
    titulo: "Hay una transferencia por revisar",
    parrafos: [`${datos.clinica} avisó que te transfirió ${datos.monto} a ${datos.banco}.`],
    grupos: datos.grupos,
    boton: datos.enlace ? { texto: "Revisar la transferencia", enlace: datos.enlace } : null,
    cierre: ["Confírmala solo cuando veas el dinero en tu cuenta. Este aviso sale cuando el cliente envía su referencia, no cuando el banco recibe el depósito."],
  });

export const correoTransferenciaRechazada = (datos: Transferencia & { motivo: string; enlace: string }) =>
  armarCorreo({
    previa: datos.motivo,
    titulo: "No pudimos confirmar tu transferencia",
    datos: [["Motivo", datos.motivo], ...detalle(datos)],
    boton: { texto: "Volver a intentarlo", enlace: datos.enlace },
    cierre: ["Si crees que es un error, escríbenos y ten a mano tu comprobante."],
  });

export const correoConfirmarRegistro = (correo: string, enlace: string) =>
  armarCorreo({
    previa: "Confirma tu correo para terminar.",
    titulo: "Falta un paso para crear tu clínica",
    parrafos: [`Confirma que ${correo} es tu correo. Después eliges tu contraseña y entras al sistema.`],
    boton: { texto: "Confirmar mi correo", enlace },
    cierre: ["El enlace vence en 2 horas y sirve una sola vez. Puedes abrirlo en este equipo o en el celular: guardamos lo que ya elegiste.", "Si no fuiste tú, ignora este mensaje."],
  });

export const correoClinicaNueva = (datos: { clinica: string; direccion: string; contacto: string; correo: string; plan: string; especialidad: string; equipo: string; pais: string }) =>
  armarCorreo({
    previa: `${datos.clinica}, plan ${datos.plan}.`,
    titulo: "Se registró una clínica nueva",
    datos: [["Clínica", datos.clinica], ["Dirección web", datos.direccion], ["Contacto", datos.contacto], ["Correo", datos.correo], ["Plan", datos.plan], ["Especialidad", datos.especialidad], ["Tamaño del equipo", datos.equipo], ["País", datos.pais]],
  });

export const correoSolicitudAcceso = (datos: { nombre: string; correo: string; telefono: string }) =>
  armarCorreo({
    previa: `${datos.nombre} quiere usar MediSoftCore.`,
    titulo: "Alguien pide acceso al sistema",
    datos: [["Nombre", datos.nombre], ["Correo", datos.correo], ["Teléfono", datos.telefono]],
  });
