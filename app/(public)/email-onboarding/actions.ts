"use server";

import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "crypto";
import { addHours, isAfter } from "date-fns";
import { headers } from "next/headers";
import { z } from "zod";
import { crearClinicaDePrueba, diasDePrueba, EnlaceUsado, esquemaDatosClinica, type DatosClinica } from "@/lib/alta-clinica";
import { anotarIntento, limitePorDireccion, minutosDeEspera } from "@/lib/intentos";
import { prisma } from "@/lib/prisma";
import { EmailService } from "@/lib/sendEmail";
import { iniciarSesionDe } from "@/lib/session";
import { generateRootTenantRegistrationNotificationHtml } from "@/lib/templates/rootTenantRegistrationNotificationEmail";
import { generateRegistrationVerificationEmailHtml } from "@/lib/templates/verifyRegistrationEmail";
import { buildTenantPublicUrl, origenConfiable } from "@/lib/tenant-url";

const HORAS_DEL_ENLACE = 2;
const VENCIDO = "Este enlace ya no sirve: venció o ya se usó. Pide uno nuevo con tu correo.";
const FALLO = "No pudimos crear la clínica. Intenta de nuevo en un momento.";

const esquemaContacto = z.object({
  correo: z.string().trim().toLowerCase().email("Escribe un correo válido").max(150, "El correo es demasiado largo"),
  nombre: z.string().trim().min(3, "Escribe tu nombre").max(120, "El nombre es demasiado largo"),
});

const primerError = (error: z.ZodError) => error.issues[0]?.message ?? "Revisa los datos";

const correoRegistrado = (correo: string) =>
  prisma.usuarios.findFirst({
    where: { activo: true, OR: [{ correo }, { Empleados: { correo } }] },
    select: { id: true },
  });

/** Envía el enlace para confirmar el correo. Guarda lo que ya se eligió para no pedirlo otra vez. */
export async function requestEmailRegistrationVerification(contacto: { correo: string; nombre: string }, clinica: DatosClinica) {
  const persona = esquemaContacto.safeParse(contacto);
  if (!persona.success) return { success: false, error: primerError(persona.error) } as const;
  const datos = esquemaDatosClinica.safeParse(clinica);
  if (!datos.success) return { success: false, error: primerError(datos.error) } as const;
  const { correo, nombre } = persona.data;

  const limites = [{ clave: `registro:${correo}`, maximo: 4, minutos: 30 }, ...(await limitePorDireccion("registro", 12, 30))];
  const espera = minutosDeEspera(limites);
  if (espera) return { success: false, error: `Ya te enviamos varios correos. Revisa tu bandeja o espera ${espera} min.` } as const;
  anotarIntento(limites);

  if (await correoRegistrado(correo)) {
    return { success: false, error: "Ese correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña." } as const;
  }

  const token = randomUUID() + randomBytes(16).toString("hex");
  await prisma.registrationEmailToken.deleteMany({ where: { email: correo, consumedAt: null } });
  await prisma.registrationEmailToken.create({
    data: {
      id: randomUUID(),
      email: correo,
      token,
      datos: { ...datos.data, contactName: nombre },
      expiresAt: addHours(new Date(), HORAS_DEL_ENLACE),
    },
  });

  const enlace = `${origenConfiable((await headers()).get("host"))}/registro-clinica?emailToken=${encodeURIComponent(token)}`;
  try {
    await new EmailService().sendMail({
      to: correo,
      subject: "Confirma tu correo para crear tu clínica",
      html: generateRegistrationVerificationEmailHtml(correo, enlace),
      text: `Confirma tu correo para terminar de crear tu clínica: ${enlace}`,
      maxIntentos: 2,
    });
  } catch (error) {
    console.error("No se pudo enviar el enlace de registro:", error);
    return { success: false, error: "No pudimos enviar el correo. Revisa que esté bien escrito e intenta de nuevo." } as const;
  }

  return { success: true, correo } as const;
}

