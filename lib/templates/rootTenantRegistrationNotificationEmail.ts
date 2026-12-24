import { escaparHtml } from "@/lib/escapar-html";

export function generateRootTenantRegistrationNotificationHtml(params: {
  consultorioNombre: string;
  tenantSlug: string;
  contactoNombre: string;
  contactoCorreo: string;
  planNombre: string;
  especialidad: string;
  teamSize: string;
  paisCodigo: string;
}) {
  return `
    <div style="font-family: Arial, sans-serif; color: #0f172a; line-height: 1.6;">
      <h2 style="margin-bottom: 12px;">Nueva clínica registrada</h2>
      <p>Se registró una nueva clínica en la plataforma.</p>
      <ul>
        <li><strong>Clínica:</strong> ${escaparHtml(params.consultorioNombre)}</li>
        <li><strong>Slug:</strong> ${escaparHtml(params.tenantSlug)}</li>
        <li><strong>Contacto:</strong> ${escaparHtml(params.contactoNombre)}</li>
        <li><strong>Correo:</strong> ${escaparHtml(params.contactoCorreo)}</li>
        <li><strong>Plan:</strong> ${escaparHtml(params.planNombre)}</li>
        <li><strong>Especialidad:</strong> ${escaparHtml(params.especialidad)}</li>
        <li><strong>Tamaño del equipo:</strong> ${escaparHtml(params.teamSize)}</li>
        <li><strong>País:</strong> ${escaparHtml(params.paisCodigo)}</li>
      </ul>
    </div>
  `;
}
