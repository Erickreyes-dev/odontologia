import { escaparHtml } from "@/lib/escapar-html";

export function generateRegistrationVerificationEmailHtml(email: string, verificationLink: string) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; color: #0f172a;">
      <h2 style="color: #062a38;">Falta un paso para crear tu clínica</h2>
      <p>Confirma que <strong>${escaparHtml(email)}</strong> es tu correo. Después eliges tu contraseña y entras al sistema.</p>
      <p style="margin: 24px 0;">
        <a href="${verificationLink}" style="background: #0e7490; color: #ffffff; text-decoration: none; padding: 12px 18px; border-radius: 10px; font-weight: 700;">
          Confirmar mi correo
        </a>
      </p>
      <p>El enlace vence en 2 horas y sirve una sola vez. Puedes abrirlo en este equipo o en el celular: guardamos lo que ya elegiste.</p>
      <p>Si no fuiste tú, ignora este mensaje.</p>
    </div>
  `;
}