export async function validateEmailRegistrationToken(token: string) {
  const registro = typeof token === "string" && token ? await prisma.registrationEmailToken.findUnique({ where: { token } }) : null;
  if (!registro || registro.consumedAt || isAfter(new Date(), registro.expiresAt)) {
    return { valid: false, error: VENCIDO } as const;
  }

  if (!registro.verifiedAt) {
    await prisma.registrationEmailToken.update({ where: { id: registro.id }, data: { verifiedAt: new Date() } });
  }

  const datos = esquemaDatosClinica.safeParse(registro.datos);
  const nombre = (registro.datos as { contactName?: unknown } | null)?.contactName;
  return {
    valid: true,
    email: registro.email,
    contactName: typeof nombre === "string" ? nombre : "",
    datos: datos.success ? datos.data : null,
  } as const;
}

export async function registerTenantWithEmail(input: DatosClinica & { emailToken: string; contactName: string; password: string }) {
  const verificacion = await validateEmailRegistrationToken(input.emailToken);
  if (!verificacion.valid) return { success: false, error: verificacion.error } as const;

  const persona = esquemaContacto.safeParse({ correo: verificacion.email, nombre: input.contactName });
  if (!persona.success) return { success: false, error: primerError(persona.error) } as const;
  const datos = esquemaDatosClinica.safeParse(input);
  if (!datos.success) return { success: false, error: primerError(datos.error) } as const;
  if (typeof input.password !== "string" || input.password.length < 8) {
    return { success: false, error: "La contraseña debe tener al menos 8 caracteres" } as const;
  }

  const paquete = await prisma.paquete.findFirst({ where: { id: datos.data.packageId, activo: true } });
  if (!paquete) return { success: false, error: "Ese plan ya no está disponible. Elige otro." } as const;
  if (!diasDePrueba(paquete)) {
    return { success: false, error: "Este plan se paga desde el inicio. Continúa con Google o elige un plan con prueba gratis." } as const;
  }
  if (await correoRegistrado(verificacion.email)) {
    return { success: false, error: "Ese correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña." } as const;
  }

  let alta;
  try {
    alta = await crearClinicaDePrueba({
      datos: datos.data,
      paquete,
      contacto: { nombre: persona.data.nombre, correo: verificacion.email },
      contrasena: await bcrypt.hash(input.password, 10),
      proveedor: "password",
      enlace: input.emailToken,
    });
  } catch (error) {
    if (error instanceof EnlaceUsado) return { success: false, error: VENCIDO } as const;
    console.error("No se pudo crear la clínica:", error);
    return { success: false, error: FALLO } as const;
  }

  const { clinica, usuario } = alta;
  await iniciarSesionDe(usuario.id);
  avisarAlSitio(clinica.nombre, clinica.slug, persona.data.nombre, verificacion.email, paquete.nombre, datos.data);
  return { success: true, tenantUrl: buildTenantPublicUrl(clinica.slug), username: usuario.usuario } as const;
}

/** Aviso al administrador del sitio. No hace esperar a quien se registra ni le muestra un error si falla. */
function avisarAlSitio(clinica: string, slug: string, nombre: string, correo: string, plan: string, datos: DatosClinica) {
  const destino = process.env.ROOT_NOTIFICATION_EMAIL?.trim() || process.env.ROOT_EMAIL?.trim();
  if (!destino) return;
  new EmailService()
    .sendMail({
      to: destino,
      subject: `Nueva clínica registrada: ${clinica}`,
      html: generateRootTenantRegistrationNotificationHtml({
        consultorioNombre: clinica,
        tenantSlug: slug,
        contactoNombre: nombre,
        contactoCorreo: correo,
        planNombre: plan,
        especialidad: datos.odontologia ? "Odontología" : "Consulta general",
        teamSize: datos.teamSize,
        paisCodigo: datos.paisCodigo,
      }),
      text: `Nueva clínica: ${clinica} (${slug}). Contacto: ${nombre} <${correo}>. Plan: ${plan}.`,
    })
    .catch((error) => console.error("No se pudo avisar del registro de la clínica:", error));
}
