"use server";

import { prisma } from "@/lib/prisma";
import { EmailService, MailPayload } from "@/lib/sendEmail";
import { generatePasswordResetEmailHtml } from "@/lib/templates/forgoutPassword";
import bcrypt from "bcryptjs";
import { createHash, randomBytes, randomUUID } from "crypto";
import { addHours, isAfter } from "date-fns";
import { headers } from "next/headers";
import { after } from "next/server";
import { anotarIntento, limitePorDireccion, minutosDeEspera, olvidarIntentosDeCuenta } from "@/lib/intentos";
import { resolveTenantSlugFromHost } from "@/lib/tenant-host";
import { buildTenantPublicUrl } from "@/lib/tenant-url";

const RESET_TOKEN_TTL_HOURS = 2; // Token válido por 2 horas

// En la base solo queda la huella: quien la leyera no podría usarla para cambiar contraseñas.
const huella = (token: string) => createHash("sha256").update(token).digest("hex");

export async function isResetTokenValid(token: string): Promise<boolean> {
    if (!token) return false;

    const record = await prisma.passwordResetToken.findUnique({
        where: { token: huella(token) },
    });

    if (!record || isAfter(new Date(), record.expiresAt)) {
        return false;
    }

    return true;
}



/**
 * Envía el enlace para crear una contraseña nueva. Nunca dice si la cuenta existe.
 * El mismo usuario puede existir en varias clínicas: desde la dirección de una clínica solo se busca en ella, y
 * desde la página general, un nombre repetido no se envía a nadie (con el correo sí, porque llega a su dueño).
 */
export async function requestPasswordReset(username: string): Promise<void> {
    const buscado = username.trim().toLowerCase().slice(0, 150);
    if (!buscado) return;

    const slug = resolveTenantSlugFromHost((await headers()).get("host"));
    const limites = [
        { clave: `recuperar:${slug ?? ""}:${buscado}`, maximo: 3, minutos: 15 },
        ...(await limitePorDireccion("recuperar", 15, 15)),
    ];
    if (minutosDeEspera(limites)) return;
    anotarIntento(limites);

    const cuentas = await prisma.usuarios.findMany({
        where: {
            activo: true,
            tenant: { activo: true, ...(slug ? { slug } : {}) },
            OR: [{ usuario: buscado }, { correo: buscado }, { Empleados: { correo: buscado } }],
        },
        include: {
            Empleados: { select: { correo: true, nombre: true, apellido: true } },
            tenant: { select: { nombre: true, slug: true } },
        },
        take: 6,
    });
    if (cuentas.length > 5 || (cuentas.length > 1 && !buscado.includes("@"))) return;

    for (const cuenta of cuentas) {
        const correo = cuenta.Empleados?.correo || cuenta.correo;
        if (!correo || !cuenta.tenant) continue;

        const token = randomBytes(32).toString("hex");
        await prisma.passwordResetToken.deleteMany({ where: { userId: cuenta.id } });
        await prisma.passwordResetToken.create({
            data: { id: randomUUID(), userId: cuenta.id, token: huella(token), expiresAt: addHours(new Date(), RESET_TOKEN_TTL_HOURS) },
        });

        const nombre = cuenta.Empleados ? `${cuenta.Empleados.nombre} ${cuenta.Empleados.apellido}` : cuenta.usuario;
        const mensaje: MailPayload = {
            to: correo,
            subject: "Restablecer contraseña",
            html: generatePasswordResetEmailHtml(nombre, `${buildTenantPublicUrl(cuenta.tenant.slug)}/forgot-password?token=${token}`, {
                clinicLogoBase64: null,
                clinicName: cuenta.tenant.nombre,
            }),
        };
        // Después de responder: lo que tarda el envío delataría que la cuenta existe.
        after(async () => {
            try {
                await new EmailService().sendMail(mensaje);
            } catch (error) {
                console.error("Error enviando correo de restablecimiento:", error);
            }
        });
    }
}

/**
 * Restablece la contraseña con el enlace del correo. El enlace sirve una sola vez.
 */
export async function resetPassword(token: string, newPassword: string): Promise<{ success: true } | { success: false; error: string }> {
    if (typeof newPassword !== "string" || newPassword.length < 8) {
        return { success: false, error: "La contraseña debe tener al menos 8 caracteres." };
    }
    const vencido = { success: false as const, error: "El enlace ya no es válido. Pide uno nuevo." };
    if (typeof token !== "string" || !token) return vencido;

    const record = await prisma.passwordResetToken.findUnique({
        where: { token: huella(token) },
        include: { Usuario: { select: { id: true, usuario: true, activo: true, tenant: { select: { slug: true } } } } },
    });
    if (!record) return vencido;

    // Borrarlo primero garantiza que dos peticiones a la vez no lo usen dos veces.
    const { count } = await prisma.passwordResetToken.deleteMany({ where: { id: record.id } });
    if (!count || isAfter(new Date(), record.expiresAt) || !record.Usuario.activo) return vencido;

    await prisma.usuarios.update({
        where: { id: record.userId },
        data: { contrasena: await bcrypt.hash(newPassword, 10), DebeCambiarPassword: false },
    });
    olvidarIntentosDeCuenta(`entrar:${record.Usuario.tenant?.slug}:${record.Usuario.usuario.toLowerCase()}`);
    return { success: true };
}
