import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/auth";
import NoAcceso from "@/components/noAccess";
import { PaginaCatalogo } from "@/components/catalogo";
import { Button } from "@/components/ui/button";
import { primerosPasos } from "@/lib/primeros-pasos";
import { prisma } from "@/lib/prisma";
import { PrimerosPasos } from "./primeros-pasos";

const NECESARIOS = ["crear_medicos", "crear_empleados", "crear_consultorios", "crear_servicios"];

export default async function ConfiguracionInicialPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.TenantId) redirect("/dashboard-admin");
  if (!NECESARIOS.every((permiso) => session.Permiso?.includes(permiso))) return <NoAcceso />;

  const [hecho, clinica] = await Promise.all([
    primerosPasos(session.TenantId),
    prisma.tenant.findUnique({ where: { id: session.TenantId }, select: { contactoNombre: true, odontologia: true } }),
  ]);
  // Lo habitual son dos apellidos: con cuatro palabras, dos son nombres. La persona puede corregirlo.
  const palabras = (clinica?.contactoNombre ?? "").trim().split(/\s+/);
  const nombres = Math.max(1, Math.floor(palabras.length / 2));

  return (
    <PaginaCatalogo>
      <div className="mx-auto max-w-2xl">
        <h1 className="font-[family-name:var(--font-landing)] text-2xl font-semibold tracking-tight">
          {hecho.faltan ? "Prepara tu clínica en 3 pasos" : "Primeros pasos"}
        </h1>
        {hecho.faltan ? (
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <p className="text-muted-foreground">Es lo que hace falta para agendar tu primera cita.</p>
            <Button asChild variant="link" className="h-auto p-0">
              <Link href="/dashboard">Lo hago después</Link>
            </Button>
          </div>
        ) : null}
        <PrimerosPasos odontologia={clinica?.odontologia ?? true} hecho={hecho} sugerido={{ nombre: palabras.slice(0, nombres).join(" "), apellido: palabras.slice(nombres).join(" ") }} />
      </div>
    </PaginaCatalogo>
  );
}
