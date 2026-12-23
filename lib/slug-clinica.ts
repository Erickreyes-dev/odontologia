/** Nombres que no pueden ser la dirección de una clínica porque el sitio los usa o podrían confundir. */
const RESERVADOS = new Set(["www", "api", "app", "admin", "mail", "smtp", "ftp", "login", "soporte", "medisoftcore"]);

/** "Clínica Dental Sonrisa" → "clinica-dental-sonrisa". Es el inicio de la dirección: slug.medisoftcore.com */
export function slugDeClinica(nombre: string): string {
  const slug = nombre
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s-]+/g, "-")
    .slice(0, 50)
    .replace(/^-+|-+$/g, "");
  if (!slug) return "clinica";
  return RESERVADOS.has(slug) ? `clinica-${slug}` : slug;
}
