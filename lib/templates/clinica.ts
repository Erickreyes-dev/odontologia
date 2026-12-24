import { armarCorreo, type Marca } from "@/lib/templates/marco";

/* Correos que salen a nombre de una clínica. Las fechas ya vienen escritas en su hora. */

const avisar = (marca: Marca) => `Si no puedes asistir, ${marca.telefono ? `avísanos al ${marca.telefono}` : "avísanos"} para darte otra hora.`;

type Cita = { marca: Marca; paciente: string; dia: string; hora: string; medico: string; consultorio: string };

export const correoCita = ({ marca, paciente, dia, hora, medico, consultorio, motivo, observacion }: Cita & { motivo?: string | null; observacion?: string | null }) =>
  armarCorreo({
    marca,
    previa: `${dia}, ${hora}. Te atiende ${medico}.`,
    titulo: "Tu cita está agendada",
    parrafos: [`Hola, ${paciente}. Te esperamos en ${marca.nombre}.`],
    destacado: { valor: dia, detalle: hora },
    datos: [["Te atiende", medico], ["Consultorio", consultorio], ["Motivo", motivo], ["Observaciones", observacion]],
    cierre: ["Llega 10 minutos antes.", avisar(marca)],
  });

export const correoRecordatorio = ({ marca, paciente, dia, hora, medico, consultorio }: Cita) =>
  armarCorreo({
    marca,
    previa: `${dia}, ${hora}. Te atiende ${medico}.`,
    titulo: "Te recordamos tu cita",
    parrafos: [`Hola, ${paciente}. Tu cita en ${marca.nombre} ya está cerca.`],
    destacado: { valor: dia, detalle: hora },
    datos: [["Te atiende", medico], ["Consultorio", consultorio]],
    cierre: [avisar(marca)],
  });

export const correoCotizacion = ({ marca, paciente, fecha, servicios, total, observacion }: { marca: Marca; paciente: string; fecha: string; servicios: { nombre: string; cantidad: number; importe: string }[]; total: string; observacion?: string | null }) =>
  armarCorreo({
    marca,
    previa: `Total: ${total}`,
    titulo: "Tu cotización",
    parrafos: [`Hola, ${paciente}. Esto es lo que cotizamos para ti el ${fecha}.`],
    lista: {
      titulo: "Servicios",
      items: servicios.map(({ nombre, cantidad, importe }) => ({ texto: cantidad > 1 ? `${nombre} (${cantidad})` : nombre, valor: importe })),
      total: { texto: "Total", valor: total },
    },
    cierre: [...(observacion?.trim() ? [observacion.trim()] : []), marca.correo ? "¿Tienes dudas o quieres empezar? Responde a este correo." : "¿Tienes dudas o quieres empezar? Comunícate con la clínica."],
  });

export const correoPlan = ({ marca, paciente, plan, inicio, medico, etapas }: { marca: Marca; paciente: string; plan: string; inicio: string; medico: string | null; etapas: string[] }) =>
  armarCorreo({
    marca,
    previa: `${plan}. Empieza el ${inicio}.`,
    titulo: "Tu plan de tratamiento",
    parrafos: [`Hola, ${paciente}. Estos son los pasos de tu tratamiento.`],
    datos: [["Tratamiento", plan], ["Empieza el", inicio], ["Te atiende", medico]],
    lista: { titulo: "Pasos", numerada: true, items: etapas.map((texto) => ({ texto })) },
    cierre: [marca.correo ? "Si necesitas cambiar una fecha, responde a este correo." : "Si necesitas cambiar una fecha, comunícate con la clínica."],
  });

export const correoPago = ({ marca, paciente, monto, concepto, fecha, metodo, referencia, recibo }: { marca: Marca; paciente: string; monto: string; concepto: string; fecha: string; metodo: string; referencia?: string | null; recibo?: string | null }) =>
  armarCorreo({
    marca,
    previa: `${monto}, ${concepto}`,
    titulo: "Recibimos tu pago",
    parrafos: [`Hola, ${paciente}. Gracias por tu pago.`],
    destacado: { valor: monto, detalle: concepto },
    datos: [["Fecha", fecha], ["Forma de pago", metodo], ["Referencia", referencia], ["Recibo", recibo]],
  });

export const correoCuentaCreada = ({ marca, nombre, usuario, contrasena, enlace }: { marca: Marca; nombre: string; usuario: string; contrasena: string; enlace?: string }) =>
  armarCorreo({
    marca,
    previa: "Aquí están tu usuario y tu contraseña temporal.",
    titulo: "Ya puedes entrar al sistema",
    parrafos: [`Hola, ${nombre}. ${marca.nombre} creó una cuenta para ti.`],
    datos: [["Usuario", usuario], ["Contraseña temporal", contrasena]],
    boton: enlace ? { texto: "Entrar", enlace } : null,
    cierre: ["Al entrar por primera vez te pediremos cambiar la contraseña. No compartas este correo."],
  });

export const correoContrasena = ({ marca, nombre, enlace }: { marca: Marca; nombre: string; enlace: string }) =>
  armarCorreo({
    marca,
    previa: "El enlace vence en 2 horas.",
    titulo: "Crea una contraseña nueva",
    parrafos: [`Hola, ${nombre}. Pediste cambiar la contraseña de tu cuenta en ${marca.nombre}.`],
    boton: { texto: "Cambiar mi contraseña", enlace },
    cierre: ["El enlace vence en 2 horas y sirve una sola vez.", "Si no fuiste tú, ignora este correo: tu contraseña sigue igual."],
  });

export const correoSolicitudCita = ({ marca, paciente, fecha, telefono, correo, motivo, enlace }: { marca: Marca; paciente: string; fecha: string; telefono: string; correo: string; motivo: string; enlace: string }) =>
  armarCorreo({
    marca,
    previa: `${paciente} quiere una cita el ${fecha}.`,
    titulo: "Un paciente pide una cita",
    parrafos: ["La pidió desde tu página. Todavía no está en la agenda: contáctalo para acordar la hora."],
    datos: [["Paciente", paciente], ["Día que pidió", fecha], ["Teléfono", telefono], ["Correo", correo], ["Motivo", motivo]],
    boton: { texto: "Ver la solicitud", enlace },
    cierre: ["Si respondes a este correo, le escribes directamente al paciente."],
  });
