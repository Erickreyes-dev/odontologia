import { getSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { getTenantFileFromS3 } from "@/lib/s3";
import { NextRequest, NextResponse } from "next/server";

// Tipos que el navegador puede mostrar sin ejecutar código. SVG/HTML y el resto se descargan.
const INLINE_SAFE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"]);

function getTenantFolderFromKey(key: string) {
  if (key.split("/").some((segment) => segment === ".." || segment === ".")) return null;
  const match = /^tenants\/([^/]+)\/(logos|landing|consultas|pacientes)\//.exec(key);
  return match ? { tenantFolder: match[1], folder: match[2] } : null;
}

export async function GET(_request: NextRequest, props: { params: Promise<{ key: string[] }> }) {
  const params = await props.params;
  const key = params.key.join("/");
  const parsed = getTenantFolderFromKey(key);
  if (!parsed) return new NextResponse("Ruta de medio inválida", { status: 400 });

  const session = await getSession();
  const sameTenant = session?.TenantId === parsed.tenantFolder || session?.TenantSlug === parsed.tenantFolder;

  if (parsed.folder === "logos" || parsed.folder === "landing") {
    const publicTenant = await prisma.tenant.findFirst({
      where: {
        OR: [{ id: parsed.tenantFolder }, { slug: parsed.tenantFolder }],
        activo: true,
        ...(parsed.folder === "logos" ? { logoPath: key } : { landingImagePath: key }),
      },
      select: { id: true },
    });

    if (!sameTenant && !publicTenant) return new NextResponse("No autorizado", { status: 401 });
  } else {
    if (!session || !sameTenant) return new NextResponse("No autorizado", { status: 401 });
    // Son radiografías y documentos de pacientes: no basta con ser de la clínica.
    const permisos = parsed.folder === "consultas" ? ["ver_citas", "ver_pacientes"] : ["ver_pacientes"];
    if (!permisos.some((permiso) => session.Permiso.includes(permiso))) return new NextResponse("No autorizado", { status: 403 });

    const exists = parsed.folder === "consultas"
      ? await prisma.consultaArchivo.findFirst({ where: { tenantId: session.TenantId, key }, select: { id: true } })
      : await prisma.pacienteArchivo.findFirst({ where: { tenantId: session.TenantId, key }, select: { id: true } });

    if (!exists) return new NextResponse("No autorizado", { status: 401 });
  }

  const s3Response = await getTenantFileFromS3(key);
  const contentType = (s3Response.headers.get("content-type") || "application/octet-stream").split(";")[0].trim().toLowerCase();
  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Cache-Control", "private, max-age=300");
  // El Content-Type lo define quien sube el archivo: nunca permitir que HTML/SVG/JS se ejecuten en nuestro origen.
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Content-Security-Policy", "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox");
  const fileName = key.split("/").pop() || "archivo";
  const disposition = INLINE_SAFE_TYPES.has(contentType) ? "inline" : "attachment";
  headers.set("Content-Disposition", `${disposition}; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  return new NextResponse(s3Response.body, { status: 200, headers });
}
